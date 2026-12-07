import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Logger,
  Post,
  Query,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { Role } from '../common/enums.js';
import { ALL_PERMISSIONS } from '../common/permissions.js';

/**
 * Amorçage de l'administration par jeton de service.
 *
 * Sur un déploiement neuf, la création d'un compte passe par la page
 * « Créer un compte » du site. Si elle a été refusée (inscription désactivée
 * dans la console, mot de passe trop court…), il n'existait aucune solution
 * sans accès à Firestore.
 *
 * `POST /api/auth/bootstrap` avec l'en-tête `x-bootstrap-token` crée le compte
 * Firebase **et** sa fiche équipe ADMIN. Le jeton est la variable
 * d'environnement `BOOTSTRAP_TOKEN` : l'opération est donc impossible tant
 * qu'elle n'est pas définie. Elle est idempotente : un compte déjà existant
 * est simplement rattaché, sans changer son mot de passe.
 *
 * `GET /api/auth/bootstrap` indique seulement si l'amorçage est disponible.
 */
@Controller('auth/bootstrap')
export class BootstrapController {
  private readonly logger = new Logger('BootstrapController');

  constructor(
    private readonly auth: FirebaseAuthService,
    private readonly firestore: FirestoreService,
  ) {}

  @Get()
  availability() {
    return {
      available: Boolean(process.env.BOOTSTRAP_TOKEN) && this.firestore.ready,
      reason: !process.env.BOOTSTRAP_TOKEN
        ? 'BOOTSTRAP_TOKEN n’est pas définie sur le serveur.'
        : !this.firestore.ready
          ? 'Firebase n’est pas configuré : la fiche équipe ne peut pas être créée.'
          : null,
    };
  }

  /**
   * Diagnostic temporaire de la connexion (à retirer).
   *
   * Répond uniquement des booléens : le compte existe-t-il dans Firebase
   * Authentication, et la clé d'API publique du projet est-elle acceptée ?
   * Aucun mot de passe n'est transmis, aucune valeur de secret n'est renvoyée.
   */
  @Get('diagnostic')
  async diagnostic(@Query('email') email?: string) {
    if (!email || !email.includes('@')) {
      throw new BadRequestException('Adresse e-mail requise.');
    }

    return this.auth.diagnoseAccount(email.trim().toLowerCase());
  }

  @Post()
  async create(@Headers('x-bootstrap-token') token: string | undefined) {
    this.assertToken(token);

    if (!this.firestore.ready) {
      throw new ServiceUnavailableException(
        'Firebase n’est pas configuré : renseignez la clé de compte de service, puis redéployez.',
      );
    }

    const email = process.env.BOOTSTRAP_EMAIL?.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_PASSWORD;
    if (!email || !password) {
      throw new ServiceUnavailableException(
        'BOOTSTRAP_EMAIL et BOOTSTRAP_PASSWORD doivent être définies pour créer le compte.',
      );
    }

    const account = await this.auth.createAccount(
      email,
      password,
      process.env.BOOTSTRAP_NAME?.trim() || 'Administrateur',
    );

    if (!account.created) {
      throw new BadRequestException(
        `Un compte Firebase utilise déjà l’adresse ${email}. Connectez-vous avec son mot de passe actuel, ou changez BOOTSTRAP_EMAIL.`,
      );
    }

    const uid = account.uid;
    const member = await this.auth.findMember(uid);

    if (member) {
      // Compte et fiche déjà présents : on ne touche ni au mot de passe ni au
      // rôle, on confirme seulement l'état.
      return {
        created: false,
        message:
          'Ce compte existe déjà : connectez-vous avec le mot de passe actuel. Supprimez BOOTSTRAP_TOKEN si vous ne l’utilisez plus.',
        email,
        role: member.role ?? Role.AGENT,
      };
    }

    const record = await this.auth.createMemberRecord({
      uid,
      email,
      fullName: process.env.BOOTSTRAP_NAME?.trim() || 'Administrateur',
      role: Role.ADMIN,
      permissions: [...ALL_PERMISSIONS],
    });

    this.logger.log(`Compte administrateur amorcé pour ${email}.`);

    return {
      created: true,
      message:
        'Compte administrateur créé. Connectez-vous avec cette adresse et ce mot de passe, puis supprimez BOOTSTRAP_TOKEN dans Vercel et redéployez.',
      email,
      role: record.role,
      memberId: record.id,
    };
  }

  /** Comparaison à temps constant : le jeton ne doit pas fuiter par timing. */
  private assertToken(candidate: string | undefined): void {
    const expected = process.env.BOOTSTRAP_TOKEN ?? '';
    if (!expected) {
      throw new ServiceUnavailableException(
        'L’amorçage n’est pas activé : définissez BOOTSTRAP_TOKEN dans Vercel.',
      );
    }

    const given = candidate ?? '';
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Jeton d’amorçage invalide.');
    }
  }
}
