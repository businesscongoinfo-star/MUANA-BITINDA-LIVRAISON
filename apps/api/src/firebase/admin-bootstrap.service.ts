import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { FirebaseAuthService } from './auth.service.js';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';
import { Role } from '../common/enums.js';
import { ALL_PERMISSIONS } from '../common/permissions.js';

/**
 * Création automatique du premier administrateur au démarrage.
 *
 * Sur un déploiement neuf, personne ne peut créer de compte depuis le site si
 * l'inscription Firebase est refusée, et il n'y a aucun accès direct à
 * Firestore. L'amorçage se fait donc ici, **une seule fois**, à condition que
 * l'exploitant ait explicitement défini `BOOTSTRAP_TOKEN` (preuve d'intention)
 * et les identifiants souhaités.
 *
 * Le garde-fou est un simple comptage : dès qu'un administrateur existe, la
 * routine ne fait rien. Elle n'écrase donc jamais un compte ni un mot de passe
 * existant, et peut être laissée en place sans risque.
 */
@Injectable()
export class AdminBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger('AdminBootstrap');

  constructor(
    private readonly firestore: FirestoreService,
    private readonly auth: FirebaseAuthService,
  ) {}

  /** Vrai si l'amorçage est configuré sur ce déploiement. */
  static get configured(): boolean {
    return Boolean(
      process.env.BOOTSTRAP_TOKEN &&
      process.env.BOOTSTRAP_EMAIL &&
      process.env.BOOTSTRAP_PASSWORD,
    );
  }

  /** Vrai si au moins un administrateur « réel » (avec uid) existe. */
  async adminExists(): Promise<boolean> {
    if (!this.firestore.ready) return false;

    const snapshot = await this.firestore.client
      .collection(COLLECTIONS.users)
      .where('role', 'in', [Role.SUPER_ADMIN, Role.ADMIN])
      .limit(10)
      .get();

    return snapshot.docs.some((doc) => Boolean(doc.get('uid')));
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!AdminBootstrapService.configured) return;
    if (!this.firestore.ready) return;

    try {
      if (await this.adminExists()) return;

      const email = process.env.BOOTSTRAP_EMAIL!.trim().toLowerCase();
      const password = process.env.BOOTSTRAP_PASSWORD!;
      const fullName = process.env.BOOTSTRAP_NAME?.trim() || 'Administrateur';

      const account = await this.auth.createAccount(email, password, fullName);
      if (!account.created) {
        this.logger.warn(
          `Amorçage ignoré : un compte Firebase utilise déjà ${email}.`,
        );
        return;
      }

      await this.auth.createMemberRecord({
        uid: account.uid,
        email,
        fullName,
        role: Role.SUPER_ADMIN,
        permissions: [...ALL_PERMISSIONS],
      });

      this.logger.log(`Administrateur créé pour ${email}.`);
      this.logger.warn(
        'Supprimez BOOTSTRAP_TOKEN / BOOTSTRAP_PASSWORD dans Vercel : l’amorçage n’a plus lieu d’être.',
      );
    } catch (error) {
      // Un amorçage raté ne doit jamais empêcher l'API de démarrer.
      this.logger.error(
        `Amorçage impossible : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
