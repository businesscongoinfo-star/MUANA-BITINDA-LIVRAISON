import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  NotFoundException,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { ClientAccountsService } from '../client-accounts/client-accounts.service.js';
import {
  RegisterWithPasswordDto,
  ResendVerificationDto,
  VerifyEmailDto,
} from '../client-accounts/client-account.dto.js';
import { anonymousPreview, withoutPhoneEndings } from '../shipments/public-tracking.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { buildReceiptPdf } from '../notifications/receipt-pdf.js';
import { CustomersService } from '../customers/customers.service.js';
import { AgenciesService } from '../agencies/agencies.service.js';
import { FeatureGate } from '../common/features.js';

/**
 * Espace public (sans session).
 *
 * Le site vitrine a besoin d'un strict minimum : suivre un colis, consulter le
 * réseau d'agences, quelques chiffres, et retrouver ses colis avec le numéro de
 * téléphone laissé au dépôt. Tout le reste (création, gestion, équipe) exige
 * désormais une session Firebase.
 *
 * Ces routes ne renvoient que des informations déjà publiques : jamais de
 * tarif, jamais de donnée interne, jamais de liste complète de clients.
 */
@Controller('public')
export class PublicController {
  constructor(
    private readonly shipments: ShipmentsService,
    private readonly customers: CustomersService,
    private readonly agencies: AgenciesService,
    private readonly accounts: ClientAccountsService,
  ) {}

  /**
   * Inscription d'un client.
   *
   * Crée le compte Firebase **et** la fiche client en une seule opération. Un
   * e-mail déjà utilisé, ou un téléphone déjà rattaché à un compte, répond
   * 409 : deux comptes pour la même personne couperaient son historique en
   * deux.
   */
  @Post('register')
  @UseGuards(FeatureGate('clientSignup'))
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterWithPasswordDto) {
    const account = await this.accounts.register(dto, dto.password);
    return { account };
  }

  /** Confirmation de l'adresse e-mail avec le code reçu (15 minutes). */
  @Post('verify-email')
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.accounts.verifyEmail(dto.email, dto.code);
  }

  /** Renvoi d'un code de vérification. */
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.accounts.resendVerification(dto.email);
  }

  /** Chiffres affichés sur la page d'accueil. */
  @Get('stats')
  async stats() {
    const stats = await this.shipments.stats();
    return {
      total: stats.total,
      active: stats.active,
      delivered: stats.delivered,
      customers: stats.customers,
      agencies: stats.agencies,
    };
  }

  /** Réseau d'agences (nom, ville, adresse, téléphone). */
  @Get('agencies')
  async listAgencies(@Query() query: { pageSize?: string }) {
    const pageSize = Math.min(Number(query.pageSize ?? 20) || 20, 50);
    const result = await this.agencies.findAll({ pageSize });
    return {
      data: result.data.map((agency) => ({
        id: agency.id,
        code: agency.code,
        name: agency.name,
        city: agency.city,
        country: agency.country,
        address: agency.address,
        phone: agency.phone,
        isActive: agency.isActive,
      })),
      meta: result.meta,
    };
  }

  /**
   * Dernière expédition à suivre, pour l'aperçu de la page d'accueil.
   *
   * Renvoie `{ shipment: null }` quand la base ne contient encore aucune
   * expédition : le site vitrine affiche alors son bloc de démonstration au
   * lieu d'un numéro qui n'existe pas. L'aperçu est anonyme : c'est le colis
   * d'un client, montré à tous les visiteurs.
   */
  @Get('latest')
  async latest() {
    const active = await this.shipments.findAll({
      status: 'IN_TRANSIT',
      pageSize: 1,
    });
    const first = active.data[0];

    if (!first) {
      const recent = await this.shipments.findAll({ pageSize: 1 });
      const fallback = recent.data[0];
      if (!fallback) return { shipment: null };
      return { shipment: anonymousPreview(await this.shipments.track(fallback.trackingNumber)) };
    }

    return { shipment: anonymousPreview(await this.shipments.track(first.trackingNumber)) };
  }

  /**
   * Suivi public d'un colis, **sans annuaire**.
   *
   * L'ancienne route `GET /public/client?phone=` renvoyait le nom, la ville et
   * l'historique complet de tous les colis d'un client à partir de son seul
   * numéro de téléphone : 9 chiffres énumérables, donc un annuaire de clients
   * ouvert. Elle est remplacée par une vérification à deux facteurs que le
   * client possède déjà : le **numéro de suivi** (sur son reçu) et les
   * **4 derniers chiffres** du téléphone laissé au dépôt.
   *
   * Réponse volontairement pauvre : statut, trajet, dates, événements. Aucun
   * nom de client, aucune adresse, aucun montant.
   */
  @Get('client')
  async client(
    @Query('tracking') tracking?: string,
    @Query('phone') phone?: string,
  ) {
    const digits = (phone ?? '').replace(/\D/g, '').slice(-4);
    const reference = (tracking ?? '').trim();

    if (reference.length < 6) {
      throw new BadRequestException(
        'Indiquez le numéro de suivi figurant sur votre reçu.',
      );
    }
    if (digits.length < 4) {
      throw new BadRequestException(
        'Indiquez les 4 derniers chiffres du téléphone laissé au dépôt.',
      );
    }

    const shipment = await this.shipments.track(reference).catch(() => null);
    if (!shipment) {
      throw new NotFoundException('Aucune expédition avec ce numéro de suivi.');
    }

    // Le téléphone de l'expéditeur ou du destinataire doit correspondre : le
    // numéro de suivi seul circule sur les étiquettes.
    const matches =
      shipment.recipient?.phoneEnding === digits ||
      shipment.sender?.phoneEnding === digits ||
      shipment.contactEnding === digits;

    if (!matches) {
      throw new NotFoundException(
        'Numéro de suivi et téléphone ne correspondent pas.',
      );
    }

    return { shipment: withoutPhoneEndings(shipment) };
  }

  /**
   * Reçu d'une expédition, protégé par le téléphone du client.
   *
   * Le reçu contient des informations commerciales (prix) : il n'est servi que
   * si le numéro fourni correspond à l'expéditeur ou au destinataire.
   */
  @Get('receipt/:id')
  async receipt(@Param('id') id: string, @Query('phone') phone?: string) {
    const digits = (phone ?? '').replace(/\D/g, '').slice(-9);
    if (digits.length < 9) {
      throw new BadRequestException('Numéro de téléphone requis.');
    }

    const shipment = await this.shipments.findOne(id);
    const owned =
      shipment.sender?.phone?.replace(/\D/g, '').endsWith(digits) ||
      shipment.recipient?.phone?.replace(/\D/g, '').endsWith(digits);

    if (!owned) {
      throw new NotFoundException('Reçu introuvable pour ce numéro.');
    }

    return shipment;
  }

  /**
   * Même reçu, en PDF : c'est ce que le navigateur imprime ou télécharge.
   *
   *   GET /api/public/receipt/:id/pdf?phone=+242060000001
   *
   * Protection identique à la version JSON : le numéro du client (expéditeur
   * ou destinataire) doit correspondre, sur les 9 derniers chiffres.
   */
  @Get('receipt/:id/pdf')
  async receiptPdf(
    @Param('id') id: string,
    @Query('phone') phone: string | undefined,
    @Res() response: Response,
  ) {
    const digits = (phone ?? '').replace(/\D/g, '').slice(-9);
    if (digits.length < 9) {
      throw new BadRequestException('Numéro de téléphone requis.');
    }

    const shipment = await this.shipments.findOne(id);
    const owned =
      shipment.sender?.phone?.replace(/\D/g, '').endsWith(digits) ||
      shipment.recipient?.phone?.replace(/\D/g, '').endsWith(digits);

    if (!owned) {
      throw new NotFoundException('Reçu introuvable pour ce numéro.');
    }

    const pdf = buildReceiptPdf({
      trackingNumber: shipment.trackingNumber,
      createdAt: new Date(shipment.createdAt),
      // Statut brut : `buildReceiptPdf` applique son propre libellé.
      status: shipment.status,
      description: shipment.description,
      quantity: shipment.quantity,
      weightKg: shipment.weightKg,
      price: shipment.price,
      currency: shipment.currency,
      paymentStatus: shipment.paymentStatus,
      senderName: shipment.sender?.fullName ?? '—',
      senderPhone: shipment.sender?.phone ?? '—',
      recipientName: shipment.recipient?.fullName ?? '—',
      recipientPhone: shipment.recipient?.phone ?? '—',
      originCity: shipment.originCity,
      destinationCity: shipment.destinationCity,
      expectedAt: shipment.expectedAt ? new Date(shipment.expectedAt) : null,
    });

    response.set({
      'content-type': 'application/pdf',
      // `inline` : l'impression part directement depuis le navigateur.
      'content-disposition': `inline; filename="${shipment.trackingNumber}-recu.pdf"`,
      'content-length': String(pdf.length),
      'cache-control': 'private, no-store',
    });
    response.end(pdf);
  }
}
