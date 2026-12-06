import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

/**
 * Accès à Cloud Firestore.
 *
 * Deux façons de configurer les identifiants (par ordre de priorité) :
 *  1. `FIREBASE_SERVICE_ACCOUNT` — le JSON complet de la clé de compte de
 *     service, sur une seule ligne (recommandé sur Vercel) ;
 *  2. `GOOGLE_APPLICATION_CREDENTIALS` — chemin d'un fichier JSON
 *     (`applicationDefault()`).
 *
 * Si rien n'est configuré, `enabled` reste faux : les services retombent sur le
 * mode démonstration en mémoire, exactement comme avant.
 */
@Injectable()
export class FirestoreService implements OnModuleDestroy {
  private readonly logger = new Logger('FirestoreService');
  private app?: App;
  private db?: Firestore;

  /** Vrai si une configuration Firebase exploitable a été trouvée. */
  readonly enabled: boolean;

  constructor() {
    this.enabled = this.configure();
  }

  private configure(): boolean {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;

    try {
      if (raw && raw.trim().length > 0) {
        const credentials = JSON.parse(raw);

        // Sur Vercel, les retours à la ligne de la clé privée sont souvent
        // échappés (`\n` littéraux) : on les restaure.
        if (typeof credentials.private_key === 'string') {
          credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');
        }
        if (typeof credentials.privateKey === 'string') {
          credentials.privateKey = credentials.privateKey.replace(/\\n/g, '\n');
        }

        this.app =
          getApps()[0] ??
          initializeApp({
            credential: cert(credentials),
            projectId: credentials.project_id ?? credentials.projectId,
          });
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        this.app = getApps()[0] ?? initializeApp({ credential: applicationDefault() });
      } else {
        delete process.env.MB_DATA_BACKEND;
        return false;
      }

      this.db = getFirestore(this.app);
      this.db.settings({ ignoreUndefinedProperties: true });
      process.env.MB_DATA_BACKEND = 'firestore';
      this.logger.log(
        `Firestore activé (projet ${this.app.options.projectId ?? 'inconnu'})`,
      );
      return true;
    } catch (error) {
      delete process.env.MB_DATA_BACKEND;
      this.logger.error(
        `Configuration Firebase invalide : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }

  /** Firestore, ou une 503 explicite si la configuration est absente. */
  get client(): Firestore {
    if (!this.db) {
      throw new ServiceUnavailableException(
        'Firebase n’est pas configuré : renseignez FIREBASE_SERVICE_ACCOUNT.',
      );
    }
    return this.db;
  }

  /** Vrai si Firestore est prêt (raccourci lisible dans les services). */
  get ready(): boolean {
    return this.db !== undefined;
  }

  /** Identifiant unique pour un nouveau document. */
  newId(): string {
    return randomUUID();
  }

  onModuleDestroy(): void {
    // Le SDK gère ses propres connexions ; rien à fermer explicitement.
  }
}
