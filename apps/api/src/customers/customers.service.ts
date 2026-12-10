import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerType } from '../common/enums.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
  deleteOne,
  matchesSearch,
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { paginated, parsePagination } from '../common/utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb, newId as demoNewId, type DemoCustomer } from '../common/demo-store.js';
import { CreateCustomerDto, ListCustomersQueryDto, UpdateCustomerDto } from './customer.dto.js';
import { phoneDigits } from '../common/phone.js';

/**
 * Langue déduite du pays quand le guichet ne la précise pas.
 *
 * Trois langues seulement : ce sont celles du site et des messages envoyés.
 * Partout ailleurs, on écrit en français — langue de l'entreprise.
 */
const LOCALE_BY_COUNTRY: Record<string, string> = {
  CD: 'fr',
  CG: 'fr',
  RW: 'fr',
  BI: 'fr',
  CM: 'fr',
  CI: 'fr',
  SN: 'fr',
  ML: 'fr',
  BF: 'fr',
  TG: 'fr',
  BJ: 'fr',
  GA: 'fr',
  TD: 'fr',
  CF: 'fr',
  FR: 'fr',
  BE: 'fr',
  CH: 'fr',
  CA: 'fr',
  AO: 'pt',
  MZ: 'pt',
  PT: 'pt',
  BR: 'pt',
  CV: 'pt',
  GW: 'pt',
  ST: 'pt',
  NG: 'en',
  GH: 'en',
  KE: 'en',
  TZ: 'en',
  UG: 'en',
  ZM: 'en',
  ZW: 'en',
  ZA: 'en',
  NA: 'en',
  GB: 'en',
  US: 'en',
  AE: 'en',
  CN: 'en',
  IN: 'en',
};

/** Langue à retenir pour un pays donné, ou `fr` à défaut. */
export function localeForCountry(country: string | null | undefined): string {
  if (!country) return 'fr';
  return LOCALE_BY_COUNTRY[country.toUpperCase()] ?? 'fr';
}

type CustomerDoc = {
  type: CustomerType;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  /** Pays du client (ISO 3166-1 alpha-2). Absent sur les fiches anciennes. */
  country?: string | null;
  /** Langue de correspondance (`fr`, `en`, `pt`). */
  preferredLocale?: string | null;
  taxId: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
  /** Canaux de notification acceptés par le client (vague 5). */
  notificationPrefs?: { email?: boolean; sms?: boolean; whatsapp?: boolean };
};

/**
 * Périmètre d'accès aux fiches clients.
 *
 * Un client n'est rattaché à aucun pays par sa fiche (un particulier peut
 * envoyer au Congo et recevoir au Cameroun). On le rattache donc par **son
 * activité** : les pays de ses colis (envoi ou réception). C'est la seule
 * règle qui ne cache pas une fiche légitime tout en empêchant un agent de
 * Brazzaville de lire le carnet d'adresses de Kinshasa.
 */
export type CustomerActor = {
  role: string | null;
  memberId?: string | null;
  agencyId?: string | null;
  countries?: string[];
  adminCountry?: string | null;
};

type ShipmentLite = {
  senderId: string;
  recipientId: string;
  createdAt: Date;
  originCountry?: string;
  destinationCountry?: string;
  originAgencyId?: string | null;
  destinationAgencyId?: string | null;
};

/**
 * Fiches visibles par l'appelant.
 *
 * - direction (ADMIN / SUPER_ADMIN) : tout ;
 * - comptes de service client / suivi : tout (ils répondent au téléphone et
 *   n'ont pas de notion d'agence) ;
 * - autres rôles : clients ayant au moins un colis dans leur périmètre
 *   (pays administré, pays assignés, ou agence de rattachement). Un client dont
 *   tous les colis sont hors périmètre n'apparaît pas.
 */
export function scopeCustomers<
  T extends { id: string },
  S extends ShipmentLite,
>(
  customers: T[],
  shipments: S[],
  actor?: CustomerActor | null,
): T[] {
  if (!actor || !actor.role) return customers;
  if (actor.role === 'ADMIN' || actor.role === 'SUPER_ADMIN') return customers;
  if (actor.role === 'CUSTOMER_SERVICE' || actor.role === 'TRACKING_AGENT') {
    return customers;
  }

  const country = actor.adminCountry?.toUpperCase() ?? null;
  const countries = new Set(
    (actor.countries ?? []).map((code) => code.toUpperCase()),
  );

  const inScope = (shipment: S) => {
    if (country) {
      return (
        shipment.originCountry?.toUpperCase() === country ||
        shipment.destinationCountry?.toUpperCase() === country
      );
    }
    if (actor.agencyId) {
      return (
        shipment.originAgencyId === actor.agencyId ||
        shipment.destinationAgencyId === actor.agencyId
      );
    }
    if (countries.size > 0) {
      return (
        countries.has(shipment.originCountry?.toUpperCase() ?? '') ||
        countries.has(shipment.destinationCountry?.toUpperCase() ?? '')
      );
    }
    return false;
  };

  const allowed = new Set<string>();
  for (const shipment of shipments) {
    if (!inScope(shipment)) continue;
    allowed.add(shipment.senderId);
    allowed.add(shipment.recipientId);
  }

  return customers.filter((customer) => allowed.has(customer.id));
}

@Injectable()
export class CustomersService {
  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  async create(dto: CreateCustomerDto) {
    if (isDemoMode()) {
      const db = demoDb();
      if (db.customers.some((c) => c.phone === dto.phone && c.isActive)) {
        throw new ConflictException(
          `Un client actif utilise déjà le numéro ${dto.phone}`,
        );
      }
      const now = new Date();
      const customer: DemoCustomer = {
        id: demoNewId(),
        type: dto.type ?? CustomerType.INDIVIDUAL,
        fullName: dto.fullName,
        phone: dto.phone,
        email: dto.email ?? null,
        address: dto.address ?? null,
        city: dto.city ?? null,
        country: dto.country?.toUpperCase() ?? null,
        preferredLocale:
          dto.preferredLocale ?? localeForCountry(dto.country ?? null),
        taxId: dto.taxId ?? null,
        notes: dto.notes ?? null,
        isActive: true,
        notificationPrefs: dto.notificationPrefs ?? undefined,
        createdAt: now,
        updatedAt: now,
      };
      db.customers.unshift(customer);
      return customer;
    }

    const now = new Date();
    const record: CustomerDoc = {
      type: dto.type ?? CustomerType.INDIVIDUAL,
      fullName: dto.fullName,
      phone: dto.phone,
      email: dto.email ?? null,
      address: dto.address ?? null,
      city: dto.city ?? null,
      country: dto.country?.toUpperCase() ?? null,
      preferredLocale:
        dto.preferredLocale ?? localeForCountry(dto.country ?? null),
      taxId: dto.taxId ?? null,
      notes: dto.notes ?? null,
      isActive: true,
      notificationPrefs: dto.notificationPrefs ?? undefined,
      createdAt: now,
      updatedAt: now,
      searchKey: searchKey(
        `${dto.fullName} ${dto.phone} ${dto.email ?? ''} ${dto.city ?? ''}`,
      ),
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.customers)
      .doc(id)
      .set({ ...toPlain(record), id });

    return { id, ...record };
  }

  async findAll(query: ListCustomersQueryDto, actor?: CustomerActor | null) {
    if (isDemoMode()) return this.demoFindAll(query, actor);

    const db = this.db;
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [customers, shipments] = await Promise.all([
      readAll<CustomerDoc>(db, COLLECTIONS.customers),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
    ]);

    // Cloisonnement : appliqué avant la pagination, sinon la page annoncée
    // contiendrait des fiches que l'appelant n'a pas le droit de voir.
    let items = scopeCustomers(customers, shipments, actor);

    if (query.type) items = items.filter((customer) => customer.type === query.type);
    if (query.country) {
      const country = query.country.toUpperCase();
      items = items.filter((customer) => customer.country === country);
    }
    if (query.search) {
      items = items.filter((customer) => matchesSearch(customer, query.search!));
    }
    if (query.phone) {
      // Comparaison sur les 9 derniers chiffres : « 06 123 45 67 » et
      // « +242 06 123 45 67 » désignent le même client.
      const digits = phoneDigits(query.phone);
      if (digits.length >= 6) {
        items = items.filter((customer) =>
          phoneDigits(customer.phone).endsWith(digits),
        );
      }
    }

    items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    const total = items.length;
    const start = (page - 1) * pageSize;

    return paginated(
      items.slice(start, start + pageSize).map((customer) => ({
        ...customer,
        counts: {
          sent: shipments.filter((s) => s.senderId === customer.id).length,
          received: shipments.filter((s) => s.recipientId === customer.id).length,
        },
      })),
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string) {
    if (isDemoMode()) {
      const db = demoDb();
      const customer = db.customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      const shipments = db.shipments
        .filter((s) => s.senderId === id || s.recipientId === id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return {
        ...customer,
        sentShipments: shipments.filter((s) => s.senderId === id).slice(0, 10),
        receivedShipments: shipments.filter((s) => s.recipientId === id).slice(0, 10),
        counts: {
          sent: shipments.filter((s) => s.senderId === id).length,
          received: shipments.filter((s) => s.recipientId === id).length,
        },
        demo: true,
      };
    }

    const db = this.db;
    const customer = await readOne<CustomerDoc>(db, COLLECTIONS.customers, id);
    if (!customer) throw new NotFoundException(`Client ${id} introuvable`);

    const shipments = await readAll<ShipmentLite & { trackingNumber: string }>(
      db,
      COLLECTIONS.shipments,
    );
    const related = shipments
      .filter((s) => s.senderId === id || s.recipientId === id)
      .sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

    return {
      ...customer,
      sentShipments: related.filter((s) => s.senderId === id).slice(0, 10),
      receivedShipments: related.filter((s) => s.recipientId === id).slice(0, 10),
      counts: {
        sent: related.filter((s) => s.senderId === id).length,
        received: related.filter((s) => s.recipientId === id).length,
      },
    };
  }

  /**
   * Met à jour une fiche client.
   *
   * Quand `syncShipments` est vrai et que le nom ou l'e-mail change, la copie
   * stockée sur chaque expédition du client est alignée : c'est elle que lisent
   * les notifications (`recipient.email`).
   */
  async update(id: string, dto: UpdateCustomerDto, syncShipments = true) {
    if (isDemoMode()) {
      const customer = demoDb().customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      const patch = {
        ...dto,
        ...(dto.country ? { country: dto.country.toUpperCase() } : {}),
        // Changer le pays sans préciser la langue la remet à jour : un client
        // qui déménage au Portugal ne doit pas continuer à recevoir du français.
        ...(dto.country && !dto.preferredLocale
          ? { preferredLocale: localeForCountry(dto.country) }
          : {}),
        updatedAt: new Date(),
      };
      Object.assign(customer, patch);
      return customer;
    }

    const existing = await readOne<CustomerDoc>(this.db, COLLECTIONS.customers, id);
    if (!existing) throw new NotFoundException(`Client ${id} introuvable`);

    const patch: Record<string, unknown> = {
      ...dto,
      ...(dto.country ? { country: dto.country.toUpperCase() } : {}),
      ...(dto.country && !dto.preferredLocale
        ? { preferredLocale: localeForCountry(dto.country) }
        : {}),
      updatedAt: new Date(),
    };
    patch.searchKey = searchKey(
      `${dto.fullName ?? existing.fullName} ${dto.phone ?? existing.phone} ${
        dto.email ?? existing.email ?? ''
      } ${dto.city ?? existing.city ?? ''}`,
    );

    await patchOne(this.db, COLLECTIONS.customers, id, patch);

    // Trace de la modification (l'auteur est ajouté par le contrôleur quand il
    // est connu) : modifier une fiche client change aussi les reçus liés.
    void this.appendAudit(id, Object.keys(patch));

    if (syncShipments && ('email' in dto || 'phone' in dto)) {
      await this.syncShipmentContacts(id, {
        fullName: dto.fullName ?? existing.fullName,
        phone: dto.phone ?? existing.phone,
        email: dto.email ?? existing.email ?? null,
        city: dto.city ?? existing.city ?? null,
      });
    }

    return this.findOne(id);
  }

  /** Reporte les coordonnées du client sur ses colis (copie dénormalisée). */
  private async syncShipmentContacts(
    customerId: string,
    contact: { fullName: string; phone: string; email: string | null; city: string | null },
  ): Promise<void> {
    try {
      const snapshot = await this.db
        .collection(COLLECTIONS.shipments)
        .where('senderId', '==', customerId)
        .get();

      const asRecipient = await this.db
        .collection(COLLECTIONS.shipments)
        .where('recipientId', '==', customerId)
        .get();

      const contactCopy = {
        fullName: contact.fullName,
        phone: contact.phone,
        email: contact.email,
        city: contact.city,
      };

      // Copie dénormalisée : `sender` / `recipient` sur le document du colis.
      await Promise.all([
        ...snapshot.docs.map((doc) =>
          doc.ref.set({ sender: contactCopy }, { merge: true }),
        ),
        ...asRecipient.docs.map((doc) =>
          doc.ref.set({ recipient: contactCopy }, { merge: true }),
        ),
      ]);
    } catch {
      // Confort : la fiche client reste la source de vérité.
    }
  }

  /**
   * Supprime définitivement une fiche client.
   *
   * Une fiche créée par erreur (doublon au guichet) disparaît réellement. Une
   * fiche qui porte des expéditions ne peut pas être effacée : le reçu, l'e-mail
   * et le suivi citent son nom et son téléphone. L'API refuse alors et renvoie
   * la marche à suivre (désactivation), qui bloque la fiche sans trouer
   * l'historique.
   */
  async remove(id: string) {
    if (isDemoMode()) {
      const db = demoDb();
      const index = db.customers.findIndex((c) => c.id === id);
      if (index === -1) throw new NotFoundException(`Client ${id} introuvable`);

      const linked = db.shipments.filter(
        (s) => s.senderId === id || s.recipientId === id,
      ).length;
      if (linked > 0) {
        throw new ConflictException(
          `${db.customers[index].fullName} apparaît sur ${linked} colis : sa fiche ` +
            "ne peut pas être effacée. Suspendez son accès à l'espace client ; " +
            'son nom reste sur les reçus et le suivi.',
        );
      }

      db.customers.splice(index, 1);
      return;
    }

    const existing = await readOne<CustomerDoc>(this.db, COLLECTIONS.customers, id);
    if (!existing) throw new NotFoundException(`Client ${id} introuvable`);

    const shipments = await readAll<ShipmentLite>(
      this.db,
      COLLECTIONS.shipments,
    ).catch(() => []);
    const linked = shipments.filter(
      (s) => s.senderId === id || s.recipientId === id,
    ).length;

    if (linked > 0) {
      throw new ConflictException(
        `${existing.fullName} apparaît sur ${linked} colis : sa fiche ne peut pas ` +
          "être effacée. Suspendez son accès à l'espace client ; son nom reste " +
          'sur les reçus et le suivi.',
      );
    }

    await deleteOne(this.db, COLLECTIONS.customers, id);
  }

  private demoFindAll(query: ListCustomersQueryDto, actor?: CustomerActor | null) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const { shipments } = demoDb();
    let items = scopeCustomers([...demoDb().customers], shipments, actor);

    if (query.type) items = items.filter((c) => c.type === query.type);
    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter(
        (c) =>
          c.fullName.toLowerCase().includes(needle) ||
          c.phone.toLowerCase().includes(needle) ||
          (c.email ?? '').toLowerCase().includes(needle) ||
          (c.city ?? '').toLowerCase().includes(needle),
      );
    }
    if (query.phone) {
      const digits = phoneDigits(query.phone);
      if (digits.length >= 6) {
        items = items.filter((c) =>
          phoneDigits(c.phone).endsWith(digits),
        );
      }
    }

    const total = items.length;
    const start = (page - 1) * pageSize;

    return {
      ...paginated(
        items.slice(start, start + pageSize).map((customer) => ({
          ...customer,
          counts: {
            sent: shipments.filter((s) => s.senderId === customer.id).length,
            received: shipments.filter((s) => s.recipientId === customer.id).length,
          },
        })),
        total,
        page,
        pageSize,
      ),
      demo: true,
    };
  }

  /** Trace best-effort d'une modification de fiche client. */
  private async appendAudit(
    customerId: string,
    fields: string[],
    actor?: { memberId?: string | null; fullName?: string | null; role?: string | null },
  ): Promise<void> {
    if (isDemoMode() || !this.firestore.ready || fields.length === 0) return;
    try {
      const id = newId();
      await this.firestore.client
        .collection(COLLECTIONS.audit)
        .doc(id)
        .set({
          id,
          action: 'customer.update',
          target: customerId,
          fields,
          actorId: actor?.memberId ?? null,
          actorName: actor?.fullName ?? null,
          actorRole: actor?.role ?? null,
          createdAt: new Date(),
        });
    } catch {
      // Jamais bloquant.
    }
  }
}
