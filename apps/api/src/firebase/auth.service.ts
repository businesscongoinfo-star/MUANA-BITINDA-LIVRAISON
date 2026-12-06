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
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';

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
  private auth?: Auth;

  constructor(private readonly firestore: FirestoreService) {
    if (!this.firestore.enabled) return;

    try {
      const app: App = getApps()[0] ?? this.createApp();
      this.auth = getAuth(app);
    } catch (error) {
      this.logger.error(
        `Authentification Firebase indisponible : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private createApp(): App {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw) {
      const credentials = JSON.parse(raw);
      if (typeof credentials.private_key === 'string') {
        credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');
      }
      return initializeApp({
        credential: cert(credentials),
        projectId: credentials.project_id ?? credentials.projectId,
      });
    }
    return initializeApp({ credential: applicationDefault() });
  }

  /** Vrai si les jetons peuvent être vérifiés. */
  get ready(): boolean {
    return this.auth !== undefined;
  }

  /** Vérifie un jeton d'identification et renvoie ses revendications. */
  async verifyIdToken(token: string): Promise<DecodedIdToken> {
    if (!this.auth) {
      throw new ServiceUnavailableException(
        'Firebase Authentication n’est pas configuré sur le serveur.',
      );
    }

    try {
      return await this.auth.verifyIdToken(token, true);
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
