import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { firestoreStore, type DocumentStore } from '../common/document-store.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { newId, patchOne, readOne } from '../firebase/firestore.utils.js';
import type { MemberRecord } from '../firebase/auth.service.js';
import { encodeQr } from '../notifications/qr.js';
import { base32, matchCode, newSecret, otpauthUrl } from './totp.js';
import { brandShort } from '../common/brand.js';

/**
 * Double authentification du personnel.
 *
 * Le secret vit dans `two_factor/<fiche>`, jamais dans `users/<fiche>` : les
 * règles Firestore laissent chacun lire sa propre fiche depuis le navigateur, et
 * un voleur de mot de passe y trouverait de quoi fabriquer les codes.
 *
 * La fiche ne porte que l'état (`twoFactorEnabled`) et les connexions déjà
 * vérifiées (`twoFactorSessions`), repérées par l'heure de connexion signée dans
 * le jeton Firebase. `FirebaseAuthGuard` les compare à chaque requête.
 */
type TwoFactorDoc = {
  id: string;
  secret?: string | null;
  /** Secret affiché mais pas encore confirmé par un premier code. */
  pending?: string | null;
  /** Empreintes des codes de secours encore valables. */
  recovery?: string[];
  /** Dernier créneau accepté : un code ne sert qu'une fois. */
  lastStep?: number;
  failures?: number;
  lockedUntil?: number;
};

type Verdict = { ok: true } | { ok: false; reason: 'INVALID' | 'LOCKED' | 'MISSING' };

export type TwoFactorActor = Pick<MemberRecord, 'id'> & {
  email?: string | null;
  fullName?: string | null;
  role?: string | null;
  /** Heure de connexion du jeton : identifie la session à valider. */
  authTime?: number;
};

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const RECOVERY_CODES = 8;
const KEPT_SESSIONS = 10;

const clean = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const hash = (code: string) => createHash('sha256').update(clean(code)).digest('hex');

@Injectable()
export class TwoFactorService {
  constructor(private readonly firestore: FirestoreService) {}

  private get store(): DocumentStore<TwoFactorDoc> {
    if (!this.firestore.ready) {
      throw new ServiceUnavailableException(
        'La double authentification demande une base de données connectée.',
      );
    }
    return firestoreStore<TwoFactorDoc>(COLLECTIONS.twoFactor, () => this.firestore.client);
  }

  async status(actor: TwoFactorActor): Promise<{ enabled: boolean; recoveryLeft: number }> {
    if (!this.firestore.ready) return { enabled: false, recoveryLeft: 0 };
    const doc = await this.store.get(actor.id);
    return { enabled: Boolean(doc?.secret), recoveryLeft: doc?.recovery?.length ?? 0 };
  }

  /** Prépare un secret. Rien n'est exigé à la connexion tant qu'il n'est pas confirmé. */
  async setup(actor: TwoFactorActor) {
    const secret = newSecret();
    await this.store.transact([actor.id], (docs) => {
      if (docs.get(actor.id)?.secret) {
        throw new ConflictException('La double authentification est déjà active.');
      }
      return { writes: new Map([[actor.id, { pending: secret }]]), result: null };
    });
    const { size, modules } = encodeQr(otpauthUrl(secret, actor.email ?? actor.id, brandShort()));
    let path = '';
    modules.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) path += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { secret, qr: { size, path } };
  }

  /** Confirme le secret par un premier code, et rend les codes de secours. */
  async enable(actor: TwoFactorActor, code: string): Promise<{ recoveryCodes: string[] }> {
    const recoveryCodes = Array.from({ length: RECOVERY_CODES }, () =>
      base32(randomBytes(5)).replace(/(.{4})/, '$1-'),
    );
    const verdict = await this.store.transact([actor.id], (docs) =>
      attempt(docs.get(actor.id), actor.id, (doc) => {
        const step = doc.pending && !doc.secret ? match(doc.pending, code) : null;
        return step === null
          ? null
          : {
              secret: doc.pending,
              pending: null,
              lastStep: step,
              recovery: recoveryCodes.map(hash),
            };
      }),
    );
    this.refuse(verdict);
    // La connexion qui active la protection n'a pas à la repasser.
    await this.markMember(actor.id, {
      twoFactorEnabled: true,
      twoFactorSessions: actor.authTime ? [actor.authTime] : [],
    });
    await this.audit('user.2fa.enable', actor, actor.fullName);
    return { recoveryCodes };
  }

  /** Valide la connexion en cours avec un code, ou un code de secours. */
  async verify(actor: TwoFactorActor, code: string): Promise<{ recoveryLeft: number }> {
    if (!actor.authTime) throw new BadRequestException('Reconnectez-vous, puis recommencez.');
    this.refuse(await this.check(actor.id, code));

    const member = await readOne<MemberRecord>(
      this.firestore.client,
      COLLECTIONS.users,
      actor.id,
    );
    const known = (member?.twoFactorSessions ?? []).filter((item) => item !== actor.authTime);
    await this.markMember(actor.id, {
      twoFactorSessions: [...known, actor.authTime].slice(-KEPT_SESSIONS),
    });
    return { recoveryLeft: (await this.status(actor)).recoveryLeft };
  }

  /** Coupe la protection : un code est exigé, un poste laissé ouvert ne suffit pas. */
  async disable(actor: TwoFactorActor, code: string): Promise<void> {
    this.refuse(await this.check(actor.id, code));
    await this.clear(actor.id);
    await this.audit('user.2fa.disable', actor, actor.fullName);
  }

  /** Téléphone perdu : un super administrateur retire la protection d'un membre. */
  async reset(memberId: string, by: TwoFactorActor): Promise<void> {
    if (!this.firestore.ready) return void this.store;
    const member = await readOne<MemberRecord>(
      this.firestore.client,
      COLLECTIONS.users,
      memberId,
    );
    if (!member) throw new NotFoundException(`Membre ${memberId} introuvable`);
    await this.clear(memberId);
    await this.audit('user.2fa.reset', by, member.fullName ?? member.email);
  }

  private check(memberId: string, code: string): Promise<Verdict> {
    return this.store.transact([memberId], (docs) =>
      attempt(docs.get(memberId), memberId, (doc) => {
        if (!doc.secret) return null;
        const step = match(doc.secret, code, doc.lastStep);
        if (step !== null) return { lastStep: step };
        const used = hash(code);
        const recovery = doc.recovery ?? [];
        return recovery.includes(used)
          ? { recovery: recovery.filter((item) => item !== used) }
          : null;
      }),
    );
  }

  private refuse(verdict: Verdict): void {
    if (verdict.ok) return;
    if (verdict.reason === 'LOCKED') {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: 'TWO_FACTOR_LOCKED',
          message: 'Trop d’essais. Réessayez dans 15 minutes.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    throw new BadRequestException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: 'TWO_FACTOR_INVALID',
      message: 'Code incorrect ou déjà utilisé.',
    });
  }

  /** La fiche d'abord : si la suite échoue, personne ne reste enfermé dehors. */
  private async clear(memberId: string): Promise<void> {
    await this.markMember(memberId, { twoFactorEnabled: false, twoFactorSessions: [] });
    await this.store.remove(memberId);
  }

  private markMember(memberId: string, patch: Record<string, unknown>): Promise<void> {
    return patchOne(this.firestore.client, COLLECTIONS.users, memberId, patch);
  }

  /** Trace au journal, sans jamais faire échouer l'opération. */
  private async audit(
    action: string,
    by: TwoFactorActor,
    target?: string | null,
  ): Promise<void> {
    const id = newId();
    await this.firestore.client
      .collection(COLLECTIONS.audit)
      .doc(id)
      .set({
        id,
        action,
        target: target ?? null,
        fields: [],
        actorId: by.id,
        actorName: by.fullName ?? null,
        actorRole: by.role ?? null,
        createdAt: new Date(),
      })
      .catch(() => undefined);
  }
}

function match(secret: string, code: string, after?: number): number | null {
  const digits = code.replace(/\s/g, '');
  return /^\d{6}$/.test(digits) ? matchCode(secret, digits, Date.now(), after) : null;
}

/**
 * Un essai compté, à exécuter dans une transaction.
 *
 * L'échec est **renvoyé**, pas levé : une exception annulerait l'écriture du
 * compteur, et le code à 6 chiffres deviendrait devinable par essais répétés.
 */
function attempt(
  doc: TwoFactorDoc | undefined,
  id: string,
  accept: (doc: TwoFactorDoc) => Record<string, unknown> | null,
): { writes: Map<string, Record<string, unknown>>; result: Verdict } {
  if (!doc) return { writes: new Map(), result: { ok: false, reason: 'MISSING' } };
  const now = Date.now();
  if ((doc.lockedUntil ?? 0) > now) {
    return { writes: new Map(), result: { ok: false, reason: 'LOCKED' } };
  }
  const accepted = accept(doc);
  if (accepted) {
    return {
      writes: new Map([[id, { ...accepted, failures: 0, lockedUntil: 0 }]]),
      result: { ok: true },
    };
  }
  const failures = (doc.failures ?? 0) + 1;
  const locked = failures >= MAX_FAILURES;
  return {
    writes: new Map([
      [id, locked ? { failures: 0, lockedUntil: now + LOCK_MS } : { failures }],
    ]),
    result: { ok: false, reason: locked ? 'LOCKED' : 'INVALID' },
  };
}
