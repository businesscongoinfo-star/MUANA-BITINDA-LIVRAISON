import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { buildReceiptPdf } from '../notifications/receipt-pdf.js';
import { CustomersService } from '../customers/customers.service.js';
import { AgenciesService } from '../agencies/agencies.service.js';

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
  ) {}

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
   * lieu d'un numéro qui n'existe pas.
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
      return { shipment: await this.shipments.track(fallback.trackingNumber) };
    }

    return { shipment: await this.shipments.track(first.trackingNumber) };
  }

  /**
   * Espace client : retrouve le client par téléphone et ses expéditions.
   *
   * Le numéro de téléphone fait office de preuve de possession ; on ne renvoie
   * que les données utiles au client (pas de notes internes, pas de coût).
   */
  @Get('client')
  async client(@Query('phone') phone?: string) {
    const digits = (phone ?? '').replace(/\D/g, '').slice(-9);
    if (digits.length < 9) {
      throw new BadRequestException('Numéro de téléphone invalide.');
    }

    // Firestore n'a pas de recherche « fin de chaîne » : la comparaison se fait
    // en mémoire côté service, sur **tous** les clients (et non sur la
    // première page, sinon les clients les plus récents devenaient
    // introuvables dès que le carnet dépassait 100 fiches).
    const matches = await this.customers.findAll({ phone, pageSize: 5 });

    const customer = matches.data.find((item) => item.isActive);

    if (!customer) return { customer: null, shipments: [] };

    const result = await this.shipments.findAll({
      customerId: customer.id,
      pageSize: 50,
    });

    return {
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        phone: customer.phone,
        city: customer.city,
        type: customer.type,
      },
      shipments: result.data,
    };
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
