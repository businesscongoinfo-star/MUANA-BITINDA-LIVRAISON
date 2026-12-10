import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { FirebaseAuthGuard, ManagerGuard, StaffOnlyGuard, type AuthenticatedRequest, type RequestUser } from '../firebase/auth.guard.js';
import { effectivePermissions } from '../common/permissions.js';
import { WhatsappSettingsService } from './whatsapp-settings.service.js';
import { WhatsappClient } from './whatsapp-client.service.js';
import {
  WhatsappService,
  type WhatsappActor,
  type WhatsappContext,
} from './whatsapp.service.js';
import {
  ConsentWhatsappDto,
  ListWhatsappQueryDto,
  PreviewWhatsappDto,
  RetryWhatsappDto,
  RunWhatsappDto,
  SendRawWhatsappDto,
  SendWhatsappDto,
  UpdateWhatsappSettingsDto,
  WhatsappStatsQueryDto,
} from './whatsapp.dto.js';
import { WHATSAPP_EVENTS, WHATSAPP_TEMPLATES } from './whatsapp.js';
import {
  ShipmentsService,
  type ShipmentActor,
} from '../shipments/shipments.service.js';

/**
 * Chaque requête porte l'acteur vérifié, jamais un identifiant de formulaire :
 * c'est lui qui rattache le message à un bureau et à un employé (traçabilité
 * du point 7). Un agent ne peut donc pas « devenir » un autre employé en
 * modifiant un champ caché.
 */
const actorOf = (request: AuthenticatedRequest): WhatsappActor => {
  const user: RequestUser | undefined = request.user;
  return {
    memberId: user?.memberId ?? null,
    fullName: user?.fullName ?? user?.name ?? null,
    agencyId: user?.agencyId ?? null,
    role: user?.role ?? null,
  };
};

/** Acteur au format attendu par `ShipmentsService` (périmètre des colis). */
const shipmentActorOf = (request: AuthenticatedRequest): ShipmentActor => {
  const user = request.user;
  return {
    role: user?.role ?? null,
    memberId: user?.memberId ?? null,
    agencyId: user?.agencyId ?? null,
    countries: user?.countries ?? [],
    adminCountry: user?.adminCountry ?? null,
    fullName: user?.fullName ?? user?.name ?? null,
  };
};

/**
 * Périmètre des agences visibles dans le centre de notifications.
 *
 * Super administrateur et administrateur : tout le réseau. Les autres rôles ne
 * voient que les messages de leur bureau (et les envois système, sans agence).
 * C'est ce qui empêche un guichet de Pointe-Noire de lire les conversations
 * WhatsApp des clients de Kinshasa.
 */
function agencyScope(user: RequestUser | undefined): string[] | null {
  if (!user) return [];
  const permissions = effectivePermissions(
    user.role as never,
    user.permissions,
  );
  if (permissions.includes('settings.manage')) return null;
  if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') return null;
  return user.agencyId ? [user.agencyId] : [];
}

@Controller('whatsapp')
export class WhatsappController {
  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly settings: WhatsappSettingsService,
    private readonly client: WhatsappClient,
    private readonly shipments: ShipmentsService,
  ) {}

  // -------------------------------------------------------------------------
  // Réglages (point 8)
  // -------------------------------------------------------------------------

  /** État du canal, événements disponibles, transport configuré ou non. */
  @Get('settings')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async readSettings(@Req() request: AuthenticatedRequest) {
    const settings = await this.settings.read();
    const described = this.settings.describe(settings);
    const permissions = effectivePermissions(
      request.user?.role as never,
      request.user?.permissions,
    );

    return {
      ...described,
      eventsCatalogue: WHATSAPP_EVENTS,
      canManage: permissions.includes('settings.manage'),
      /**
       * Secrets : **booléens uniquement**. Le jeton d'accès n'est jamais
       * renvoyé, même à un administrateur — il vit dans l'ensemble des
       * variables d'environnement du serveur.
       */
      secrets: {
        tokenConfigured: Boolean(process.env.WHATSAPP_TOKEN),
        appSecretConfigured: Boolean(process.env.WHATSAPP_APP_SECRET),
        verifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
      },
    };
  }

  /** Modifie les réglages. Réservé au Super Administrateur / administrateur. */
  @Put('settings')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  async writeSettings(
    @Body() dto: UpdateWhatsappSettingsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const unknown = (dto.allowedEvents ?? []).filter(
      (event) => !WHATSAPP_TEMPLATES[event],
    );
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Événement(s) WhatsApp inconnu(s) : ${unknown.join(', ')}`,
      );
    }

    const settings = await this.settings.update(dto, {
      memberId: request.user?.memberId ?? null,
      fullName: request.user?.fullName ?? request.user?.name ?? null,
    });

    return this.settings.describe(settings);
  }

  /** Modèles réellement approuvés sur le compte (diagnostic). */
  @Get('templates')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  async templates() {
    const settings = await this.settings.read();
    return this.client.listTemplates(settings.businessAccountId ?? null);
  }

  /** Catalogue des événements et de leurs textes (aperçu côté écran). */
  @Get('events')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  events() {
    return WHATSAPP_EVENTS.map((event) => ({
      ...event,
      tone: WHATSAPP_TEMPLATES[event.value].tone,
    }));
  }

  // -------------------------------------------------------------------------
  // Envoi manuel (point 2)
  // -------------------------------------------------------------------------

  /**
   * Aperçu : récupère numéro, nom, suivi, statut, trajet et prépare le texte.
   * **Aucun envoi** : c'est la relecture demandée avant confirmation.
   */
  @Post('preview')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.read'))
  async preview(
    @Body() dto: PreviewWhatsappDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.contextOf(dto.shipmentId, request, dto);
    return this.whatsapp.preview(context);
  }

  /** Confirmation : l'agent a relu le texte, le message part. */
  @Post('send')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  async send(
    @Body() dto: SendWhatsappDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.contextOf(dto.shipmentId, request, dto);
    return this.whatsapp.sendManual(context);
  }

  /** Envoi direct avec texte libre (écran qui n'a pas besoin d'aperçu). */
  @Post('messages')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  async sendRaw(
    @Body() dto: SendRawWhatsappDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.contextOf(dto.shipmentId, request, dto);
    return this.whatsapp.sendManual({ ...context, body: dto.body });
  }

  /** Relance d'un message en échec. */
  @Post('messages/:id/retry')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.status'))
  retry(@Param('id') id: string) {
    return this.whatsapp.retry(id);
  }

  /** Traite la file (cron Vercel, ou bouton du centre de notifications). */
  @Post('run')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  run(@Body() dto: RunWhatsappDto) {
    return this.whatsapp.run({ limit: dto.limit ?? 20 });
  }

  // -------------------------------------------------------------------------
  // Centre de notifications (point 7)
  // -------------------------------------------------------------------------

  @Get('messages')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async list(
    @Query() query: ListWhatsappQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.whatsapp.list({
      ...query,
      allowedAgencyIds: agencyScope(request.user),
    });
  }

  @Get('messages/:id')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async findOne(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const message = await this.whatsapp.find(id);
    if (!message)
      throw new NotFoundException(`Message WhatsApp ${id} introuvable`);

    const scope = agencyScope(request.user);
    if (scope && message.agencyId && !scope.includes(message.agencyId)) {
      // Hors périmètre : 404, on ne confirme pas l'existence du message.
      throw new NotFoundException(`Message WhatsApp ${id} introuvable`);
    }
    return message;
  }

  /** Messages d'un dossier + état des trois canaux (point 9). */
  @Get('shipments/:shipmentId')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('shipments.read'))
  async forShipment(
    @Param('shipmentId') shipmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const actor = shipmentActorOf(request);
    // Lecture avec le périmètre de l'utilisateur : un colis d'un autre bureau
    // répond 404 avant toute lecture de messages.
    const shipment = (await this.shipments.findOne(
      shipmentId,
      actor,
    )) as unknown as {
      notifications?: { channel: string; status: string }[];
    };

    const messages = await this.whatsapp.listForShipment(shipmentId);
    const notifications = shipment.notifications ?? [];
    const lastOf = (channel: string) =>
      notifications.find((entry) => entry.channel === channel)?.status ?? null;

    return {
      messages,
      channels: await this.whatsapp.channelSummary(shipmentId, {
        email: lastOf('email'),
        sms: lastOf('sms'),
      }),
    };
  }

  // -------------------------------------------------------------------------
  // Super administration (point 8)
  // -------------------------------------------------------------------------

  @Get('stats')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  stats(@Query() query: WhatsappStatsQueryDto) {
    const since = query.days
      ? new Date(Date.now() - query.days * 86_400_000)
      : null;
    return this.whatsapp.stats({ since, agencyId: query.agencyId ?? null });
  }

  /** Préférences WhatsApp d'un client (consentement). */
  @Post('consent')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('customers.manage'))
  consent(@Body() dto: ConsentWhatsappDto) {
    return this.whatsapp.setConsentByCustomer(dto.customerId, dto.allowed);
  }

  // -------------------------------------------------------------------------
  // Interne
  // -------------------------------------------------------------------------

  /**
   * Construit le contexte du message à partir du dossier.
   *
   * Tout vient du colis : nom, numéro, suivi, statut, trajet, bureau. L'agent
   * n'a rien à ressaisir — et ne peut pas lire un colis hors de son périmètre.
   */
  private async contextOf(
    shipmentId: string,
    request: AuthenticatedRequest,
    dto: { event?: string; body?: string },
  ): Promise<WhatsappContext> {
    const actor = shipmentActorOf(request);

    let shipment: Record<string, any>;
    try {
      shipment = (await this.shipments.findOne(shipmentId, actor)) as never;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new NotFoundException(`Expédition ${shipmentId} introuvable`);
    }
    if (!shipment)
      throw new NotFoundException(`Expédition ${shipmentId} introuvable`);

    const recipient = shipment.recipient as
      | {
          id?: string;
          fullName?: string;
          phone?: string;
          notificationPrefs?: Record<string, boolean>;
        }
      | undefined;

    const memberAgency = request.user?.agencyId ?? null;
    const office =
      (shipment.offices as { id: string; name?: string }[] | undefined)?.find(
        (item) => item.id === memberAgency,
      ) ?? null;

    const destination = shipment.destinationAgency as
      | { name?: string; city?: string; phone?: string; address?: string }
      | null
      | undefined;

    return {
      shipment: {
        id: shipment.id,
        trackingNumber: shipment.trackingNumber,
        status: shipment.status,
        description: shipment.description ?? null,
        weightKg: shipment.weightKg ?? null,
        quantity: shipment.quantity ?? null,
        price: shipment.price ?? null,
        currency: shipment.currency ?? 'USD',
        paymentStatus: shipment.paymentStatus ?? 'UNPAID',
        expectedAt: shipment.expectedAt ? new Date(shipment.expectedAt) : null,
        createdAt: shipment.createdAt ? new Date(shipment.createdAt) : null,
        originCity: shipment.originCity ?? null,
        originCountry: shipment.originCountry ?? null,
        destinationCity: shipment.destinationCity ?? null,
        destinationCountry: shipment.destinationCountry ?? null,
        originAgencyName: shipment.originAgency?.name ?? null,
        destinationAgencyName: destination?.name ?? null,
        officeName: office?.name ?? destination?.name ?? null,
        officeCity: destination?.city ?? shipment.destinationCity ?? null,
        officePhone: destination?.phone ?? null,
        officeAddress: destination?.address ?? null,
        transportMode: shipment.transportMode ?? null,
        containerNumber: shipment.containerNumber ?? null,
        recipientName: recipient?.fullName ?? 'Client',
        recipientPhone: recipient?.phone ?? '',
      },
      customerId: recipient?.id ?? null,
      prefs: recipient?.notificationPrefs ?? null,
      event: dto.event,
      body: dto.body,
      agencyId: memberAgency ?? shipment.destinationAgencyId ?? null,
      agencyName: office?.name ?? destination?.name ?? null,
      actor: actorOf(request),
    };
  }
}
