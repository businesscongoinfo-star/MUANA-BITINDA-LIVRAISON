import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, StaffOnlyGuard, type AuthenticatedRequest } from '../firebase/auth.guard.js';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { Role } from '../common/enums.js';
import { UsersService } from '../users/users.service.js';
import { IntegrationsService } from '../site/integrations.service.js';
import { ALL_PERMISSIONS, effectivePermissions } from '../common/permissions.js';
import {
  ChangePasswordDto,
  UpdateProfileDto,
  isAvatarValue,
} from './profile.dto.js';

/**
 * Profil du compte connecté.
 *
 * Sert au front pour afficher le nom, la photo, le rôle, les pays de travail et
 * les permissions effectives (rôle + extras), sans dupliquer la logique. C'est
 * aussi depuis ici que chacun modifie son nom, sa photo et son mot de passe :
 * les réglages d'un membre ne demandent pas les droits d'administration.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: FirebaseAuthService,
    private readonly accounts: FirebaseAccountsService,
    private readonly firestore: FirestoreService,
    private readonly users: UsersService,
    private readonly integrations: IntegrationsService,
  ) {}

  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async me(@Req() request: AuthenticatedRequest) {
    const user = request.user!;

    // Compte extérieur (client, fournisseur) : profil minimal, et surtout
    // **aucune** fiche équipe. C'est ici que le provisionnement implicite
    // transformait autrefois le premier venu en membre du personnel.
    if (user.external) {
      return {
        uid: user.uid,
        email: user.email ?? null,
        fullName: user.name ?? null,
        avatarUrl: null,
        phone: null,
        role: 'CUSTOMER',
        countries: [],
        agencyId: null,
        permissions: [],
        effectivePermissions: [],
        isActive: true,
        memberId: null,
        availablePermissions: [],
      };
    }

    let member = await this.auth.findMember(user.uid);

    // Fiche absente (compte créé hors de l'application) : on la crée plutôt que
    // de laisser les Réglages sans identité à éditer.
    if (!member && user.role !== null) {
      try {
        await this.users.ensureSelf({
          uid: user.uid,
          email: user.email ?? null,
          name: user.name ?? null,
        });
        member = await this.auth.findMember(user.uid);
      } catch {
        // Une fiche impossible à créer ne doit pas empêcher l'affichage du
        // profil : le rôle du jeton (garde) reste la source de vérité.
      }
    }

    const role = (member?.role ?? Role.AGENT) as Role;
    const extras = member?.permissions ?? [];

    return {
      uid: user.uid,
      email: user.email ?? member?.email ?? null,
      fullName: member?.fullName ?? user.name ?? null,
      avatarUrl: (member as { avatarUrl?: string | null })?.avatarUrl ?? null,
      phone: (member as { phone?: string | null })?.phone ?? null,
      role,
      countries: member?.countries ?? [],
      // Service de l'appelant : le guichet l'utilise pour pré-remplir l'agence
      // de départ d'un colis. La valeur reste vérifiée côté serveur.
      agencyId: member?.agencyId ?? null,
      permissions: extras,
      effectivePermissions: effectivePermissions(role, extras),
      isActive: member?.isActive ?? true,
      memberId: member?.id ?? null,
      availablePermissions: ALL_PERMISSIONS,
    };
  }

  /** Modifie le nom, le téléphone ou la photo du compte connecté. */
  @Patch('me')
  @UseGuards(FirebaseAuthGuard)
  async updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    const user = request.user!;
    const member = await this.auth.findMember(user.uid);

    if (!member?.id) {
      throw new NotFoundException(
        'Aucune fiche équipe n’est liée à ce compte : contactez un administrateur.',
      );
    }

    if (dto.avatarUrl && !isAvatarValue(dto.avatarUrl)) {
      throw new BadRequestException(
        'La photo doit être une URL https:// ou une image PNG/JPEG/WebP.',
      );
    }

    // `stripUndefined` : ne jamais écraser un champ que le client n'a pas envoyé.
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.fullName !== undefined) patch.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) patch.phone = dto.phone.trim() || null;
    if (dto.avatarUrl !== undefined) patch.avatarUrl = dto.avatarUrl || null;

    if (this.firestore.ready) {
      await this.firestore.client
        .collection(COLLECTIONS.users)
        .doc(member.id)
        .set(patch, { merge: true });
    }

    return this.me(request);
  }

  /** Change le mot de passe du compte connecté (ancien mot de passe exigé). */
  @Patch('me/password')
  @UseGuards(FirebaseAuthGuard)
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    const user = request.user!;
    const email = user.email;

    if (!email) {
      throw new BadRequestException(
        'Ce compte n’a pas d’adresse e-mail : le mot de passe ne peut pas être modifié ici.',
      );
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit être différent de l’actuel.',
      );
    }

    await this.accounts.changePassword({
      email,
      currentPassword: dto.currentPassword,
      newPassword: dto.newPassword,
    });

    return { ok: true, message: 'Mot de passe mis à jour.' };
  }

  /**
   * État des intégrations, résumé en booléens **sans secret**.
   *
   * Alimente l'onglet « Réglages » : l'administrateur voit immédiatement si les
   * e-mails partent vraiment (SMTP/Resend), si les SMS sont activés et si la
   * base est branchée — sans lire de variable d'environnement.
   */
  @Get('settings')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async settings(@Req() request: AuthenticatedRequest) {
    const member = request.user!;
    // État SMS : case cochée et transport saisi dans Réglages (Firestore),
    // variables d'environnement en repli.
    const smsState = await this.integrations.readStatus();

    return {
      database: this.firestore.ready ? 'firestore' : 'demo',
      email: {
        configured: Boolean(
          (process.env.SMTP_HOST &&
            process.env.SMTP_USER &&
            process.env.SMTP_PASS) ||
            process.env.RESEND_API_KEY,
        ),
        provider: process.env.RESEND_API_KEY
          ? 'resend'
          : process.env.SMTP_HOST
            ? 'smtp'
            : null,
        from:
          process.env.MAIL_FROM ??
          process.env.RESEND_FROM ??
          process.env.SMTP_USER ??
          'NATAPHIL GLOBAL LOGISTICS <onboarding@resend.dev>',
        /** Vrai quand l'expéditeur est le bac à sable Resend (tests). */
        sandbox: (
          (process.env.MAIL_FROM ??
            process.env.RESEND_FROM ??
            process.env.SMTP_USER ??
            '') || 'onboarding@resend.dev'
        ).includes('@resend.dev'),
        defaultEnabled: process.env.NOTIFY_EMAIL !== '0',
      },
      sms: {
        enabled: smsState.sms.enabled,
        provider: smsState.sms.provider,
      },
      site: process.env.PUBLIC_SITE_URL ?? null,
      account: {
        email: member.email ?? null,
        provider: 'firebase',
      },
    };
  }
}
