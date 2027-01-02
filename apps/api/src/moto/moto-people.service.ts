import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { brandShort } from '../common/brand.js';
import { publicSiteUrl } from '../common/public-site.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirebaseAccountsService } from '../firebase/firebase-accounts.service.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { newId } from '../firebase/firestore.utils.js';
import { composeMail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { generatePassword } from '../users/users.service.js';
import type { MerchantDto, MerchantEditDto, RiderDto, RiderEditDto } from './moto.dto.js';
import { MotoStore } from './moto.store.js';
import type { Merchant, Rider } from './moto.types.js';

type Kind = 'rider' | 'merchant';
type Access = { uid: string; password: string | null };

const SPACE: Record<Kind, { path: string; title: string; text: string }> = {
  rider: {
    path: '/motard',
    title: 'Votre espace motard',
    text: 'Votre espace motard est ouvert : vous y verrez vos courses, vos trajets et vos gains.',
  },
  merchant: {
    path: '/partenaire',
    title: 'Votre espace e-commerçant',
    text: 'Votre espace est ouvert : vous y suivrez votre stock, vos livraisons du jour et vos recettes.',
  },
};

/**
 * Motards et e-commerçants.
 *
 * Ce ne sont pas des membres du personnel : leur compte n'ouvre que leur
 * propre espace, retrouvé par l'identifiant signé de la connexion. Seul un
 * super administrateur les ajoute.
 */
@Injectable()
export class MotoPeopleService {
  private readonly logger = new Logger('MotoPeople');

  constructor(
    private readonly store: MotoStore,
    private readonly accounts: FirebaseAccountsService,
    private readonly mailer: MailerService,
    private readonly firestore: FirestoreService,
  ) {}

  // --- Motards --------------------------------------------------------------

  async riders(): Promise<Rider[]> {
    return (await this.store.riders.list()).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  }

  async rider(id: string): Promise<Rider> {
    const rider = await this.store.riders.get(id);
    if (!rider) throw new NotFoundException('Ce motard n’existe plus.');
    return rider;
  }

  async addRider(dto: RiderDto) {
    const email = dto.email.trim().toLowerCase();
    await this.assertFree('rider', email);
    const access = await this.open('rider', email, dto.name.trim());
    const now = new Date();
    const rider: Rider = {
      id: newId(),
      uid: access?.uid ?? null,
      name: dto.name.trim(),
      phone: dto.phone.trim(),
      email,
      plate: dto.plate?.trim() || null,
      zoneId: dto.zoneId || null,
      percent: dto.percent ?? null,
      active: true,
      available: false,
      position: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.riders.put(rider.id, rider);
    return { ...rider, initialPassword: access?.password ?? null, accountCreated: Boolean(access) };
  }

  async editRider(id: string, dto: RiderEditDto): Promise<Rider> {
    const rider = await this.rider(id);
    await this.store.riders.put(id, {
      ...defined(dto),
      // Un motard bloqué n'apparaît plus comme disponible.
      ...(dto.active === false ? { available: false } : {}),
      updatedAt: new Date(),
    });
    return { ...rider, ...(await this.rider(id)) };
  }

  async setAvailable(id: string, available: boolean): Promise<void> {
    await this.store.riders.put(id, { available, updatedAt: new Date() });
  }

  // --- E-commerçants --------------------------------------------------------

  async merchants(): Promise<Merchant[]> {
    return (await this.store.merchants.list()).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  }

  async merchant(id: string): Promise<Merchant> {
    const merchant = await this.store.merchants.get(id);
    if (!merchant) throw new NotFoundException('Cet e-commerçant n’existe plus.');
    return merchant;
  }

  async addMerchant(dto: MerchantDto) {
    const email = dto.email.trim().toLowerCase();
    await this.assertFree('merchant', email);
    const access = await this.open('merchant', email, dto.contactName.trim());
    const now = new Date();
    const merchant: Merchant = {
      id: newId(),
      uid: access?.uid ?? null,
      name: dto.name.trim(),
      contactName: dto.contactName.trim(),
      phone: dto.phone.trim(),
      email,
      country: dto.country?.trim() || null,
      city: dto.city?.trim() || null,
      zoneId: dto.zoneId || null,
      flatFee: dto.flatFee ?? null,
      feePayer: dto.feePayer ?? 'MERCHANT',
      closing: dto.closing ?? false,
      closingFee: dto.closingFee ?? 0,
      note: dto.note?.trim() || null,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.merchants.put(merchant.id, merchant);
    return { ...merchant, initialPassword: access?.password ?? null, accountCreated: Boolean(access) };
  }

  async editMerchant(id: string, dto: MerchantEditDto): Promise<Merchant> {
    await this.merchant(id);
    await this.store.merchants.put(id, { ...defined(dto), updatedAt: new Date() });
    return this.merchant(id);
  }

  // --- Accès ----------------------------------------------------------------

  /** Nouveau mot de passe, montré une seule fois et envoyé par e-mail. */
  async renew(kind: Kind, id: string) {
    const person = kind === 'rider' ? await this.rider(id) : await this.merchant(id);
    const name = 'contactName' in person ? person.contactName : person.name;
    const access = await this.open(kind, person.email, name);
    if (!access) throw new ServiceUnavailableException('L’accès n’a pas pu être créé. Réessayez dans un instant.');
    await this.store[kind === 'rider' ? 'riders' : 'merchants'].put(id, { uid: access.uid, updatedAt: new Date() });
    return { email: person.email, initialPassword: access.password };
  }

  async remove(kind: Kind, id: string): Promise<{ removed: true }> {
    const person = kind === 'rider' ? await this.rider(id) : await this.merchant(id);
    const due = await this.store.rides.where(kind === 'rider' ? 'riderDue' : 'merchantDue', ['==', id]);
    if (due.length > 0) {
      throw new ConflictException(`${person.name} a encore ${due.length} livraison(s) à régler : faites d’abord la clôture, ou bloquez son accès.`);
    }
    const open =
      kind === 'rider'
        ? await this.store.rides.where('riderOpen', ['==', id])
        : (await this.store.rides.where('open', ['==', true])).filter((ride) => ride.merchantId === id);
    if (open.length > 0) {
      throw new ConflictException(`${person.name} a encore ${open.length} course(s) en cours.`);
    }
    await this.store[kind === 'rider' ? 'riders' : 'merchants'].remove(id);
    return { removed: true };
  }

  /** Espaces ouverts à cette connexion. */
  async spacesOf(uid: string): Promise<{ rider: Rider | null; merchant: Merchant | null }> {
    const [riders, merchants] = await Promise.all([
      this.store.riders.where('uid', ['==', uid]),
      this.store.merchants.where('uid', ['==', uid]),
    ]);
    return { rider: riders[0] ?? null, merchant: merchants[0] ?? null };
  }

  async riderOf(uid: string): Promise<Rider> {
    return this.usable((await this.spacesOf(uid)).rider, 'motard');
  }

  async merchantOf(uid: string): Promise<Merchant> {
    return this.usable((await this.spacesOf(uid)).merchant, 'e-commerçant');
  }

  private usable<T extends { active: boolean }>(person: T | null, label: string): T {
    if (!person) throw new ForbiddenException(`Ce compte n’a pas d’espace ${label}.`);
    if (!person.active) throw new ForbiddenException('Cet accès est suspendu. Contactez le service de livraison.');
    return person;
  }

  private async assertFree(kind: Kind, email: string): Promise<void> {
    const known = await this.store[kind === 'rider' ? 'riders' : 'merchants'].where('email', ['==', email]);
    if (known.length > 0) throw new ConflictException(`Cette adresse e-mail est déjà celle de ${known[0].name}.`);
  }

  /**
   * Ouvre la connexion. Une adresse déjà utilisée est rattachée, et son mot de
   * passe remplacé : rien ne prouve que la personne qui l'a créé est la bonne.
   * Sauf pour un collègue, qui garde le sien.
   */
  private async open(kind: Kind, email: string, name: string): Promise<Access | null> {
    if (!this.accounts.ready) return null;
    try {
      const password = generatePassword();
      const created = await this.accounts.createAccount({ email, password, displayName: name });
      let uid: string | null = created.uid;
      if (!created.created) {
        uid = await this.accounts.findUidByEmail(email);
        if (!uid) return null;
        if (await this.isStaff(uid)) {
          this.announce(kind, email, name, null);
          return { uid, password: null };
        }
        await this.accounts.setPassword(uid, password);
      }
      this.announce(kind, email, name, password);
      return { uid, password };
    } catch (error) {
      this.logger.warn(`Accès non créé : ${error instanceof Error ? error.message : 'erreur'}`);
      return null;
    }
  }

  private async isStaff(uid: string): Promise<boolean> {
    if (!this.firestore.ready) return false;
    const found = await this.firestore.client.collection(COLLECTIONS.users).where('uid', '==', uid).limit(1).get();
    return !found.empty;
  }

  private announce(kind: Kind, email: string, name: string, password: string | null): void {
    const space = SPACE[kind];
    void this.mailer.send({
      to: email,
      ...composeMail({
        subject: `${space.title} ${brandShort()}`,
        title: space.title,
        to: name,
        paragraphs: [space.text],
        rows: [
          { label: 'Adresse e-mail', value: email },
          { label: 'Mot de passe', value: password ?? 'celui que vous utilisez déjà' },
        ],
        button: { label: 'Ouvrir mon espace', href: `${publicSiteUrl()}${space.path}` },
        footnote: 'Gardez ce mot de passe pour vous. Vous pouvez le remplacer avec « Mot de passe oublié » sur la page de connexion.',
      }),
      category: 'account',
      // Un mot de passe ne s'écrit jamais en base, même en attente d'envoi.
      retry: false,
    });
  }
}

/** Champs réellement envoyés ; un texte vide efface la valeur. */
function defined(dto: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() || null : value]),
  );
}
