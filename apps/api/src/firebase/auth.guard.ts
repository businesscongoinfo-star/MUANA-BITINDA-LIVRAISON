import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  mixin,
  UnauthorizedException,
  type Type,
} from '@nestjs/common';
import type { Request } from 'express';
import { FirebaseAuthService, type MemberRecord } from './auth.service.js';
import { effectivePermissions } from '../common/permissions.js';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';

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
  fullName?: string | null;
};

/** Requête enrichie de l'utilisateur authentifié. */
export type AuthenticatedRequest = Request & { user?: RequestUser };

/** Extrait le jeton d'identification de l'en-tête `Authorization`. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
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
        'Authentification requise : connectez-vous avec votre compte Muana Bitinda.',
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
    if (!member && this.firestore.ready) {
      // Un client qui s'inscrit en ligne obtient un compte Firebase : il ne
      // doit **jamais** être provisionné comme membre du personnel. Sans ce
      // contrôle, la première connexion d'un client créait une fiche équipe —
      // ADMIN qui plus est, si c'était le premier compte réel.
      if (await this.isCustomerAccount(decoded.uid)) {
        throw new ForbiddenException(
          'Cet espace est réservé au personnel. Utilisez votre espace client.',
        );
      }

      // Premier accès du personnel : la fiche équipe est créée à partir du
      // compte Firebase.
      member = await this.provisionMember(
        decoded.uid,
        decoded.email,
        decoded.name,
      );
    }

    // Aucune fiche équipe : le compte Firebase existe, mais il n'est pas membre
    // de l'entreprise. On refuse explicitement (403) au lieu de l'admettre
    // silencieusement comme administrateur.
    if (!member) {
      throw new ForbiddenException(
        this.firestore.ready
          ? 'Ce compte n’a pas accès à l’espace d’administration.'
          : 'Base de données non configurée sur le serveur : impossible de vérifier les accès.',
      );
    }

    if (member.isActive === false) {
      throw new ForbiddenException('Ce compte a été désactivé.');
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
      fullName: member.fullName ?? null,
    };

    // Rattrapage non bloquant de la date de dernière connexion.
    void this.auth.touchLastConnection(decoded.uid);

    return true;
  }

  /**
   * Vrai quand le compte Firebase possède une fiche client.
   *
   * La fiche client est écrite à l'inscription en ligne (`POST /public/register`)
   * avec l'`uid` Firebase : sa présence suffit à distinguer un client d'un
   * membre du personnel qui se connecte pour la première fois.
   */
  private async isCustomerAccount(uid: string): Promise<boolean> {
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.customers)
      .where('uid', '==', uid)
      .limit(1)
      .get();
    return !snapshot.empty;
  }

  /**
   * Crée (ou rattache) la fiche équipe du premier utilisateur connecté.
   *
   * Le premier compte à se connecter devient **ADMIN** : c'est l'amorçage de
   * l'espace d'administration, sans script manuel.
   */
  private async provisionMember(
    uid: string,
    email?: string,
    name?: string,
  ): Promise<MemberRecord | null> {
    const db = this.firestore.client;
    const users = db.collection(COLLECTIONS.users);

    // Un membre créé par un administrateur avec le même e-mail est rattaché.
    let existing: MemberRecord | null = null;
    if (email) {
      const byEmail = await users.where('email', '==', email).limit(1).get();
      if (!byEmail.empty) {
        const doc = byEmail.docs[0];
        existing = { id: doc.id, ...(doc.data() as Omit<MemberRecord, 'id'>) };
        await users
          .doc(doc.id)
          .set({ uid, lastConnectionAt: new Date() }, { merge: true });
        return { ...existing, lastConnectionAt: new Date() };
      }
    }

    // Le premier compte *réel* devient administrateur. Les fiches du jeu de
    // démonstration (adresses `@muanabitinda.cd`, sans `uid`) ne comptent pas :
    // sinon le premier vrai utilisateur serait créé simple agent, sans aucun
    // administrateur pour gérer l'équipe.
    const accounts = await users.get();
    const isFirstAccount = accounts.docs.every(
      (doc) => doc.get('uid') || isDemoIdentity(doc.get('email')),
    );

    const id = this.firestore.newId();
    const record = {
      email: email ?? null,
      fullName: name ?? email?.split('@')[0] ?? 'Nouveau membre',
      phone: null,
      role: isFirstAccount ? 'ADMIN' : 'AGENT',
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
