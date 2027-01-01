import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore } from '../common/document-store.js';
import { publicSiteUrl } from '../common/public-site.js';
import { composeMail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { PushService } from '../notifications/push.service.js';
import { quoteRequestAlert } from '../notifications/push-texts.js';
import {
  CreateQuoteDto,
  QUOTE_STATUSES,
  UpdateQuoteDto,
  ListQuotesQueryDto,
  type QuoteMode,
  type QuoteStatus,
} from './quote.dto.js';

/** Ce qu'on peut promettre côté écran : l'e-mail est parti, ou pas. */
export type EmailStatus = 'sent' | 'skipped' | 'failed';

export type QuoteRecord = {
  id: string;
  reference: string;
  status: QuoteStatus;
  fullName: string;
  phone: string;
  email: string;
  originCountry: string;
  originCity: string;
  destinationCountry: string;
  destinationCity: string;
  goodsType: string;
  packages: number | null;
  weightKg: number | null;
  volumeM3: number | null;
  mode: QuoteMode;
  desiredDate: string | null;
  description: string | null;
  attachments: string[];
  assignedTo: string | null;
  quotedAmount: number | null;
  currency: string | null;
  internalNote: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Demandes de devis.
 *
 * Cycle de vie : un visiteur dépose une demande (sans compte), reçoit une
 * référence lisible `DEV-2026-000001` et un accusé de réception ; l'équipe
 * commerciale la retrouve dans le tableau de bord et la fait avancer
 * (nouveau → en cours → devis envoyé → gagné/perdu).
 *
 * Deux règles tenues ici :
 *  - **jamais de faux succès** : si l'enregistrement échoue, la route répond
 *    une erreur, l'écran l'affiche et le client sait qu'il doit réessayer ;
 *  - **jamais de perte de demande** : un échec d'e-mail n'annule pas
 *    l'enregistrement, la demande reste visible dans le tableau de bord.
 */
@Injectable()
export class QuotesService {
  private readonly logger = new Logger('Quotes');

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
    private readonly push?: PushService,
  ) {}

  /** Même moteur en production (Firestore) qu'en démonstration (mémoire). */
  private get store() {
    return documentStore<QuoteRecord>(
      COLLECTIONS.quotes,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  async create(dto: CreateQuoteDto): Promise<{
    id: string | null;
    reference: string;
    accepted: boolean;
    email: EmailStatus;
  }> {
    const now = new Date();
    const id = newId();
    const reference = await this.nextReference(now);

    if (dto.company?.trim()) {
      // Champ piège rempli : on n'enregistre rien, mais on ne donne pas la
      // recette au robot (la réponse est identique à un dépôt normal).
      this.logger.warn('Demande de devis ignorée : champ piège rempli.');
      return { id: null, reference, accepted: false, email: 'skipped' };
    }

    const record = {
      reference,
      status: 'NEW' as QuoteStatus,
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      email: dto.email.trim().toLowerCase(),
      originCountry: dto.originCountry.trim().toUpperCase(),
      originCity: dto.originCity.trim(),
      destinationCountry: dto.destinationCountry.trim().toUpperCase(),
      destinationCity: dto.destinationCity.trim(),
      goodsType: dto.goodsType.trim(),
      packages: dto.packages ?? null,
      weightKg: dto.weightKg ?? null,
      volumeM3: dto.volumeM3 ?? null,
      mode: dto.mode as QuoteMode,
      desiredDate: dto.desiredDate ?? null,
      description: dto.description?.trim() || null,
      attachments: dto.attachments ?? [],
      assignedTo: null,
      quotedAmount: null,
      currency: null,
      internalNote: null,
      searchKey: searchKey(
        `${reference} ${dto.fullName} ${dto.email} ${dto.phone} ${dto.originCity} ${dto.destinationCity} ${dto.goodsType}`,
      ),
      createdAt: now,
      updatedAt: now,
    };

    await this.store.put(id, record, { merge: false });

    void this.push?.toTeam('support.manage', quoteRequestAlert(record.reference));
    const email = await this.notify(record);
    return { id, reference, accepted: true, email };
  }

  /**
   * Référence lisible et croissante.
   *
   * Elle suit le nombre de demandes déjà déposées dans l'année. Deux dépôts
   * strictement simultanés pourraient produire la même référence : elle reste
   * un repère lisible pour le client, l'identifiant technique (`id`) restant
   * la clé unique.
   */
  private async nextReference(now: Date): Promise<string> {
    const year = now.getFullYear();
    let count = 0;
    try {
      const all = await this.store.list();
      count = all.filter((quote) => quote.reference?.startsWith(`DEV-${year}-`)).length;
    } catch {
      count = 0;
    }
    return `DEV-${year}-${String(count + 1).padStart(6, '0')}`;
  }

  /** Accusé de réception au client + alerte à l'équipe commerciale. */
  private async notify(record: {
    reference: string;
    fullName: string;
    email: string;
    phone: string;
    originCity: string;
    destinationCity: string;
    goodsType: string;
    mode: string;
  }): Promise<EmailStatus> {
    const rows = [
      { label: 'Référence', value: record.reference },
      { label: 'Trajet', value: `${record.originCity} → ${record.destinationCity}` },
      { label: 'Marchandise', value: record.goodsType },
      { label: 'Transport demandé', value: record.mode },
    ];

    const clientMail = await this.mailer.send({
      to: record.email,
      ...composeMail({
        subject: `Votre demande de devis ${record.reference} est enregistrée`,
        title: 'Votre demande de devis est enregistrée',
        to: record.fullName,
        paragraphs: ['Nous avons bien reçu votre demande et nous vous répondons sous 24 h ouvrées.'],
        rows,
      }),
      category: 'quote',
    });

    // Sans boîte d'équipe, la demande reste de toute façon dans le tableau de bord.
    await this.mailer.sendToTeam({
      ...composeMail({
        subject: `Nouvelle demande de devis ${record.reference}`,
        paragraphs: ['Une demande vient d’être déposée depuis le site. Répondez à ce message pour écrire au client.'],
        rows: [
          { label: 'Client', value: record.fullName, strong: true },
          { label: 'Téléphone', value: record.phone },
          { label: 'E-mail', value: record.email },
          ...rows,
        ],
        button: { label: 'Ouvrir les devis', href: `${publicSiteUrl()}/admin/quotes` },
      }),
      replyTo: record.email,
      category: 'quote',
    });

    if (clientMail.status === 'failed') return 'failed';
    return clientMail.status === 'sent' ? 'sent' : 'skipped';
  }

  /** Liste pour le tableau de bord commercial. */
  async list(query: ListQuotesQueryDto = {}) {
    const items = await this.store.list().catch(() => [] as QuoteRecord[]);

    const term = query.search?.trim().toLowerCase();
    const filtered = items
      .filter((quote) => !query.status || quote.status === query.status)
      .filter(
        (quote) =>
          !term ||
          `${quote.reference} ${quote.fullName} ${quote.email} ${quote.phone} `
            .concat(`${quote.originCity} ${quote.destinationCity} ${quote.goodsType}`)
            .toLowerCase()
            .includes(term),
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

    const pageSize = Math.min(query.pageSize ?? 50, 200);
    return {
      data: filtered.slice(0, pageSize),
      total: filtered.length,
      counts: countByStatus(items),
    };
  }

  async get(id: string) {
    const quote = await this.store.get(id);
    if (!quote) {
      throw new BadRequestException(`Demande de devis ${id} introuvable.`);
    }
    return quote;
  }

  /** Suivi commercial : statut, affectation, montant proposé, note interne. */
  async update(id: string, dto: UpdateQuoteDto) {
    const existing = await this.get(id);

    const changes = {
      ...(dto.status && QUOTE_STATUSES.includes(dto.status)
        ? { status: dto.status }
        : {}),
      ...(dto.assignedTo !== undefined ? { assignedTo: dto.assignedTo || null } : {}),
      ...(dto.quotedAmount !== undefined ? { quotedAmount: dto.quotedAmount } : {}),
      ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
      ...(dto.internalNote !== undefined
        ? { internalNote: dto.internalNote || null }
        : {}),
      updatedAt: new Date(),
    };

    await this.store.put(id, changes, { merge: true });
    return { ...existing, ...changes };
  }

  /** Compteurs affichés en tête du tableau de bord commercial. */
  async stats(): Promise<{ total: number } & Record<QuoteStatus, number>> {
    const items = await this.store.list().catch(() => [] as QuoteRecord[]);
    return { total: items.length, ...countByStatus(items) } as {
      total: number;
    } & Record<QuoteStatus, number>;
  }
}

function countByStatus(items: { status?: unknown }[]) {
  const counts = Object.fromEntries(
    QUOTE_STATUSES.map((status) => [status, 0]),
  ) as Record<QuoteStatus, number>;
  for (const item of items) {
    const status = String(item.status ?? 'NEW') as QuoteStatus;
    if (status in counts) counts[status] += 1;
  }
  return counts;
}
