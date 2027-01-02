import { Injectable, Logger } from '@nestjs/common';
import { brandShort } from '../common/brand.js';
import { publicSiteUrl } from '../common/public-site.js';
import { composeMail, mailLocale, type MailLocale } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import type { PushAlert } from '../notifications/push-texts.js';
import { PushService } from '../notifications/push.service.js';
import { SmsService } from '../notifications/sms.service.js';
import { MotoManagersService, scopeOf } from './moto-managers.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import type { Merchant, Product, Ride, Rider, Settlement } from './moto.types.js';

type Step = 'NEW' | 'ACCEPTED' | 'PICKED_UP' | 'DELIVERED' | 'FAILED' | 'CANCELLED';
type Text = { title: string; body: string };

/** Ce que le client lit à chaque étape. */
const STEPS: Record<Step, Record<MailLocale, Text>> = {
  NEW: {
    fr: { title: 'Course bien reçue', body: 'Votre demande de course est enregistrée. Nous la confirmons dans un instant.' },
    en: { title: 'Ride request received', body: 'Your ride request is registered. We will confirm it shortly.' },
    pt: { title: 'Pedido recebido', body: 'O seu pedido está registado. Vamos confirmá-lo em breve.' },
  },
  ACCEPTED: {
    fr: { title: 'Course acceptée', body: 'Votre course est acceptée. Un motard va passer prendre le colis.' },
    en: { title: 'Ride accepted', body: 'Your ride is accepted. A rider will come to collect the parcel.' },
    pt: { title: 'Pedido aceite', body: 'O seu pedido foi aceite. Um motociclista vai recolher a encomenda.' },
  },
  PICKED_UP: {
    fr: { title: 'Colis en route', body: 'Le motard a le colis et roule vers l’adresse de livraison. Suivez-le sur la carte.' },
    en: { title: 'Parcel on its way', body: 'The rider has the parcel and is heading to the delivery address. Follow them on the map.' },
    pt: { title: 'Encomenda a caminho', body: 'O motociclista tem a encomenda e segue para a morada de entrega. Acompanhe no mapa.' },
  },
  DELIVERED: {
    fr: { title: 'Livraison effectuée', body: 'Le colis a été remis. Merci de votre confiance.' },
    en: { title: 'Delivery completed', body: 'The parcel has been handed over. Thank you for your trust.' },
    pt: { title: 'Entrega efetuada', body: 'A encomenda foi entregue. Obrigado pela sua confiança.' },
  },
  FAILED: {
    fr: { title: 'Livraison non effectuée', body: 'Le colis n’a pas pu être remis. Nous vous appelons pour convenir de la suite.' },
    en: { title: 'Delivery not completed', body: 'The parcel could not be handed over. We will call you to arrange the next step.' },
    pt: { title: 'Entrega não efetuada', body: 'Não foi possível entregar a encomenda. Vamos ligar-lhe para combinar o próximo passo.' },
  },
  CANCELLED: {
    fr: { title: 'Course annulée', body: 'Votre course est annulée. Rien ne vous sera demandé.' },
    en: { title: 'Ride cancelled', body: 'Your ride is cancelled. You have nothing to pay.' },
    pt: { title: 'Pedido cancelado', body: 'O seu pedido foi cancelado. Não tem nada a pagar.' },
  },
};

const LABELS: Record<MailLocale, { ref: string; from: string; to: string; price: string; rider: string; code: string; codeHint: string; follow: string }> = {
  fr: { ref: 'Course', from: 'Récupération', to: 'Livraison', price: 'Prix de la course', rider: 'Motard', code: 'Code de remise', codeHint: 'À donner au motard quand il vous remet le colis.', follow: 'Suivre la course' },
  en: { ref: 'Ride', from: 'Pick-up', to: 'Delivery', price: 'Ride price', rider: 'Rider', code: 'Handover code', codeHint: 'Give it to the rider when you receive the parcel.', follow: 'Follow the ride' },
  pt: { ref: 'Pedido', from: 'Recolha', to: 'Entrega', price: 'Preço', rider: 'Motociclista', code: 'Código de entrega', codeHint: 'Dê-o ao motociclista ao receber a encomenda.', follow: 'Seguir o pedido' },
};

export const trackingPath = (ride: Pick<Ride, 'reference' | 'key'>): string =>
  `/course-moto/suivi?ref=${encodeURIComponent(ride.reference)}&cle=${encodeURIComponent(ride.key)}`;

/** Étiquette sous laquelle un téléphone suit une course. */
export const followTag = (reference: string) => reference.toUpperCase();

const everywhere = (text: Text): PushAlert['text'] => ({ fr: text, en: text, pt: text });

/**
 * Qui est prévenu, et comment, à chaque étape d'une course.
 *
 * Toujours en tâche de fond : un SMS refusé ne bloque jamais un motard devant
 * la porte du client. Les canaux suivent les passerelles réglées par la
 * direction ; sans passerelle, le message est journalisé.
 */
@Injectable()
export class MotoNotifier {
  private readonly logger = new Logger('MotoNotifier');

  constructor(
    private readonly mailer: MailerService,
    private readonly sms: SmsService,
    private readonly push: PushService,
    private readonly settings: MotoSettingsService,
    private readonly managers: MotoManagersService,
  ) {}

  /** Nouvelle demande : le responsable de la ville et l'équipe doivent l'accepter. */
  newRide(ride: Ride): void {
    this.run(async () => {
      const [{ notifyEmails, notifyPhones, zones }, managers] = await Promise.all([this.settings.read(), this.managers.covering(ride.zoneId)]);
      const emails = [...new Set([...notifyEmails, ...managers.flatMap(({ email }) => email?.toLowerCase() ?? [])])];
      const href = `${publicSiteUrl()}/admin/moto/courses/${ride.id}`;
      const mail = {
        ...composeMail({
          subject: ride.merchantName
            ? `Livraison demandée par ${ride.merchantName} : ${ride.reference}`
            : `Nouvelle course ${ride.reference} : ${ride.zoneName}`,
          title: ride.addressMissing ? 'Une livraison attend sa destination' : 'Une course attend votre accord',
          paragraphs: [
            ride.merchantName
              ? `${ride.merchantName} vous confie une livraison pour ${ride.dropoff.contactName}.${ride.addressMissing ? ' Appelez ce client, puis mettez la destination : le prix se calcule aussitôt.' : ''}`
              : `${ride.customer.name} demande une course à moto.`,
          ],
          rows: [
            { label: 'Téléphone', value: ride.customer.phone },
            { label: 'Récupération', value: ride.pickup.address },
            { label: 'Livraison', value: ride.dropoff.address },
            { label: 'Colis', value: ride.description },
            { label: 'Distance', value: ride.distanceKm === null ? 'à préciser' : `${ride.distanceKm} km` },
            { label: 'Prix', value: this.price(ride), strong: true },
          ],
          button: { label: 'Ouvrir la course', href },
        }),
        category: 'team' as const,
        replyTo: ride.customer.email ?? undefined,
      };
      await Promise.all([
        ...(emails.length > 0
          ? emails.map((to) => this.mailer.send({ ...mail, to }))
          : [this.mailer.sendToTeam(mail)]),
        ...notifyPhones.map((to) =>
          this.sms.send(to, `Nouvelle course ${ride.reference} (${ride.zoneName}), ${this.price(ride)}. Client ${ride.customer.phone}. ${href}`),
        ),
        this.push.toTeam('moto.manage', {
          text: everywhere(
            ride.merchantName
              ? { title: `Livraison demandée par ${ride.merchantName}`, body: `${ride.reference}${ride.addressMissing ? ', destination à mettre' : ''}` }
              : { title: 'Nouvelle course moto', body: `${ride.reference} attend votre accord.` },
          ),
          url: `/admin/moto/courses/${ride.id}`,
          tag: `moto-${ride.reference}`,
        }, (member) => scopeOf(member, zones)?.has(ride.zoneId) ?? true),
      ]);
    });
  }

  /** Étape franchie : le client, et son destinataire quand le colis part. */
  step(ride: Ride, step: Step): void {
    this.run(async () => {
      const { smsCustomers, requireCode } = await this.settings.read();
      const locale = mailLocale(ride.locale);
      const text = STEPS[step][locale];
      const words = LABELS[locale];
      const href = `${publicSiteUrl()}${trackingPath(ride)}`;
      const showCode = requireCode && (step === 'ACCEPTED' || step === 'PICKED_UP');
      const jobs: Promise<unknown>[] = [];

      if (ride.customer.email) {
        jobs.push(
          this.mailer.send({
            to: ride.customer.email,
            ...composeMail({
              subject: `${text.title} : ${ride.reference}`,
              title: text.title,
              to: ride.customer.name,
              paragraphs: [text.body, ...(ride.reason && (step === 'FAILED' || step === 'CANCELLED') ? [ride.reason] : [])],
              code: showCode ? { label: words.code, value: ride.code, hint: words.codeHint } : undefined,
              rows: [
                { label: words.ref, value: ride.reference },
                { label: words.from, value: ride.pickup.address },
                { label: words.to, value: ride.dropoff.address },
                ...(ride.riderName && step !== 'CANCELLED' ? [{ label: words.rider, value: [ride.riderName, ride.riderPhone].filter(Boolean).join(', ') }] : []),
                ...(step !== 'CANCELLED' ? [{ label: words.price, value: this.price(ride), strong: true }] : []),
              ],
              button: { label: words.follow, href },
              tone: step === 'FAILED' ? 'warning' : 'normal',
              locale,
            }),
            category: 'shipment',
          }),
        );
      }
      if (smsCustomers) {
        const body = `${brandShort()} ${ride.reference} : ${text.title}.${showCode ? ` ${words.code} ${ride.code}.` : ''} ${href}`;
        const phones = new Set([ride.customer.phone]);
        if (step === 'PICKED_UP' || step === 'DELIVERED') phones.add(ride.dropoff.contactPhone);
        // Le client d'un e-commerçant n'a rien demandé chez nous : il n'est
        // prévenu que de ce qui le fait ouvrir sa porte.
        if (!ride.merchantId || step === 'PICKED_UP' || step === 'DELIVERED') {
          for (const phone of phones) jobs.push(this.sms.send(phone, body));
        }
      }
      const alert: PushAlert = {
        text: { fr: STEPS[step].fr, en: STEPS[step].en, pt: STEPS[step].pt },
        url: trackingPath(ride),
        tag: `moto-${ride.reference}`,
      };
      if (ride.uid) jobs.push(this.push.toUsers([ride.uid], alert));
      jobs.push(this.push.toFollowers(followTag(ride.reference), alert));
      await Promise.all(jobs);
    });
  }

  /** Course confiée à un motard. */
  assigned(ride: Ride, rider: Rider): void {
    this.run(async () => {
      await Promise.all([
        this.push.toUsers([rider.uid], {
          text: {
            fr: { title: 'Nouvelle course', body: `${ride.reference} vous est confiée.` },
            en: { title: 'New ride', body: `${ride.reference} has been assigned to you.` },
            pt: { title: 'Novo pedido', body: `${ride.reference} foi-lhe atribuído.` },
          },
          url: `/motard/course/${ride.id}`,
          tag: `motard-${ride.reference}`,
        }),
        this.sms.send(
          rider.phone,
          `Course ${ride.reference} : ${ride.pickup.address} vers ${ride.dropoff.address}. ${publicSiteUrl()}/motard/course/${ride.id}`,
        ),
      ]);
    });
  }

  /** L'e-commerçant apprend le résultat d'une livraison. */
  merchantResult(ride: Ride, merchant: Merchant): void {
    const done = ride.status === 'DELIVERED';
    this.run(() =>
      this.push.toUsers([merchant.uid], {
        text: {
          fr: { title: done ? 'Commande livrée' : 'Livraison non effectuée', body: ride.reference },
          en: { title: done ? 'Order delivered' : 'Delivery not completed', body: ride.reference },
          pt: { title: done ? 'Encomenda entregue' : 'Entrega não efetuada', body: ride.reference },
        },
        url: '/partenaire/livraisons',
        tag: `marchand-${ride.reference}`,
      }),
    );
  }

  /** L'équipe a mis la destination : l'e-commerçant apprend le prix et sa part. */
  merchantPriced(ride: Ride, merchant: Merchant): void {
    const charged = ride.payer === 'MERCHANT';
    const net = ride.goodsAmount - (charged ? (ride.price ?? 0) : 0) - ride.closingFee;
    this.run(() =>
      this.mailer.send({
        to: merchant.email,
        ...composeMail({
          subject: `${ride.reference} : livraison à ${this.price(ride)}`,
          title: 'Le prix de votre livraison est connu',
          to: merchant.contactName,
          paragraphs: [
            charged
              ? 'Le prix de la course sera déduit de vos recettes.'
              : 'Votre client paie la course au motard : rien n’est déduit de vos recettes pour ce trajet.',
          ],
          rows: [
            { label: 'Client', value: ride.dropoff.contactName },
            { label: 'Destination', value: ride.dropoff.address },
            { label: 'Prix de la course', value: this.price(ride) },
            { label: net < 0 ? 'Vous devrez' : 'Vous recevrez', value: this.amount(Math.abs(net), ride.currency), strong: true },
          ],
          button: { label: 'Voir mes livraisons', href: `${publicSiteUrl()}/partenaire/livraisons` },
        }),
        category: 'shipment',
      }),
    );
  }

  lowStock(product: Product, merchant: Merchant): void {
    this.run(() =>
      this.mailer.send({
        to: merchant.email,
        ...composeMail({
          subject: `Stock bas : ${product.name}`,
          to: merchant.contactName,
          paragraphs: [`Il reste ${product.quantity} unité(s) de « ${product.name} » dans notre dépôt. Pensez à nous réapprovisionner.`],
          button: { label: 'Voir mon stock', href: `${publicSiteUrl()}/partenaire/stock` },
          tone: 'warning',
        }),
        category: 'shop',
      }),
    );
  }

  /** Versement enregistré : le détail reste dans l'espace. */
  paid(settlement: Settlement, merchant: Merchant): void {
    this.run(() =>
      this.mailer.send({
        to: merchant.email,
        ...composeMail({
          subject: `Versement ${settlement.number} : ${this.amount(settlement.paid, settlement.currency)}`,
          title: 'Vos recettes ont été réglées',
          to: merchant.contactName,
          paragraphs: [`Nous avons enregistré un versement pour ${settlement.rides.length} livraison(s).`],
          rows: [
            { label: 'Marchandise encaissée', value: this.amount(settlement.goods, settlement.currency) },
            { label: 'Livraisons et closing', value: this.amount(-(settlement.fees + settlement.closingFees), settlement.currency) },
            ...(settlement.adjustment ? [{ label: settlement.adjustmentLabel ?? 'Ajustement', value: this.amount(settlement.adjustment, settlement.currency) }] : []),
            { label: 'Montant versé', value: this.amount(settlement.paid, settlement.currency), strong: true },
            ...(settlement.reference ? [{ label: 'Référence', value: settlement.reference }] : []),
          ],
          button: { label: 'Voir mes recettes', href: `${publicSiteUrl()}/partenaire/recettes` },
        }),
        category: 'payout',
      }),
    );
  }

  /** Argent arrivé sur le portefeuille : la personne peut le retirer. */
  credited(settlement: Settlement, person: Rider | Merchant): void {
    const isMerchant = 'contactName' in person;
    const path = isMerchant ? '/partenaire/portefeuille' : '/motard/portefeuille';
    const amount = this.amount(Math.abs(settlement.walletCredit), settlement.currency);
    const taken = settlement.walletCredit < 0;
    this.run(() =>
      this.mailer.send({
        to: person.email,
        ...composeMail({
          subject: taken ? `${amount} déduits de votre portefeuille` : `${amount} sur votre portefeuille`,
          title: taken ? 'Frais de livraison déduits' : 'Votre portefeuille est crédité',
          to: isMerchant ? person.contactName : person.name,
          paragraphs: [
            taken
              ? 'Les courses à votre charge dépassaient l’argent encaissé pour vous : la différence est prise sur votre portefeuille.'
              : 'Vous pouvez retirer cet argent quand vous voulez, depuis votre espace.',
          ],
          rows: [
            { label: 'Montant', value: amount, strong: true },
            settlement.rides.length > 0
              ? { label: 'Livraisons', value: String(settlement.rides.length) }
              : { label: 'Motif', value: settlement.adjustmentLabel ?? '' },
            { label: 'Référence', value: settlement.number },
          ],
          button: { label: 'Ouvrir mon portefeuille', href: `${publicSiteUrl()}${path}` },
        }),
        category: 'payout',
      }),
    );
    if (person.uid) {
      this.run(() =>
        this.push.toUsers([person.uid!], {
          text: {
            fr: taken ? { title: `${amount} déduits`, body: 'Frais de livraison pris sur votre portefeuille.' } : { title: `${amount} reçus`, body: 'Votre portefeuille est crédité.' },
            en: taken ? { title: `${amount} deducted`, body: 'Delivery fees taken from your wallet.' } : { title: `${amount} received`, body: 'Your wallet has been credited.' },
            pt: taken ? { title: `${amount} deduzidos`, body: 'Taxas de entrega retiradas da sua carteira.' } : { title: `${amount} recebidos`, body: 'A sua carteira foi creditada.' },
          },
          url: path,
          tag: `moto-wallet-${settlement.id}`,
        }),
      );
    }
  }

  private price(ride: Pick<Ride, 'price' | 'currency'>): string {
    return ride.price === null ? 'à fixer' : this.amount(ride.price, ride.currency);
  }

  private amount(value: number, currency: string): string {
    const unit = currency === 'XAF' || currency === 'XOF' ? 'FCFA' : currency;
    return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value)} ${unit}`;
  }

  private run(work: () => Promise<unknown>): void {
    void work().catch((error: unknown) =>
      this.logger.warn(`Notification non envoyée : ${error instanceof Error ? error.message : 'erreur'}`),
    );
  }
}
