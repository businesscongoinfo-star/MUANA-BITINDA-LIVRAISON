import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { FirebaseAuthService } from '../firebase/auth.service.js';
import { randomInt } from 'node:crypto';
import { MailerService } from '../notifications/mailer.service.js';
import { accountWelcomeEmail,
  emailVerificationCodeEmail,
} from '../notifications/notification-templates.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey, toPlain } from '../firebase/firestore.helpers.js';
import {
  newId,
  patchOne,
  readAll,
  readOne,
} from '../firebase/firestore.utils.js';
import { CustomerType } from '../common/enums.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoDb } from '../common/demo-store.js';
import { phoneDigits } from '../common/phone.js';
import {
  CreateDeliveryRequestDto,
  RegisterCustomerDto,
  UpdateDeliveryRequestDto,
  UpdateOwnAccountDto,
} from './client-account.dto.js';
import { brandShort } from '../common/brand.js';

/**
 * Comptes clients et demandes de livraison.
 *
 * Deux principes :
 *
 * 1. **Un compte, pas un numéro.** Avant, n'importe qui connaissant un numéro
 *    de téléphone congolais (9 chiffres, énumérables) pouvait lire le nom, la
 *    ville et l'historique complet d'un client. L'espace client exige
 *    maintenant une session Firebase et ne renvoie que les dossiers du
 *    titulaire du compte.
 * 2. **Le client décrit, l'agence chiffre.** Une demande de livraison n'est
 *    jamais un colis : elle attend un devis. Cela évite qu'un client fixe
 *    lui-même un tarif ou un poids facturé.
 */

export type CustomerAccountDoc = {
  type: CustomerType;
  fullName: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  taxId: string | null;
  isActive: boolean;
  /** Identifiant Firebase du client (null pour une fiche créée au guichet). */
  uid: string | null;
  /** Vrai quand la fiche vient d'une inscription en ligne. */
  selfRegistered: boolean;
  /** Vrai une fois l'adresse e-mail confirmée par code. */
  emailVerified?: boolean | null;
  /** Code de vérification en attente (TTL 15 minutes). */
  emailVerification?: { code: string; expiresAt: string } | null;
  /** Compte supprimé par son titulaire (voir `account-deletion.service.ts`). */
  deletedAt?: Date | null;
  /** Ancien identifiant de connexion : un jeton encore valide ne recrée rien. */
  deletedUid?: string | null;
  searchKey: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DeliveryRequestDoc = {
  /** Fiche client propriétaire de la demande. */
  customerId: string;
  uid: string;
  status: 'PENDING' | 'REVIEWING' | 'QUOTED' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED';
  recipientName: string;
  recipientPhone: string;
  recipientCity: string | null;
  recipientAddress: string | null;
  description: string;
  quantity: number;
  weightKg: number | null;
  pickupCity: string | null;
  pickupAddress: string | null;
  pickupRequested: boolean;
  preferredDate: string | null;
  notes: string | null;
  quotedPrice: number | null;
  quotedCurrency: string | null;
  reply: string | null;
  /** Expédition créée à partir de la demande, quand elle est traitée. */
  shipmentId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Ce que voit le client : sa fiche, sans aucune donnée interne. */
export type AccountView = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  city: string | null;
  country: string | null;
  type: CustomerType;
};

@Injectable()
export class ClientAccountsService {
  private readonly logger = new Logger(ClientAccountsService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly auth: FirebaseAuthService,
    // NotificationsModule fournit le transport ; absent des tests unitaires,
    // d'où `@Optional` — l'e-mail d'accueil ne doit jamais casser l'inscription.
    @Optional() private readonly mailer?: MailerService,
  ) {}

  private get db() {
    return this.firestore.client;
  }

  // --- Mode démonstration (aucune clé Firebase) ---------------------------
  //
  // En local, sans `FIREBASE_SERVICE_ACCOUNT`, il n'y a pas de Firestore : les
  // parcours restent néanmoins testables de bout en bout. Ces deux `Map` ne
  // vivent que le temps du processus ; dès qu'une clé est fournie, tout passe
  // par Firestore.
  private readonly demoAccounts = new Map<
    string,
    CustomerAccountDoc & { id: string }
  >();
  private readonly demoRequests = new Map<
    string,
    DeliveryRequestDoc & { id: string }
  >();

  /** Inscription simulée : même contrat, aucun appel Firebase. */
  /** Code de vérification à 6 chiffres, valable 15 minutes. */
  private newVerification(): { code: string; expiresAt: string } {
    return {
      code: String(randomInt(100_000, 1_000_000)),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    };
  }

  /**
   * Confirmation de création du compte par e-mail (non bloquant) : identifiants
   * et, le cas échéant, le code de vérification de l'adresse.
   */
  private sendWelcome(email: string, fullName: string, verificationCode?: string): void {
    if (!this.mailer) return;
    const mail = accountWelcomeEmail({ fullName, email, verificationCode });
    void this.mailer.send({
      to: email,
      ...mail,
      category: 'account',
      // Un code valable 15 minutes n'a plus de sens après une relance.
      retry: !verificationCode,
    });
  }

  /** Vérifie l'adresse e-mail du client avec le code reçu. */
  async verifyEmail(email: string, code: string): Promise<{ verified: boolean }> {
    const target = email.trim().toLowerCase();
    const clean = code.trim();

    if (!this.firestore.ready) {
      const record = isDemoMode() ? this.demoAccounts.get(target) : undefined;
      if (!record) throw new NotFoundException('Aucun compte avec cette adresse e-mail.');
      if (!record.emailVerification) {
        if (record.emailVerified === true) return { verified: true };
        throw new BadRequestException('Aucun code en attente pour cette adresse.');
      }
      if (new Date(record.emailVerification.expiresAt).getTime() < Date.now()) {
        throw new BadRequestException('Code expiré — demandez un nouveau code.');
      }
      if (record.emailVerification.code !== clean) {
        throw new BadRequestException('Code incorrect.');
      }
      record.emailVerified = true;
      record.emailVerification = null;
      record.updatedAt = new Date();
      return { verified: true };
    }

    const all = await readAll<CustomerAccountDoc>(this.db, COLLECTIONS.customers);
    const found = all.find((customer) => (customer.email ?? '').toLowerCase() === target);
    if (!found) throw new NotFoundException('Aucun compte avec cette adresse e-mail.');
    if (!found.emailVerification) {
      if (found.emailVerified === true) return { verified: true };
      throw new BadRequestException('Aucun code en attente pour cette adresse.');
    }
    if (new Date(found.emailVerification.expiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Code expiré — demandez un nouveau code.');
    }
    if (found.emailVerification.code !== clean) {
      throw new BadRequestException('Code incorrect.');
    }
    await patchOne(this.db, COLLECTIONS.customers, found.id, {
      emailVerified: true,
      emailVerification: null,
      updatedAt: new Date(),
    });
    return { verified: true };
  }

  /** Renvoie un code de vérification (l'adresse reste non confirmée). */
  async resendVerification(email: string): Promise<{ sent: boolean }> {
    const target = email.trim().toLowerCase();
    const code = this.newVerification();

    if (!this.firestore.ready) {
      const record = isDemoMode() ? this.demoAccounts.get(target) : undefined;
      if (record && record.emailVerified !== true) {
        record.emailVerification = code;
        record.updatedAt = new Date();
        this.sendVerificationCode(target, record.fullName, code.code);
      }
      return { sent: true };
    }

    const all = await readAll<CustomerAccountDoc>(this.db, COLLECTIONS.customers);
    const found = all.find((customer) => (customer.email ?? '').toLowerCase() === target);
    if (found && found.emailVerified !== true) {
      await patchOne(this.db, COLLECTIONS.customers, found.id, {
        emailVerification: code,
        updatedAt: new Date(),
      });
      this.sendVerificationCode(target, found.fullName, code.code);
    }
    return { sent: true };
  }

  private sendVerificationCode(email: string, fullName: string, code: string): void {
    if (!this.mailer) return;
    void this.mailer
      .send({
        to: email,
        ...emailVerificationCodeEmail({ fullName, code }),
        category: 'account',
        retry: false,
      })
      .catch(() => undefined);
  }

  private registerDemo(dto: RegisterCustomerDto, email: string): AccountView {
    const now = new Date();
    const record: CustomerAccountDoc & { id: string } = {
      id: newId(),
      type: dto.type ?? CustomerType.INDIVIDUAL,
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      email,
      address: dto.address?.trim() ?? null,
      city: dto.city?.trim() ?? null,
      country: dto.country?.toUpperCase() ?? null,
      taxId: dto.taxId?.trim() ?? null,
      isActive: true,
      // Aucun compte Firebase n'existe en démonstration : l'`uid` est celui que
      // le jeton de démonstration portera (l'e-mail), pour que la fiche soit
      // retrouvée à la connexion.
      uid: null,
      selfRegistered: true,
      emailVerified: false,
      emailVerification: this.newVerification(),
      searchKey: searchKey(`${dto.fullName} ${dto.phone} ${email}`),
      createdAt: now,
      updatedAt: now,
    };
    this.demoAccounts.set(email, record);
    this.sendWelcome(email, dto.fullName, record.emailVerification?.code);
    return this.view(record);
  }

  private demoEnsureAccount(
    uid: string,
    email: string | null | undefined,
    fullName: string,
    now: Date,
  ): AccountView {
    const key = (email ?? uid).toLowerCase();
    const existing =
      this.demoAccounts.get(key) ??
      [...this.demoAccounts.values()].find((account) => account.uid === uid);
    if (existing) {
      if (existing.isActive === false) {
        throw new ForbiddenException('Ce compte a été désactivé.');
      }
      return this.view(existing);
    }

    const record: CustomerAccountDoc & { id: string } = {
      id: newId(),
      type: CustomerType.INDIVIDUAL,
      fullName,
      phone: '',
      email: email ?? null,
      address: null,
      city: null,
      country: null,
      taxId: null,
      isActive: true,
      uid,
      selfRegistered: true,
      searchKey: searchKey(`${fullName} ${email ?? ''}`),
      createdAt: now,
      updatedAt: now,
    };
    this.demoAccounts.set(key, record);
    return this.view(record);
  }

  /**
   * Inscription en ligne.
   *
   * Un seul compte par e-mail et par numéro : sans ce garde-fou, deux
   * inscriptions créeraient deux fiches pour la même personne et le client
   * verrait la moitié de ses colis.
   */
  async register(dto: RegisterCustomerDto, password: string) {
    const email = dto.email?.trim().toLowerCase();

    if (!email) {
      throw new BadRequestException(
        'Une adresse e-mail est nécessaire pour créer un compte et retrouver vos colis.',
      );
    }
    if (!password || password.length < 8) {
      throw new BadRequestException(
        'Choisissez un mot de passe de 8 caractères minimum.',
      );
    }
    if (!this.firestore.ready) {
      // Mode démonstration (aucune clé Firebase) : l'inscription reste
      // utilisable pour essayer le parcours, avec le même contrat.
      if (!isDemoMode()) {
        throw new ServiceUnavailableException(
          'La création de compte est momentanément indisponible.',
        );
      }
      return this.registerDemo(dto, email);
    }

    const existing = await readAll<CustomerAccountDoc>(
      this.db,
      COLLECTIONS.customers,
    );

    const alreadyByEmail = existing.find(
      (customer) => (customer.email ?? '').toLowerCase() === email,
    );
    if (alreadyByEmail?.uid) {
      throw new ConflictException(
        'Un compte existe déjà avec cette adresse e-mail : connectez-vous.',
      );
    }

    const digits = phoneDigits(dto.phone);
    const alreadyByPhone = existing.find(
      (customer) =>
        phoneDigits(customer.phone) === digits && customer.uid !== null,
    );
    if (alreadyByPhone) {
      throw new ConflictException(
        'Un compte existe déjà avec ce numéro de téléphone : connectez-vous.',
      );
    }

    const account = await this.auth.createAccount(email, password, dto.fullName);

    const now = new Date();
    const verification = this.newVerification();
    const record: CustomerAccountDoc = {
      type: dto.type ?? CustomerType.INDIVIDUAL,
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      email,
      address: dto.address?.trim() ?? null,
      city: dto.city?.trim() ?? null,
      country: dto.country?.toUpperCase() ?? null,
      taxId: dto.taxId?.trim() ?? null,
      isActive: true,
      uid: account.uid,
      selfRegistered: true,
      emailVerified: false,
      emailVerification: verification,
      searchKey: searchKey(
        `${dto.fullName} ${dto.phone} ${email} ${dto.city ?? ''}`,
      ),
      createdAt: now,
      updatedAt: now,
    };

    // Une fiche existante créée au guichet (même e-mail ou même téléphone) est
    // rattachée au compte plutôt que dupliquée : le client retrouve ainsi les
    // colis déjà enregistrés à son nom.
    // Jamais une fiche supprimée : son titulaire a voulu rompre ce lien.
    const free = existing.filter((customer) => !customer.uid && !customer.deletedAt);
    const orphan =
      free.find((customer) => (customer.email ?? '').toLowerCase() === email) ??
      free.find((customer) => phoneDigits(customer.phone) === digits);

    if (orphan) {
      const freshCode = orphan.emailVerified === true ? undefined : this.newVerification();
      await patchOne(this.db, COLLECTIONS.customers, orphan.id, {
        uid: account.uid,
        selfRegistered: true,
        email,
        ...(freshCode
          ? { emailVerified: false, emailVerification: freshCode }
          : {}),
        updatedAt: now,
      });
      this.sendWelcome(email, dto.fullName, freshCode?.code);
      return this.view({ ...orphan, uid: account.uid, email });
    }

    const id = newId();
    await this.db
      .collection(COLLECTIONS.customers)
      .doc(id)
      .set({ ...toPlain(record), id });

    this.sendWelcome(email, dto.fullName, verification.code);
    return this.view({ ...record, id });
  }

  /** Fiche du client connecté, créée au besoin depuis son jeton. */
  async accountFor(uid: string, email?: string | null): Promise<AccountView> {
    const customer = await this.findByUid(uid, email);
    if (!customer) {
      throw new NotFoundException(
        'Aucun compte client n’est rattaché à cette session.',
      );
    }
    if (customer.isActive === false) {
      throw new ForbiddenException('Ce compte a été désactivé.');
    }
    return this.view(customer);
  }

  /**
   * Fiche du client connecté, créée au besoin.
   *
   * Différence avec `accountFor` : un compte Firebase ouvert par un autre
   * chemin que l'inscription en ligne (créé à la main dans la console, ou
   * inscription antérieure dont l'écriture Firestore a échoué) n'a pas de
   * fiche client. Le refuser obligerait le support à intervenir à chaque fois ;
   * on crée donc une fiche minimale, marquée `selfRegistered`, rattachée à
   * l'`uid`.
   *
   * Un client ne lit jamais que ses propres documents (filtre `uid`) : cette
   * création ne donne accès à rien de plus qu'à la fiche de son titulaire.
   */
  async ensureAccount(
    uid: string,
    email?: string | null,
  ): Promise<AccountView> {
    const existing = await this.findByUid(uid, email);
    if (existing) return this.accountFor(uid, email);

    const now = new Date();
    const fullName = email?.split('@')[0]?.trim() || `Client ${brandShort()}`;

    if (!this.firestore.ready) {
      if (!isDemoMode()) {
        throw new NotFoundException(
          'Aucun compte client n’est rattaché à cette session.',
        );
      }
      return this.demoEnsureAccount(uid, email, fullName, now);
    }
    const record: CustomerAccountDoc = {
      type: CustomerType.INDIVIDUAL,
      fullName,
      // Le téléphone n'est pas dans le jeton Firebase : la fiche naît sans
      // numéro et le client le complète depuis son espace (guichet à l'appui).
      phone: '',
      email: email?.trim().toLowerCase() ?? null,
      address: null,
      city: null,
      country: null,
      taxId: null,
      isActive: true,
      uid,
      selfRegistered: true,
      searchKey: searchKey(`${fullName} ${email ?? ''}`),
      createdAt: now,
      updatedAt: now,
    };

    const id = newId();
    await this.db
      .collection(COLLECTIONS.customers)
      .doc(id)
      .set({ ...toPlain(record), id });

    this.logger.log(`Fiche client créée à la première connexion (${uid}).`);
    return this.view({ ...record, id });
  }

  private view(customer: CustomerAccountDoc & { id: string }): AccountView {
    return {
      id: customer.id,
      fullName: customer.fullName,
      phone: customer.phone,
      email: customer.email,
      city: customer.city,
      country: customer.country,
      type: customer.type,
    };
  }

  /** Fiche du client connecté (résolution par `uid`, puis par e-mail). */
  async findByUid(
    uid: string,
    email?: string | null,
  ): Promise<(CustomerAccountDoc & { id: string }) | null> {
    if (!this.firestore.ready) {
      if (!isDemoMode()) return null;

      // Les fiches de démonstration ne vivent pas seulement dans
      // `demoAccounts` : celles créées au guichet (magasin de démonstration)
      // ont un e-mail mais aucun `uid`. Sans cette recherche, un client dont
      // le colis a été enregistré à l'agence voyait un espace vide — et une
      // fiche en double était créée à sa première connexion.
      const needle = email?.trim().toLowerCase() ?? '';
      const candidate =
        this.demoAccounts.get(needle || uid.toLowerCase()) ??
        [...this.demoAccounts.values()].find((account) => account.uid === uid) ??
        [...this.demoAccounts.values()].find(
          (account) => needle && (account.email ?? '').toLowerCase() === needle,
        );

      if (candidate) {
        // Premier passage : on rattache l'`uid` pour les lectures suivantes.
        if (!candidate.uid) candidate.uid = uid;
        return { ...candidate };
      }

      if (!needle) return null;
      const existing = demoDb().customers.find(
        (customer) => (customer.email ?? '').toLowerCase() === needle,
      );
      return existing
        ? {
            ...(existing as unknown as CustomerAccountDoc),
            id: existing.id,
            address: existing.address ?? null,
            country: null,
            taxId: null,
            uid,
            selfRegistered: false,
            searchKey: searchKey(`${existing.fullName} ${existing.email ?? ''}`),
          }
        : null;
    }

    const customers = await readAll<CustomerAccountDoc>(
      this.db,
      COLLECTIONS.customers,
    );
    const byUid = customers.find((customer) => customer.uid === uid);
    if (byUid) return byUid;
    if (customers.some((customer) => customer.deletedUid === uid)) {
      throw new UnauthorizedException('Ce compte a été supprimé.');
    }

    if (!email) return null;
    const needle = email.trim().toLowerCase();
    const byEmail = customers.find(
      (customer) => !customer.uid && (customer.email ?? '').toLowerCase() === needle,
    );
    if (!byEmail) return null;

    // Rattachement à la première connexion d'un client dont la fiche a été
    // créée au guichet avec son e-mail.
    await patchOne(this.db, COLLECTIONS.customers, byEmail.id, {
      uid,
      updatedAt: new Date(),
    });
    return { ...byEmail, uid };
  }

  /**
   * Fiche client par identifiant — usage **interne** (support, notifications).
   *
   * Aucune route publique n'expose cette lecture : elle sert à retrouver
   * l'e-mail et le nom d'un client pour lui répondre, jamais à afficher un
   * annuaire.
   */
  async findById(id: string): Promise<AccountView | null> {
    if (!this.firestore.ready) {
      const demo = [...this.demoAccounts.values()].find((row) => row.id === id);
      return demo ? this.view(demo) : null;
    }
    const customer = await readOne<CustomerAccountDoc>(
      this.db,
      COLLECTIONS.customers,
      id,
    );
    return customer ? this.view(customer) : null;
  }

  /**
   * Correction de sa propre fiche par le client.
   *
   * Le téléphone est la clé du suivi public vérifié (4 derniers chiffres) : le
   * client doit pouvoir le renseigner, y compris quand sa fiche a été créée
   * automatiquement à la première connexion.
   */
  async updateOwnAccount(
    uid: string,
    email: string | null | undefined,
    dto: UpdateOwnAccountDto,
  ): Promise<AccountView> {
    const customer = await this.ensureAccount(uid, email);
    const patch: Record<string, unknown> = { updatedAt: new Date() };

    if (!this.firestore.ready) {
      const key = (email ?? uid).toLowerCase();
      const demo = this.demoAccounts.get(key);
      if (demo) {
        if (dto.fullName !== undefined) demo.fullName = dto.fullName.trim();
        if (dto.phone !== undefined) demo.phone = dto.phone.trim();
        if (dto.city !== undefined) demo.city = dto.city.trim() || null;
        if (dto.country !== undefined) demo.country = dto.country.toUpperCase();
        if (dto.address !== undefined) demo.address = dto.address.trim() || null;
        if (dto.type !== undefined) demo.type = dto.type;
        demo.updatedAt = new Date();
      }
      return this.view(demo ?? { ...customer, ...dto } as never);
    }

    if (dto.fullName !== undefined) patch.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) patch.phone = dto.phone.trim();
    if (dto.city !== undefined) patch.city = dto.city.trim() || null;
    if (dto.country !== undefined) patch.country = dto.country.toUpperCase();
    if (dto.address !== undefined) patch.address = dto.address.trim() || null;
    if (dto.type !== undefined) patch.type = dto.type;

    patch.searchKey = searchKey(
      [
        (patch.fullName as string | undefined) ?? customer.fullName,
        (patch.phone as string | undefined) ?? customer.phone,
        email ?? '',
        (patch.city as string | undefined) ?? customer.city ?? '',
      ].join(' '),
    );

    await patchOne(this.db, COLLECTIONS.customers, customer.id, patch);

    return this.accountFor(uid, email);
  }

  // --- Demandes de livraison ---------------------------------------------

  async createRequest(
    customer: CustomerAccountDoc & { id: string },
    uid: string,
    dto: CreateDeliveryRequestDto,
  ) {
    const now = new Date();
    const record: DeliveryRequestDoc = {
      customerId: customer.id,
      uid,
      status: 'PENDING',
      recipientName: dto.recipientName.trim(),
      recipientPhone: dto.recipientPhone.trim(),
      recipientCity: dto.recipientCity?.trim() ?? null,
      recipientAddress: dto.recipientAddress?.trim() ?? null,
      description: dto.description.trim(),
      quantity: dto.quantity ?? 1,
      weightKg: dto.weightKg ?? null,
      pickupCity: dto.pickupCity?.trim() ?? null,
      pickupAddress: dto.pickupAddress?.trim() ?? null,
      pickupRequested: dto.pickupRequested ?? false,
      preferredDate: dto.preferredDate ?? null,
      notes: dto.notes?.trim() ?? null,
      quotedPrice: null,
      quotedCurrency: null,
      reply: null,
      shipmentId: null,
      createdAt: now,
      updatedAt: now,
    };

    const id = newId();
    if (!this.firestore.ready) {
      const stored = { ...record, id } as DeliveryRequestDoc & { id: string };
      this.demoRequests.set(id, stored);
      return stored;
    }

    await this.db
      .collection(COLLECTIONS.deliveryRequests)
      .doc(id)
      .set({ ...toPlain(record), id });

    return { id, ...record };
  }

  /** Demandes du client connecté, les plus récentes d'abord. */
  async listOwnRequests(uid: string) {
    if (!this.firestore.ready) {
      return [...this.demoRequests.values()]
        .filter((row) => row.uid === uid)
        .map((row) => ({ ...row }))
        .sort((a, b) => time(b.createdAt) - time(a.createdAt));
    }

    const rows = await readAll<DeliveryRequestDoc>(
      this.db,
      COLLECTIONS.deliveryRequests,
    );
    return rows
      .filter((row) => row.uid === uid)
      .sort((a, b) => time(b.createdAt) - time(a.createdAt));
  }

  /** File d'attente de l'agence (demandes de tous les clients). */
  async listRequests(params: {
    status?: string;
    search?: string;
    country?: string;
  }) {
    if (!this.firestore.ready) {
      const needle = (params.search ?? '').trim().toLowerCase();
      return [...this.demoRequests.values()]
        .filter((row) => !params.status || row.status === params.status)
        .filter(
          (row) =>
            !needle ||
            row.recipientName.toLowerCase().includes(needle) ||
            row.description.toLowerCase().includes(needle),
        )
        .map((row) => ({ ...row, customer: null }))
        .sort((a, b) => time(b.createdAt) - time(a.createdAt));
    }

    const rows = await readAll<DeliveryRequestDoc & { id: string }>(
      this.db,
      COLLECTIONS.deliveryRequests,
    );
    const customers = await readAll<CustomerAccountDoc & { id: string }>(
      this.db,
      COLLECTIONS.customers,
    );
    const byId = new Map(customers.map((customer) => [customer.id, customer]));

    let items = rows.map((row) => {
      const owner = byId.get(row.customerId);
      return {
        ...row,
        customer: owner
          ? {
              id: owner.id,
              fullName: owner.fullName,
              phone: owner.phone,
              email: owner.email,
              city: owner.city,
              country: owner.country,
            }
          : null,
      };
    });

    if (params.status) {
      items = items.filter((item) => item.status === params.status);
    }
    if (params.country) {
      const code = params.country.toUpperCase();
      items = items.filter((item) => item.customer?.country === code);
    }
    if (params.search) {
      const needle = params.search.trim().toLowerCase();
      items = items.filter(
        (item) =>
          item.recipientName.toLowerCase().includes(needle) ||
          item.description.toLowerCase().includes(needle) ||
          (item.customer?.fullName ?? '').toLowerCase().includes(needle) ||
          (item.customer?.phone ?? '').includes(needle),
      );
    }

    return items.sort((a, b) => time(b.createdAt) - time(a.createdAt));
  }

  async updateRequest(
    id: string,
    dto: UpdateDeliveryRequestDto,
    actor?: { memberId?: string | null; fullName?: string | null } | null,
  ) {
    if (!this.firestore.ready) {
      const demo = this.demoRequests.get(id);
      if (!demo) throw new NotFoundException(`Demande ${id} introuvable`);
      if (dto.quotedPrice !== undefined && dto.quotedPrice !== null) {
        if (dto.quotedPrice <= 0) {
          throw new BadRequestException('Le devis doit être supérieur à zéro.');
        }
        if (!dto.quotedCurrency) {
          throw new BadRequestException(
            'Précisez la devise du devis (XAF et XOF ne sont pas interchangeables).',
          );
        }
      }
      const updated = { ...demo, ...dto, updatedAt: new Date() };
      this.demoRequests.set(id, updated);
      return updated;
    }

    const existing = await readOne<DeliveryRequestDoc>(
      this.db,
      COLLECTIONS.deliveryRequests,
      id,
    );
    if (!existing) {
      throw new NotFoundException(`Demande ${id} introuvable`);
    }

    if (dto.quotedPrice !== undefined && dto.quotedPrice !== null) {
      if (dto.quotedPrice <= 0) {
        throw new BadRequestException('Le devis doit être supérieur à zéro.');
      }
      if (!dto.quotedCurrency) {
        throw new BadRequestException(
          'Précisez la devise du devis (XAF et XOF ne sont pas interchangeables).',
        );
      }
    }

    await patchOne(this.db, COLLECTIONS.deliveryRequests, id, {
      ...dto,
      updatedAt: new Date(),
    });

    this.logger.log(
      `Demande ${id} mise à jour${actor?.fullName ? ` par ${actor.fullName}` : ''}`,
    );

    return readOne<DeliveryRequestDoc>(
      this.db,
      COLLECTIONS.deliveryRequests,
      id,
    );
  }
}

const time = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') return new Date(value).getTime();
  if (value && typeof value === 'object' && 'seconds' in value) {
    return Number((value as { seconds: number }).seconds) * 1000;
  }
  return 0;
};
