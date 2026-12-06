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

/** Revendications d'un jeton d'identification Firebase vérifié. */
export type DecodedIdToken = {
  uid: string;
  email?: string;
  name?: string;
  [claim: string]: unknown;
};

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
  role?: string;
  permissions?: string[];
  isActive?: boolean;
  countries?: string[];
  email?: string | null;
  fullName?: string;
  lastConnectionAt?: Date;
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

  constructor(private readonly firestore: FirestoreService) {
    if (!this.firestore.enabled) {
      this.unavailable =
        'Firebase n’est pas configuré sur le serveur (FIREBASE_SERVICE_ACCOUNT ou les variables FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) : impossible de vérifier les sessions.';
      return;
    }

    try {
      const app: App = getApps()[0] ?? this.createApp();
      this.projectId =
        app.options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? null;

      if (!this.projectId) {
        this.unavailable =
          'Le projet Firebase n’a pas pu être déterminé (project_id absent de la clé de compte de service).';
      }
    } catch (error) {
      this.unavailable = `Configuration Firebase invalide : ${
        error instanceof Error ? error.message : String(error)
      }`;
      this.logger.error(
        `Authentification Firebase indisponible : ${this.unavailable}`,
      );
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

      const { payload } = await jwtVerify(token, this.jwks(), {
        issuer: `${ISSUER_PREFIX}${this.projectId}`,
        audience: this.projectId,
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

  /** Fiche équipe liée à un compte Firebase (champ `uid`), si elle existe. */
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
