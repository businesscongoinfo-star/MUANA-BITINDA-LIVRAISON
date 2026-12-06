import {
  Global,
  Injectable,
  Module,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { FirestoreService } from './firestore.service.js';
import { seedFirestore } from './firestore.seed.js';
import { FirebaseAuthService } from './auth.service.js';
import { FirebaseAuthGuard } from './auth.guard.js';
import { FirebaseAccountsService } from './firebase-accounts.service.js';
import { AdminBootstrapService } from './admin-bootstrap.service.js';
import { DatasetBootstrapService } from './dataset-bootstrap.service.js';

/**
 * Amorçage optionnel : `MB_SEED_IF_EMPTY=1` remplit Firestore avec le jeu de
 * démonstration la première fois (idempotent, marqueur `meta/seed`).
 *
 * Les données de démonstration peuvent ensuite être supprimées depuis la
 * console Firebase pour ne garder que les vraies données.
 */
@Injectable()
export class FirestoreBootstrap implements OnApplicationBootstrap {
  constructor(private readonly firestore: FirestoreService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.firestore.ready) return;
    if (process.env.MB_SEED_IF_EMPTY !== '1') return;

    const result = await seedFirestore(this.firestore.client);
    if (result.seeded) {
      console.log('[firestore] Données de démonstration amorcées.');
    }
  }
}

@Global()
@Module({
  providers: [
    FirestoreService,
    FirestoreBootstrap,
    AdminBootstrapService,
    DatasetBootstrapService,
    FirebaseAccountsService,
    FirebaseAuthService,
    FirebaseAuthGuard,
  ],
  exports: [
    FirestoreService,
    FirebaseAuthService,
    FirebaseAuthGuard,
    FirebaseAccountsService,
  ],
})
export class FirebaseModule {}
