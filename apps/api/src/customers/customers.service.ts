import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerType } from '../common/enums.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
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

type CustomerDoc = {
  type: CustomerType;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  taxId: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  searchKey: string;
};

type ShipmentLite = {
  senderId: string;
  recipientId: string;
  createdAt: Date;
};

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
        taxId: dto.taxId ?? null,
        notes: dto.notes ?? null,
        isActive: true,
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
      taxId: dto.taxId ?? null,
      notes: dto.notes ?? null,
      isActive: true,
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

  async findAll(query: ListCustomersQueryDto) {
    if (isDemoMode()) return this.demoFindAll(query);

    const db = this.db;
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    const [customers, shipments] = await Promise.all([
      readAll<CustomerDoc>(db, COLLECTIONS.customers),
      readAll<ShipmentLite>(db, COLLECTIONS.shipments),
    ]);

    let items = customers;

    if (query.type) items = items.filter((customer) => customer.type === query.type);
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
      Object.assign(customer, dto, { updatedAt: new Date() });
      return customer;
    }

    const existing = await readOne<CustomerDoc>(this.db, COLLECTIONS.customers, id);
    if (!existing) throw new NotFoundException(`Client ${id} introuvable`);

    const patch: Record<string, unknown> = { ...dto, updatedAt: new Date() };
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

  async remove(id: string) {
    if (isDemoMode()) {
      const customer = demoDb().customers.find((c) => c.id === id);
      if (!customer) throw new NotFoundException(`Client ${id} introuvable`);
      customer.isActive = false;
      customer.updatedAt = new Date();
      return;
    }

    const existing = await readOne<CustomerDoc>(this.db, COLLECTIONS.customers, id);
    if (!existing) throw new NotFoundException(`Client ${id} introuvable`);

    // Suppression logique : un client garde l'historique de ses expéditions.
    await patchOne(this.db, COLLECTIONS.customers, id, {
      isActive: false,
      updatedAt: new Date(),
    });
  }

  private demoFindAll(query: ListCustomersQueryDto) {
    const { page, pageSize } = parsePagination(
      query.page?.toString(),
      query.pageSize?.toString(),
    );

    let items = [...demoDb().customers];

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

    const shipments = demoDb().shipments;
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
