import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  Injectable,
  mixin,
  SetMetadata,
  UnauthorizedException,
  type Type,
} from '@nestjs/common';
import type { Request } from 'express';
import { FirebaseAuthService, type MemberRecord } from './auth.service.js';
import { effectivePermissions } from '../common/permissions.js';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';
import { brandShort } from '../common/brand.js';

export type RequestUser = {
  uid: string;
  email?: string;
  name?: string;
  role: string | null;
  permissions: string[];
  /** Fiche `users` du membre (identifiant et agence de rattachement). */
  memberId?: string | null;
  agencyId?: string | null;
  countries?: string[];
  /** Pays administré par la fiche (`country`), borne du périmètre. */
  adminCountry?: string | null;
  /** Pays et villes confiés pour la livraison à moto. */
  motoAreas?: { countries: string[]; zoneIds: string[] } | null;
  fullName?: string | null;
  /**
   * Vrai quand la session n'appartient pas au personnel : client de la
   * boutique, fournisseur qui vient d'ouvrir sa boutique. Son identité est
   * réelle (jeton Firebase signé) mais il n'a aucun droit sur l'entreprise.
   */
  external?: boolean;
  /** Heure de connexion signée dans le jeton : elle identifie la session. */
  authTime?: number;
};

/** Requête enrichie de l'utilisateur authentifié. */
export type AuthenticatedRequest = Request & { user?: RequestUser };

const PENDING_TWO_FACTOR = 'allow-pending-two-factor';

/** Ouvre une route à une connexion qui n'a pas encore donné son code. */
export const AllowPendingTwoFactor = () => SetMetadata(PENDING_TWO_FACTOR, true);

/** Vrai si ce membre doit encore saisir son code pour cette connexion. */
export function twoFactorPending(member: MemberRecord, authTime: unknown): boolean {
  if (member.twoFactorEnabled !== true) return false;
  return typeof authTime !== 'number' || !(member.twoFactorSessions ?? []).includes(authTime);
}

/**
 * Refuse les comptes extérieurs même sur une route qui n'exige qu'une session.
 *
 * Plusieurs routes (liste des colis, carnet clients, tableau de bord) se
 * contentent du jeton : c'est suffisant entre collègues, puisque le service
 * borne ensuite les résultats au périmètre de l'appelant. Une session
 * extérieure n'a, elle, aucun périmètre — elle ne doit donc jamais les ouvrir.
 */
export function assertStaff(request: AuthenticatedRequest): void {
  const user = request.user;
  if (!user) {
    throw new UnauthorizedException(
      `Authentification requise : connectez-vous avec votre compte ${brandShort()}.`,
    );
  }
  if (user.external) {
    throw new ForbiddenException(
      'Cet espace est réservé au personnel. Utilisez votre espace fournisseur ou client.',
    );
  }
}

/** Extrait le jeton d'identification de l'en-tête `Authorization`. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/**
 * Refuse les comptes extérieurs (client, fournisseur) sur une route
 * d'entreprise. À combiner **après** `FirebaseAuthGuard` :
 *
 * ```ts
 * @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
 * ```
 *
 * Sans lui, une session extérieure passerait une route qui se contente d'un
 * jeton — la liste des colis ou le carnet clients, par exemple.
 */
@Injectable()
export class StaffOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    assertStaff(context.switchToHttp().getRequest<AuthenticatedRequest>());
    return true;
  }
}

/**
 * Exige une session Firebase valide.
 *
 * Sans jeton : 401. Avec jeton : `request.user` contient l'`uid`, l'e-mail, le
 * rôle et les permissions issus de la collection `users` (s'ils existent).
 */
@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly auth: FirebaseAuthService,
    private readonly firestore: FirestoreService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerToken(request);

    if (!token) {
      throw new UnauthorizedException(
        `Authentification requise : connectez-vous avec votre compte ${brandShort()}.`,
      );
    }

    const decoded = await this.auth.verifyIdToken(token);
    let member: MemberRecord | null = null;

    // Un jeton signé mais dont l'utilisateur n'est pas résolu (compte supprimé
    // côté Firebase, `sub` incohérent) n'est pas une session : 401, jamais 500.
    if (!decoded.uid) {
      throw new UnauthorizedException('Session expirée ou jeton invalide.');
    }

    member = await this.auth.findMember(decoded.uid);

    // Aucune fiche équipe : le compte Firebase est authentique, mais il
    // n'appartient pas à l'entreprise. Deux cas parfaitement légitimes — un
    // client de la boutique et un fournisseur qui vient d'ouvrir sa boutique —
    // doivent pouvoir appeler **leurs** routes. On les laisse donc entrer avec
    // une identité sans effectif ni permission : les routes d'entreprise sont
    // fermées par `StaffOnlyGuard`, et aucune permission n'est accordée.
    if (!member) {
      if (!this.firestore.ready) {
        throw new ForbiddenException(
          'Base de données non configurée sur le serveur : impossible de vérifier les accès.',
        );
      }

      // Amorçage d'un déploiement neuf : sur une base où **aucun** membre réel
      // n'existe encore, le premier compte à se présenter devient super
      // administrateur. Sans cela, plus personne ne pourrait ouvrir l'espace
      // d'administration. Dès qu'un membre est inscrit, la porte se referme :
      // les connexions suivantes ne créent plus jamais de fiche.
      if (await this.isFirstAccount()) {
        member = await this.provisionFirstAdmin(
          decoded.uid,
          decoded.email,
          decoded.name,
        );
      }

      if (!member) {
        // Un compte inconnu ne devient **jamais** membre du personnel : la
        // fiche équipe est créée par un administrateur, pas par une connexion.
        request.user = {
          uid: decoded.uid,
          email: decoded.email,
          name: decoded.name,
          role: 'CUSTOMER',
          permissions: [],
          memberId: null,
          agencyId: null,
          countries: [],
          adminCountry: null,
          fullName: decoded.name ?? null,
          external: true,
        };

        void this.auth.touchLastConnection(decoded.uid);

        return true;
      }
    }

    if (member.isActive === false) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'ACCOUNT_DISABLED',
        message: 'Ce compte a été désactivé.',
      });
    }

    if (
      twoFactorPending(member, decoded.auth_time) &&
      !Reflect.getMetadata(PENDING_TWO_FACTOR, context.getHandler())
    ) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'TWO_FACTOR_REQUIRED',
        message: 'Saisissez votre code de sécurité pour continuer.',
      });
    }

    request.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name ?? member.fullName,
      role: member.role ?? 'AGENT',
      permissions: member.permissions ?? [],
      memberId: member.id,
      agencyId: member.agencyId ?? null,
      countries: member.countries ?? [],
      adminCountry: member.country ?? null,
      motoAreas: member.motoAreas ?? null,
      fullName: member.fullName ?? null,
      authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : undefined,
    };

    // Rattrapage non bloquant de la date de dernière connexion.
    void this.auth.touchLastConnection(decoded.uid);

    return true;
  }

  /**
   * Vrai si la base ne contient encore aucun membre réel.
   *
   * Les fiches du jeu de démonstration (adresses `@muanabitinda.cd`, sans
   * `uid`) ne comptent pas : elles ne doivent pas empêcher l'amorçage.
   */
  private async isFirstAccount(): Promise<boolean> {
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.users)
      .limit(50)
      .get();
    // Aucun membre **réel** : toutes les fiches présentes sont soit le jeu de
    // démonstration, soit sans `uid`. (La condition s'écrit avec `some` : une
    // seule fiche réelle suffit à fermer l'amorçage.)
    return !snapshot.docs.some(
      (doc) => Boolean(doc.get('uid')) && !isDemoIdentity(doc.get('email')),
    );
  }

  /** Crée la fiche administrateur du tout premier compte connecté. */
  private async provisionFirstAdmin(
    uid: string,
    email?: string,
    name?: string,
  ): Promise<MemberRecord> {
    const users = this.firestore.client.collection(COLLECTIONS.users);

    // Un administrateur a pu préparer la fiche à la main avec le même e-mail,
    // sans `uid` : on la rattache au compte plutôt que d'en créer une seconde.
    if (email) {
      const byEmail = await users.where('email', '==', email).limit(1).get();
      if (!byEmail.empty) {
        const doc = byEmail.docs[0];
        await users
          .doc(doc.id)
          .set({ uid, lastConnectionAt: new Date() }, { merge: true });
        const data = doc.data() as Omit<MemberRecord, 'id'>;
        return { ...data, id: doc.id };
      }
    }

    const id = this.firestore.newId();
    const record = {
      email: email ?? null,
      fullName: name ?? email?.split('@')[0] ?? 'Administrateur',
      phone: null,
      role: 'SUPER_ADMIN',
      agencyId: null,
      countries: [],
      permissions: [],
      isActive: true,
      uid,
      lastConnectionAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      searchKey: `${name ?? ''} ${email ?? ''}`.toLowerCase(),
    };

    await users.doc(id).set({ ...record, id });
    return { id, ...record };
  }
}

/** Vrai pour les fiches issues du jeu de démonstration (jamais connectées). */
export function isDemoIdentity(email: unknown): boolean {
  return typeof email === 'string' && email.endsWith('@muanabitinda.cd');
}

/**
 * Rôles autorisés à modifier les données de l'entreprise (sans permission
 * explicite). Les rôles ajoutés au modèle international (direction pays,
 * responsable logistique…) passent par la permission, jamais par ce repli.
 */
const MANAGING_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'COUNTRY_ADMIN',
  'MANAGER',
]);

/**
 * Exige un rôle de gestion (ADMIN/MANAGER) ou une permission explicite.
 * À utiliser **après** `FirebaseAuthGuard`.
 *
 * Usage : `@UseGuards(FirebaseAuthGuard, ManagerGuard('users.manage'))`
 */
export const ManagerGuard = (permission?: string): Type<CanActivate> => {
  @Injectable()
  class ManagerGuardMixin implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
      const user = request.user;

      if (!user) throw new UnauthorizedException('Authentification requise.');

      // Avec une permission explicite, la permission fait foi : c'est elle qui
      // distingue un responsable d'un administrateur (les agences restent par
      // exemple réservées à l'administrateur, voir `common/permissions.ts`).
      // Sans permission, un rôle de gestion suffit.
      const allowed =
        permission !== undefined
          ? effectivePermissions(user.role as never, user.permissions).includes(permission)
          : user.role !== null && MANAGING_ROLES.has(user.role);

      if (!allowed) {
        throw new ForbiddenException(
          'Action réservée aux administrateurs et gestionnaires.',
        );
      }

      return true;
    }
  }

  return mixin(ManagerGuardMixin);
};
