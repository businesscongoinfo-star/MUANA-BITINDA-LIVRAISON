import { Logger } from '@nestjs/common';
import type { PushService } from '../notifications/push.service.js';
import { newOrderAlert, orderAlert, orderCancelledAlert, type PushAlert } from '../notifications/push-texts.js';
import type { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import type { MailerService, MailMessage } from '../notifications/mailer.service.js';
import {
  lowStockEmail,
  newOrderVendorEmail,
  orderCancelledVendorEmail,
  orderTeamEmail,
} from '../notifications/notification-templates.js';
import {
  isOrderStep,
  orderReceivedEmail,
  orderStatusEmail,
  paymentFailedEmail,
  paymentRequestEmail,
  type OrderForMail,
} from '../notifications/order-mails.js';
import { buildInvoicePdf, invoiceNumber } from './shop-invoice-pdf.js';
import type { ShopVendorService, VendorRecord } from './shop-vendor.service.js';
import { deliveryOf, payableStatus, type OrderRecord, type ProductRecord } from './shop.service.js';
import { brandName } from '../common/brand.js';

/** En dessous, la boutique est prévenue de réassortir. */
const LOW_STOCK = 3;

/**
 * Qui est prévenu, et quand, au fil d'une commande : le client, chaque
 * boutique concernée, l'équipe.
 *
 * Toujours en tâche de fond : un e-mail en panne ne fait jamais échouer une
 * commande déjà enregistrée. Le journal des e-mails garde et relance le message.
 */
export class OrderNotifier {
  private readonly logger = new Logger('OrderNotifier');

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer?: MailerService,
    private readonly vendors?: ShopVendorService,
    private readonly push?: PushService,
  ) {}

  /** Commande acquise : payée en ligne, ou à régler au retrait. */
  async created(order: OrderRecord, products: ProductRecord[]): Promise<void> {
    void this.alertCustomer(order, 'NEW');
    void this.alertVendors(order, newOrderAlert(order.reference, '/fournisseur/commandes'));
    void this.push?.toTeam(
      'settings.manage',
      newOrderAlert(order.reference, '/admin/boutique'),
    );
    await this.guard(order, async () => {
      const vendors = await this.vendorsOf(order);
      const paid = payableStatus(order) === 'PAID';
      const only = vendors.length === 1 ? vendors[0] : null;
      const work: Promise<unknown>[] = [
        this.team(
          orderTeamEmail({
            reference: order.reference,
            event: 'new',
            customerName: order.fullName,
            phone: order.phone,
            totalCents: order.totalCents,
            currency: order.currency,
          }),
        ),
      ];

      if (order.email) {
        const context = await this.contextOf(order, only);
        work.push(
          this.send(order.email, {
            ...orderReceivedEmail({
              ...context,
              vendorName: only?.name ?? null,
              lines: order.lines,
              deliveryCents: deliveryOf(order),
              totalCents: order.totalCents,
              paid,
              note: order.note,
            }),
            attachments: [
              {
                filename: `${invoiceNumber(order.reference)}.pdf`,
                content: invoiceOf(order, only),
                contentType: 'application/pdf',
              },
            ],
          }),
        );
      }

      for (const vendor of vendors) {
        const to = vendor.email ?? vendor.ownerEmail;
        if (!to) continue;
        work.push(
          this.send(to, {
            ...newOrderVendorEmail({
              reference: order.reference,
              vendorName: vendor.name,
              customerName: order.fullName,
              lines: order.lines.filter((line) => line.vendorId === vendor.id),
              currency: order.currency,
              paid,
              note: order.note,
            }),
          }),
        );
        const low = lowStockOf(order, products, vendor.id);
        if (low.length > 0) {
          work.push(this.send(to, { ...lowStockEmail({ products: low }), category: 'shop' }));
        }
      }
      await Promise.all(work);
    });
  }

  /** Demande Mobile Money envoyée : le client valide sur son téléphone. */
  async paymentRequested(
    order: OrderRecord,
    collection: { message: string | null; ussdCode: string | null } | null,
  ): Promise<void> {
    await this.guard(order, async () => {
      // La page de paiement s'ouvre toute seule : rien à valider sur le téléphone.
      if (!order.email || !collection || order.payment?.channel === 'CHECKOUT') return;
      await this.send(
        order.email,
        paymentRequestEmail({ ...(await this.contextOf(order, null)), ...collection }),
      );
    });
  }

  async paymentFailed(order: OrderRecord, expired: boolean): Promise<void> {
    void this.alertCustomer(order, 'PAYMENT_FAILED');
    await this.guard(order, async () => {
      if (!order.email) return;
      await this.send(
        order.email,
        paymentFailedEmail({ ...(await this.contextOf(order, null)), expired }),
      );
    });
  }

  /** L'équipe a fait avancer la commande. */
  async statusChanged(order: OrderRecord): Promise<void> {
    const step = order.status;
    const pay = payableStatus(order);
    // Jamais payée : ni le client ni la boutique ne l'attendent.
    if (!isOrderStep(step) || (pay !== 'PAID' && pay !== 'COD')) return;
    void this.alertCustomer(order, step);
    if (step === 'CANCELLED') void this.alertVendors(order, orderCancelledAlert(order.reference));
    await this.guard(order, async () => {
      const vendors = await this.vendorsOf(order);
      const work: Promise<unknown>[] = [];
      if (order.email) {
        const context = await this.contextOf(order, vendors.length === 1 ? vendors[0] : null);
        work.push(
          this.send(
            order.email,
            orderStatusEmail({
              ...context,
              step,
              totalCents: order.totalCents,
              paid: pay === 'PAID',
            }),
          ),
        );
      }
      if (step === 'CANCELLED') {
        for (const vendor of vendors) {
          const to = vendor.email ?? vendor.ownerEmail;
          if (to) work.push(this.send(to, orderCancelledVendorEmail({ reference: order.reference })));
        }
      }
      await Promise.all(work);
    });
  }

  /** Toutes les boutiques ont fini : à l'équipe de remettre la commande. */
  async ready(order: OrderRecord): Promise<void> {
    await this.guard(order, () =>
      this.team(
        orderTeamEmail({
          reference: order.reference,
          event: 'ready',
          customerName: order.fullName,
          phone: order.phone,
          totalCents: order.totalCents,
          currency: order.currency,
        }),
      ),
    );
  }

  /** Le compte qui a rattaché la commande, sinon celui de la même adresse. */
  private async alertCustomer(order: OrderRecord, step: string): Promise<void> {
    const alert = orderAlert(order.reference, step);
    if (!alert) return;
    if (order.claimedUid) await this.push?.toUsers([order.claimedUid], alert);
    else await this.push?.toCustomerEmail(order.email, alert);
  }

  private async alertVendors(order: OrderRecord, alert: PushAlert): Promise<void> {
    if (!this.push || !this.vendors) return;
    const ids = [...new Set(order.lines.map((line) => line.vendorId))];
    const teams = await Promise.all(
      ids.map((id) => (id ? this.vendors!.teamUids(id, true).catch(() => []) : [])),
    );
    await this.push.toUsers(teams.flat(), alert);
  }

  private send(to: string, message: Omit<MailMessage, 'to'>) {
    return this.mailer!.send({ category: 'order', ...message, to });
  }

  private team(message: Omit<MailMessage, 'to'>): Promise<unknown> {
    return this.mailer!.sendToTeam(message);
  }

  private async vendorsOf(order: OrderRecord): Promise<VendorRecord[]> {
    const ids = new Set(order.lines.map((line) => line.vendorId).filter(Boolean));
    if (!this.vendors || ids.size === 0) return [];
    return (await this.vendors.list()).filter((vendor) => ids.has(vendor.id));
  }

  /** Ce que tous les messages au client partagent, bureau de retrait compris. */
  private async contextOf(order: OrderRecord, vendor: VendorRecord | null): Promise<OrderForMail> {
    const delivery = Boolean(order.address) && !order.pickupAgencyId;
    let office: string | null = delivery ? null : vendor?.pickupInfo || null;
    if (order.pickupAgencyId && this.firestore.ready) {
      const agency = await this.firestore.client
        .collection(COLLECTIONS.agencies)
        .doc(order.pickupAgencyId)
        .get()
        .catch(() => null);
      const { name, address, city } = (agency?.data() ?? {}) as Record<string, string | undefined>;
      office = [name, address, city].filter(Boolean).join(', ') || office;
    }
    return {
      reference: order.reference,
      fullName: order.fullName,
      locale: order.locale,
      currency: order.currency,
      delivery,
      office,
    };
  }

  private async guard(order: OrderRecord, work: () => Promise<unknown>): Promise<void> {
    if (!this.mailer) return;
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `E-mails de la commande ${order.reference} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

/** Articles que cette commande vient de faire passer sous le seuil. */
function lowStockOf(order: OrderRecord, products: ProductRecord[], vendorId: string) {
  return products.flatMap(({ id, name, stock, vendorId: owner }) => {
    const taken = order.stockHeld?.[id] ?? 0;
    if (owner !== vendorId || taken === 0 || typeof stock !== 'number') return [];
    const crossed = stock <= 0 || (stock <= LOW_STOCK && stock + taken > LOW_STOCK);
    return crossed ? [{ name, stock }] : [];
  });
}

function invoiceOf(order: OrderRecord, vendor: VendorRecord | null): Buffer {
  const deliveryCents = deliveryOf(order);
  return buildInvoicePdf({
    number: invoiceNumber(order.reference),
    reference: order.reference,
    createdAt: order.createdAt,
    vendorName: vendor?.name ?? brandName(),
    vendorCity: vendor?.city ?? null,
    vendorPhone: vendor?.phone ?? null,
    vendorEmail: vendor?.email ?? null,
    customerName: order.fullName,
    customerPhone: order.phone,
    customerCity: order.city,
    customerAddress: order.address,
    lines: order.lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: line.lineTotalCents,
    })),
    subtotalCents: order.totalCents - deliveryCents,
    deliveryCents,
    totalCents: order.totalCents,
    currency: order.currency,
    status: order.status,
    note: order.note,
    contactEmail: vendor?.email ?? null,
  });
}
