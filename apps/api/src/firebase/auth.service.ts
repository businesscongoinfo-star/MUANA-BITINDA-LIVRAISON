import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTVerifyGetKey,
} from 'jose';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';
import { readServiceAccount } from './credentials.js';
import { FirebaseAccountsService } from './firebase-accounts.service.js';

/** Revendications d'un jeton d'identification Firebase vérifié. */
export type DecodedIdToken = {
  uid: string;
  email?: string;
  name?: string;
  [claim: string]: unknown;
};

/**
 * Projet émetteur d'un jeton Firebase (`https://securetoken.google.com/<id>`),
 * lu **sans** vérification de signature — il ne sert qu'à choisir les clés et
 * l'audience attendues, la signature étant vérifiée juste après.
 */
function decodeIssuer(token: string): { projectId: string } | null {
  try {
    const payloadSegment = token.split('.')[1];
    if (!payloadSegment) return null;
    const payload = JSON.parse(
      Buffer.from(payloadSegment, 'base64url').toString('utf8'),
    ) as { iss?: unknown; aud?: unknown };
    const iss = typeof payload.iss === 'string' ? payload.iss : '';
    if (!iss.startsWith(ISSUER_PREFIX)) return null;
    const projectId = iss.slice(ISSUER_PREFIX.length);
    if (!projectId || projectId !== payload.aud) return null;
    return { projectId };
  } catch {
    return null;
  }
}

/**
 * Clés publiques de Firebase Authentication.
 *
 * On n'utilise **pas** `firebase-admin/auth` : il dépend de `jwks-rsa`, qui
 * charge `jose` (ESM pur) avec `require()` — refusé par le runtime serverless
 * de Vercel (`ERR_REQUIRE_ESM`), ce qui faisait échouer tout le démarrage.
 * `jose` est ici importé directement, en ESM.
 */
const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const ISSUER_PREFIX = 'https://securetoken.google.com/';

export type MemberRecord = {
  id: string;
  /** Compte Firebase lié à la fiche, s'il y en a un. */
  uid?: string | null;
  role?: string;
  permissions?: string[];
  isActive?: boolean;
  countries?: string[];
  /** Pays administré (fiche `country`), borne le périmètre d'un admin pays. */
  country?: string | null;
  agencyId?: string | null;
  /** Pays et villes confiés pour la livraison à moto. */
  motoAreas?: { countries: string[]; zoneIds: string[] } | null;
  email?: string | null;
  fullName?: string;
  lastConnectionAt?: Date;
  /** Double authentification exigée à la connexion. */
  twoFactorEnabled?: boolean;
  /** Connexions déjà vérifiées par un code (`auth_time` du jeton). */
  twoFactorSessions?: number[];
};

/**
 * Firebase Authentication côté serveur.
 *
 * L'API vérifie le jeton `Authorization: Bearer <idToken>` envoyé par le
 * navigateur. Le rôle et les permissions proviennent de la fiche du membre
 * dans Firestore (collection `users`, champ `uid`).
 */
@Injectable()
export class FirebaseAuthService {
  private readonly logger = new Logger('FirebaseAuthService');
  private keys?: JWTVerifyGetKey;
  private projectId: string | null = null;
  /** Raison lisible quand la vérification n'est pas possible. */
  private unavailable: string | null = null;

  constructor(
    private readonly firestore: FirestoreService,
    private readonly accounts: FirebaseAccountsService,
  ) {
    if (!this.firestore.enabled) {
      this.unavailable =
        'Firebase n’est pas configuré sur le serveur (FIREBASE_SERVICE_ACCOUNT ou les variables FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) : impossible de vérifier les sessions.';
      return;
    }

    // Le projet est déterminé à partir de la clé, avant toute initialisation :
    // vérifier un jeton ne requiert que l'identifiant du projet et les clés
    // publiques de Google, jamais la clé privée. Si l'initialisation du SDK
    // échoue (clé privée abîmée, par exemple), la connexion reste donc
    // possible et seul Firestore est indisponible.
    const credentials = readServiceAccount();
    this.projectId =
      credentials?.project_id ?? process.env.FIREBASE_PROJECT_ID ?? null;

    try {
      const app: App = getApps()[0] ?? this.createApp();
      this.projectId = app.options.projectId ?? this.projectId;
    } catch (error) {
      this.logger.warn(
        `Initialisation de firebase-admin incomplète (vérification des jetons maintenue) : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    if (!this.projectId) {
      this.unavailable =
        'Le projet Firebase n’a pas pu être déterminé (project_id absent de la clé de compte de service).';
    }
  }

  private createApp(): App {
    // Mêmes sources que Firestore (JSON complet ou trois variables séparées).
    const credentials = readServiceAccount();
    if (credentials) {
      return initializeApp({
        credential: cert(credentials),
        projectId: credentials.project_id,
      });
    }
    return initializeApp({ credential: applicationDefault() });
  }

  /** Identifiant du projet Firebase configuré côté serveur (diagnostic). */
  get configuredProjectId(): string | null {
    return this.projectId;
  }

  /** Raison lisible quand la vérification n'est pas possible. */
  get unavailableReason(): string | null {
    return this.unavailable;
  }

  /** Vrai si les jetons peuvent être vérifiés. */
  get ready(): boolean {
    return Boolean(this.projectId);
  }

  private jwks(): JWTVerifyGetKey {
    if (!this.keys) {
      this.keys = createRemoteJWKSet(new URL(JWKS_URL));
    }
    return this.keys;
  }

  /**
   * Vérifie un jeton d'identification Firebase (signature RS256, audience et
   * émetteur du projet) et renvoie ses revendications.
   */
  async verifyIdToken(token: string): Promise<DecodedIdToken> {
    if (!this.projectId) {
      // Le service de vérification n'existe pas : ce n'est pas la session de
      // l'utilisateur qui est en cause (401), mais la configuration serveur.
      throw new ServiceUnavailableException(
        this.unavailable ??
          'Firebase Authentication n’est pas configuré sur le serveur.',
      );
    }

    try {
      // Le jeton Firebase est signé en RS256 ; les clés du JWKS Google sont
      // publiques, aucune clé de compte de service n'est nécessaire ici.
      if (decodeProtectedHeader(token).alg !== 'RS256') {
        throw new Error('algorithme de signature inattendu');
      }

      // Clés et revendications attendues : celles du projet émetteur du jeton
      // (identique au projet configuré, sauf si la clé vient d'un projet
      // Firebase distinct).
      const issuer = decodeIssuer(token);
      const projectOfToken = issuer?.projectId ?? this.projectId;

      const { payload } = await jwtVerify(token, this.jwks(), {
        issuer: `${ISSUER_PREFIX}${projectOfToken}`,
        audience: projectOfToken,
        algorithms: ['RS256'],
      });

      const uid =
        typeof payload.user_id === 'string' ? payload.user_id : payload.sub;
      if (!uid || typeof payload.auth_time !== 'number') {
        throw new Error('revendications incomplètes');
      }

      return {
        ...payload,
        uid,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        name: typeof payload.name === 'string' ? payload.name : undefined,
      };
    } catch (error) {
      this.logger.warn(
        `Jeton refusé : ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new UnauthorizedException('Session expirée ou jeton invalide.');
    }
  }

  /**
   * Fiche équipe liée à un compte Firebase (champ `uid`), si elle existe.
   *
   * Firebase Authentication peut être configuré sans Firestore (projet sans
   * base, ou base injoignable). Dans ce cas la vérification du jeton suffit :
   * la fiche équipe est simplement absente, et c'est l'appelant qui décide de
   * la suite. Renvoyer `null` ici évite une erreur 500 sur `client`.
   */
  async findMember(uid: string): Promise<MemberRecord | null> {
    if (!this.firestore.ready) return null;

    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.users)
      .where('uid', '==', uid)
      .limit(1)
      .get();

    if (snapshot.empty) return null;
    const doc = snapshot.docs[0];
    return { id: doc.id, ...(doc.data() as Omit<MemberRecord, 'id'>) };
  }

  /**
   * Fiche équipe par son identifiant (`users/<id>`), pas par compte Firebase.
   *
   * Sert à l'équipe d'une boutique : on y rattache une **fiche** existante, et
   * l'écran doit pouvoir afficher son nom sans charger tout l'annuaire. Sans
   * base, `null` est renvoyé — comme `findMember`.
   */
  async findMemberById(id: string): Promise<MemberRecord | null> {
    if (!this.firestore.ready || !id) return null;
    const doc = await this.firestore.client
      .collection(COLLECTIONS.users)
      .doc(id)
      .get()
      .catch(() => null);
    if (!doc?.exists) return null;
    return { id: doc.id, ...(doc.data() as Omit<MemberRecord, 'id'>) };
  }

  /** Fiche équipe par e-mail : sert à composer l'équipe d'une boutique. */
  async findMemberByEmail(email: string): Promise<MemberRecord | null> {
    const wanted = email.trim().toLowerCase();
    if (!this.firestore.ready || !wanted) return null;
    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.users)
      .where('email', '==', wanted)
      .limit(1)
      .get()
      .catch(() => null);
    if (!snapshot || snapshot.empty) return null;
    const doc = snapshot.docs[0];
    return { id: doc.id, ...(doc.data() as Omit<MemberRecord, 'id'>) };
  }

  /**
   * Crée un compte Firebase (e-mail / mot de passe) et renvoie son uid.
   *
   * Passe par `FirebaseAccountsService` (API REST) et non par
   * `firebase-admin/auth`, incompatible avec le runtime Vercel : voir la note
   * en tête de `firebase-accounts.service.ts`.
   */
  async createAccount(
    email: string,
    password: string,
    name?: string,
  ): Promise<{ uid: string; created: boolean }> {
    if (!this.projectId) {
      throw new ServiceUnavailableException(
        this.unavailable ?? 'Firebase n’est pas configuré sur le serveur.',
      );
    }
    return this.accounts.createAccount({ email, password, displayName: name });
  }

  /** Écrit une fiche membre (collection `users`) pour un compte Firebase. */
  async createMemberRecord(input: {
    uid: string;
    email: string;
    fullName: string;
    role: string;
    permissions: string[];
  }): Promise<MemberRecord> {
    const db = this.firestore.client;
    const id = this.firestore.newId();
    const now = new Date();

    const record = {
      email: input.email,
      fullName: input.fullName,
      phone: null,
      role: input.role,
      agencyId: null,
      countries: [],
      permissions: input.permissions,
      isActive: true,
      uid: input.uid,
      lastConnectionAt: now,
      createdAt: now,
      updatedAt: now,
      searchKey: `${input.fullName} ${input.email}`.toLowerCase(),
    };

    await db
      .collection(COLLECTIONS.users)
      .doc(id)
      .set({ ...record, id });
    return { id, ...record };
  }

  /**
   * Met à jour la dernière connexion, au plus une fois par minute.
   * Un échec d'écriture ne doit jamais faire échouer la requête.
   */
  async touchLastConnection(uid: string): Promise<void> {
    if (!this.firestore.ready) return;

    try {
      const member = await this.findMember(uid);
      if (!member) return;

      const last = member.lastConnectionAt
        ? new Date(member.lastConnectionAt).getTime()
        : 0;
      if (Date.now() - last < 60_000) return;

      await this.firestore.client
        .collection(COLLECTIONS.users)
        .doc(member.id)
        .set({ lastConnectionAt: new Date() }, { merge: true });
    } catch {
      // Confort : jamais bloquant.
    }
  }
}
