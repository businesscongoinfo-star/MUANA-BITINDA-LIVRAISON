import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  generateVAPIDKeys,
  sendNotification,
  type PushSubscription,
  type RequestOptions,
} from 'web-push';
import {
  effectivePermissions,
  type Permission,
} from '../common/permissions.js';
import { documentStore } from '../common/document-store.js';
import { publicSiteUrl } from '../common/public-site.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { readOne } from '../firebase/firestore.utils.js';
import { mailLocale, type MailLocale } from './mail-layout.js';
import {
  FINAL_STEPS,
  parcelAlert,
  parcelFollowedAlert,
  type PushAlert,
} from './push-texts.js';

/** Un téléphone qui accepte les alertes. */
export type PushDevice = {
  id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  locale: MailLocale;
  /** Compte connecté qui a activé les alertes ; `null` pour un simple suivi. */
  uid: string | null;
  /** Fiche du personnel, quand ce compte en a une. */
  memberId: string | null;
  staff: boolean;
  /** Numéros suivis sans compte, depuis la page de suivi. */
  parcels: string[];
  createdAt: Date;
  updatedAt: Date;
};

type Keys = { id: string; publicKey: string; privateKey: string };
type Member = {
  id: string;
  role?: string;
  permissions?: string[] | null;
  isActive?: boolean;
  countries?: string[] | null;
  country?: string | null;
  motoAreas?: { countries: string[]; zoneIds: string[] } | null;
};

/** Ce que la confirmation d'activation a donné. */
export type PushOutcome = { active: boolean; delivered: boolean };

/**
 * Services d'envoi des navigateurs.
 *
 * L'adresse vient du téléphone et le serveur l'appelle : sans cette liste,
 * n'importe qui lui ferait joindre l'adresse de son choix.
 */
const PUSH_HOSTS =
  /^(?:fcm\.googleapis\.com|jmt17\.google\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/;

const KEYS_DOC = 'push';
const MAX_PARCELS = 20;
const MAX_FOLLOWERS = 50;
/** Un téléphone éteint reçoit encore l'alerte le lendemain, pas la semaine d'après. */
const TTL_SECONDS = 24 * 3600;

const deviceId = (endpoint: string) =>
  createHash('sha256').update(endpoint).digest('hex');
const normal = (tracking: string) => tracking.trim().toUpperCase();

/**
 * Alertes sur téléphone (Web Push).
 *
 * Elles doublent l'e-mail et le SMS sans les remplacer : un téléphone peut les
 * refuser ou les perdre. Aucune n'échoue donc vers l'appelant.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private keys: Promise<Keys> | null = null;

  constructor(private readonly firestore: FirestoreService) {}

  // --- Abonnement ---------------------------------------------------------

  async publicKey(): Promise<string> {
    return (await this.vapid()).publicKey;
  }

  /** Lie ce téléphone au compte connecté. Un téléphone n'a qu'un compte à la fois. */
  async linkAccount(
    subscription: PushSubscription,
    locale: string | undefined,
    owner: { uid: string; memberId: string | null },
    confirmation: PushAlert,
  ): Promise<PushOutcome> {
    const device = await this.save(subscription, locale, () => ({
      uid: owner.uid,
      memberId: owner.memberId,
      staff: owner.memberId !== null,
    }));
    return this.confirm(device, confirmation);
  }

  async follow(
    subscription: PushSubscription,
    locale: string | undefined,
    trackingNumber: string,
    confirmation?: PushAlert,
  ): Promise<PushOutcome> {
    const tracking = normal(trackingNumber);
    const followers = await this.where('parcels', 'array-contains', tracking);
    const id = deviceId(subscription.endpoint);
    if (
      followers.length >= MAX_FOLLOWERS &&
      !followers.some((item) => item.id === id)
    ) {
      throw new BadRequestException(
        'Trop de téléphones suivent déjà ce colis.',
      );
    }
    const device = await this.save(subscription, locale, (known) => ({
      // Au-delà du plafond, le plus ancien suivi laisse sa place.
      parcels: [
        ...(known?.parcels ?? []).filter((item) => item !== tracking),
        tracking,
      ].slice(-MAX_PARCELS),
    }));
    return this.confirm(device, confirmation ?? parcelFollowedAlert(tracking));
  }

  /** L'adresse d'envoi est un secret du navigateur : la connaître suffit. */
  async unlinkAccount(endpoint: string): Promise<{ active: false }> {
    await this.release(deviceId(endpoint), {
      uid: null,
      memberId: null,
      staff: false,
    });
    return { active: false };
  }

  async unfollow(
    endpoint: string,
    trackingNumber: string,
  ): Promise<{ active: false }> {
    const id = deviceId(endpoint);
    const device = await this.store.get(id);
    if (device) {
      await this.release(id, {
        parcels: device.parcels.filter(
          (item) => item !== normal(trackingNumber),
        ),
      });
    }
    return { active: false };
  }

  async follows(endpoint: string, trackingNumber: string): Promise<boolean> {
    const device = await this.store.get(deviceId(endpoint));
    return device?.parcels.includes(normal(trackingNumber)) ?? false;
  }

  async linkedTo(endpoint: string, uid: string): Promise<boolean> {
    const device = await this.store.get(deviceId(endpoint));
    if (!device?.uid) return false;
    if (device.uid === uid) return true;
    // Téléphone partagé : le compte précédent ne doit plus y recevoir ses nouvelles.
    await this.unlinkAccount(endpoint);
    return false;
  }

  async test(
    endpoint: string,
    uid: string,
    alert: PushAlert,
  ): Promise<PushOutcome> {
    const device = await this.store.get(deviceId(endpoint));
    if (!device || device.uid !== uid) {
      throw new NotFoundException(
        'Les alertes ne sont pas activées sur cet appareil.',
      );
    }
    return this.confirm(device, alert);
  }

  /** Le navigateur a changé d'adresse d'envoi : les suivis restent. */
  async rotate(
    previous: string,
    subscription: PushSubscription,
  ): Promise<{ active: boolean }> {
    const old = await this.store.get(deviceId(previous));
    if (!old) return { active: false };
    await this.save(subscription, old.locale, () => ({
      uid: old.uid,
      memberId: old.memberId,
      staff: old.staff,
      parcels: old.parcels,
    }));
    if (previous !== subscription.endpoint) await this.store.remove(old.id);
    return { active: true };
  }

  /** Compte supprimé : plus aucun de ses téléphones n'est gardé. */
  async forgetUser(uid: string): Promise<void> {
    for (const device of await this.where('uid', '==', uid))
      await this.store.remove(device.id);
  }

  // --- Envoi --------------------------------------------------------------

  /** Étape d'un colis : ceux qui le suivent, l'expéditeur et le destinataire. */
  async parcel(
    shipment: {
      trackingNumber: string;
      recipientId?: string | null;
      senderId?: string | null;
    },
    step: string,
  ): Promise<void> {
    await this.guard(`colis ${shipment.trackingNumber}`, async () => {
      const alert = parcelAlert(shipment.trackingNumber, step);
      if (!alert) return;
      const tracking = normal(shipment.trackingNumber);
      // La page de suivi n'annonce pas les incidents : on ne les dit qu'aux comptes.
      const followers =
        step === 'INCIDENT'
          ? []
          : await this.where('parcels', 'array-contains', tracking);
      await this.deliver(
        [
          ...followers,
          ...(await this.devicesOfCustomers([
            shipment.recipientId,
            shipment.senderId,
          ])),
        ],
        alert,
      );
      if (!FINAL_STEPS.has(step)) return;
      for (const device of followers) {
        await this.release(device.id, {
          parcels: device.parcels.filter((item) => item !== tracking),
        });
      }
    });
  }

  /** Téléphones qui suivent une référence sans compte (course à moto). */
  async toFollowers(reference: string, alert: PushAlert): Promise<void> {
    await this.guard(alert.tag, async () =>
      this.deliver(await this.where('parcels', 'array-contains', normal(reference)), alert),
    );
  }

  async toUsers(
    uids: (string | null | undefined)[],
    alert: PushAlert,
  ): Promise<void> {
    await this.guard(alert.tag, async () =>
      this.deliver(await this.devicesOfUsers(uids), alert),
    );
  }

  /** Commande passée sans la rattacher : le compte client de même adresse. */
  async toCustomerEmail(
    email: string | null | undefined,
    alert: PushAlert,
  ): Promise<void> {
    const address = email?.trim().toLowerCase();
    if (!address || !this.firestore.ready) return;
    await this.guard(alert.tag, async () => {
      const customers = await this.customers()
        .where('email', '==', address)
        .get();
      const uids = customers.docs.map(
        (doc) => (doc.data() as { uid?: string | null }).uid,
      );
      await this.deliver(await this.devicesOfUsers(uids), alert);
    });
  }

  async toMembers(memberIds: string[], alert: PushAlert): Promise<void> {
    await this.guard(alert.tag, async () => {
      const found = await Promise.all(
        [...new Set(memberIds)].map((id) => this.where('memberId', '==', id)),
      );
      await this.deliver(await this.activeStaff(found.flat()), alert);
    });
  }

  /** Membres de l'équipe qui ont ce droit : les autres ne pourraient rien faire. */
  async toTeam(permission: Permission, alert: PushAlert, concerned?: (member: Member) => boolean): Promise<void> {
    await this.guard(alert.tag, async () => {
      await this.deliver(
        await this.activeStaff(
          await this.where('staff', '==', true),
          permission,
          concerned,
        ),
        alert,
      );
    });
  }

  // --- Interne ------------------------------------------------------------

  private get store() {
    return documentStore<PushDevice>(
      COLLECTIONS.pushSubscriptions,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  private customers() {
    return this.firestore.client.collection(COLLECTIONS.customers);
  }

  private async where(
    field: 'uid' | 'memberId' | 'staff' | 'parcels',
    operator: '==' | 'array-contains',
    wanted: string | boolean,
  ): Promise<PushDevice[]> {
    if (!this.firestore.ready) {
      return (await this.store.list()).filter((device) => {
        const value = device[field];
        return Array.isArray(value)
          ? value.includes(wanted as string)
          : value === wanted;
      });
    }
    const found = await this.firestore.client
      .collection(COLLECTIONS.pushSubscriptions)
      .where(field, operator, wanted)
      .get();
    return found.docs.map((doc) => ({
      ...(doc.data() as PushDevice),
      id: doc.id,
    }));
  }

  private async devicesOfUsers(
    uids: (string | null | undefined)[],
  ): Promise<PushDevice[]> {
    const wanted = [...new Set(uids)].filter((uid): uid is string =>
      Boolean(uid),
    );
    return (
      await Promise.all(wanted.map((uid) => this.where('uid', '==', uid)))
    ).flat();
  }

  private async devicesOfCustomers(
    ids: (string | null | undefined)[],
  ): Promise<PushDevice[]> {
    if (!this.firestore.ready) return [];
    const wanted = [...new Set(ids)].filter((id): id is string => Boolean(id));
    const customers = await Promise.all(
      wanted.map((id) =>
        readOne<{ uid?: string | null }>(
          this.firestore.client,
          COLLECTIONS.customers,
          id,
        ),
      ),
    );
    return this.devicesOfUsers(customers.map((customer) => customer?.uid));
  }

  /** La fiche est relue à chaque envoi : un départ coupe les alertes aussitôt. */
  private async activeStaff(
    devices: PushDevice[],
    permission?: Permission,
    concerned?: (member: Member) => boolean,
  ): Promise<PushDevice[]> {
    if (!this.firestore.ready) return devices;
    const ids = [...new Set(devices.map((device) => device.memberId))].filter(
      (id): id is string => Boolean(id),
    );
    const members = await Promise.all(
      ids.map((id) =>
        readOne<Member>(this.firestore.client, COLLECTIONS.users, id),
      ),
    );
    const allowed = new Set(
      ids.filter((_, index) => {
        const member = members[index];
        return (
          member &&
          member.isActive !== false &&
          (!concerned || concerned(member)) &&
          (!permission ||
            effectivePermissions(
              member.role as never,
              member.permissions ?? [],
            ).includes(permission))
        );
      }),
    );
    return devices.filter(
      (device) => device.memberId && allowed.has(device.memberId),
    );
  }

  /** Crée ou met à jour le téléphone sans perdre ce qu'il suivait déjà. */
  private async save(
    subscription: PushSubscription,
    locale: string | undefined,
    change: (known: PushDevice | undefined) => Partial<PushDevice>,
  ): Promise<PushDevice> {
    checkSubscription(subscription);
    const id = deviceId(subscription.endpoint);
    return this.store.transact([id], (docs) => {
      const known = docs.get(id);
      const device: PushDevice = {
        id,
        uid: null,
        memberId: null,
        staff: false,
        parcels: [],
        createdAt: new Date(),
        ...known,
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
        locale: mailLocale(locale),
        updatedAt: new Date(),
        ...change(known),
      };
      return { writes: new Map([[id, { ...device }]]), result: device };
    });
  }

  /** Retire un lien ; un téléphone qui n'attend plus rien est effacé. */
  private async release(
    id: string,
    change: Partial<PushDevice>,
  ): Promise<void> {
    const idle = await this.store.transact([id], (docs) => {
      const known = docs.get(id);
      if (!known) return { writes: new Map(), result: false };
      const next = { ...known, ...change };
      return {
        writes: new Map([[id, { ...change, updatedAt: new Date() }]]),
        result: !next.uid && next.parcels.length === 0,
      };
    });
    if (idle) await this.store.remove(id);
  }

  private async confirm(
    device: PushDevice,
    alert: PushAlert,
  ): Promise<PushOutcome> {
    const status = await this.send(device, alert);
    return { active: status !== 'gone', delivered: status === 'sent' };
  }

  private async deliver(
    devices: PushDevice[],
    alert: PushAlert,
  ): Promise<void> {
    const unique = new Map(devices.map((device) => [device.id, device]));
    await Promise.all(
      [...unique.values()].map((device) => this.send(device, alert)),
    );
  }

  private async send(
    device: PushDevice,
    alert: PushAlert,
  ): Promise<'sent' | 'gone' | 'failed'> {
    try {
      const { publicKey, privateKey } = await this.vapid();
      const payload = JSON.stringify({
        ...alert.text[device.locale],
        url: alert.url,
        tag: alert.tag,
        lang: device.locale,
      });
      await this.transport(
        { endpoint: device.endpoint, keys: device.keys },
        payload,
        {
          vapidDetails: { subject: publicSiteUrl(), publicKey, privateKey },
          TTL: TTL_SECONDS,
          urgency: 'high',
          timeout: 10_000,
        },
      );
      return 'sent';
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      // Site désinstallé ou autorisation retirée : l'adresse ne servira plus.
      if (status === 404 || status === 410) {
        await this.store.remove(device.id).catch(() => undefined);
        return 'gone';
      }
      this.logger.warn(
        `Alerte non remise (${status ?? (error instanceof Error ? error.message : 'réseau')}).`,
      );
      return 'failed';
    }
  }

  /** Point de sortie réseau, isolé pour les tests. */
  protected transport(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<unknown> {
    return sendNotification(subscription, payload, options);
  }

  /**
   * Clés du site, créées une seule fois puis gardées en base.
   *
   * Les changer couperait tous les téléphones déjà abonnés ; la transaction
   * évite que deux serveurs en créent chacun une paire au même moment.
   */
  private vapid(): Promise<Keys> {
    this.keys ??= documentStore<Keys>(
      COLLECTIONS.meta,
      this.firestore.ready,
      () => this.firestore.client,
    )
      .transact([KEYS_DOC], (docs) => {
        const known = docs.get(KEYS_DOC);
        if (known?.publicKey && known.privateKey)
          return { writes: new Map(), result: known };
        const created = {
          id: KEYS_DOC,
          ...generateVAPIDKeys(),
          createdAt: new Date(),
        };
        return { writes: new Map([[KEYS_DOC, created]]), result: created };
      })
      .catch((error: unknown) => {
        // Base momentanément injoignable : on réessaiera au prochain appel.
        this.keys = null;
        throw error;
      });
    return this.keys;
  }

  private async guard(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `Alerte ${what} non envoyée : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function checkSubscription({ endpoint, keys }: PushSubscription): void {
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null;
  if (
    url?.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    !PUSH_HOSTS.test(url.hostname)
  ) {
    throw new BadRequestException(
      'Ce navigateur ne permet pas les alertes. Essayez avec Chrome, Firefox, Edge ou Safari.',
    );
  }
  if (
    Buffer.from(keys.p256dh, 'base64url').length !== 65 ||
    Buffer.from(keys.auth, 'base64url').length !== 16
  ) {
    throw new BadRequestException('Abonnement aux alertes invalide.');
  }
}
