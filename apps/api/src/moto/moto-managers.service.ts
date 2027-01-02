import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { brandShort } from '../common/brand.js';
import { documentStore } from '../common/document-store.js';
import { Role } from '../common/enums.js';
import { effectivePermissions } from '../common/permissions.js';
import { publicSiteUrl } from '../common/public-site.js';
import type { RequestUser } from '../firebase/auth.guard.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { composeMail } from '../notifications/mail-layout.js';
import { MailerService } from '../notifications/mailer.service.js';
import { UsersService } from '../users/users.service.js';
import { MotoSettingsService } from './moto-settings.service.js';
import type { ManagerAreasDto, ManagerDto } from './moto.dto.js';
import { MotoStore } from './moto.store.js';
import type { Zone } from './moto.types.js';
import { localDay } from './pricing.js';

/** Pays entiers, ou villes précises, confiés à un responsable. */
export type MotoAreas = { countries: string[]; zoneIds: string[] };
/** Villes qu'une personne peut voir ; `null` : toutes. */
export type Scope = Set<string> | null;

type Member = {
  id: string;
  uid?: string | null;
  email?: string | null;
  fullName?: string | null;
  phone?: string | null;
  role?: string | null;
  permissions?: string[] | null;
  countries?: string[] | null;
  country?: string | null;
  isActive?: boolean | null;
  motoAreas?: MotoAreas | null;
};
/** Fiche lue en base (`country`) ou portée par la requête (`adminCountry`). */
type Holder = Pick<Member, 'role' | 'countries' | 'country' | 'motoAreas'> & { adminCountry?: string | null };

const PERMISSION = 'moto.manage';
const DIRECTION: string[] = [Role.SUPER_ADMIN, Role.ADMIN];

/**
 * Périmètre d'un membre, dans l'ordre : la direction voit tout ; une nomination
 * fait foi ; sinon les pays de travail de la fiche. Un responsable moto sans
 * rien de tout cela ne voit rien, plutôt que tout.
 */
export function scopeOf(member: Holder, zones: Pick<Zone, 'id' | 'country'>[]): Scope {
  if (DIRECTION.includes(member.role ?? '')) return null;
  const areas = areasOf(member);
  if (areas) {
    return new Set(
      zones
        .filter((zone) => areas.zoneIds.includes(zone.id) || (zone.country && areas.countries.includes(zone.country)))
        .map((zone) => zone.id),
    );
  }
  return member.role === Role.MOTO_MANAGER ? new Set() : null;
}

function areasOf({ motoAreas, countries, country, adminCountry = country }: Holder): MotoAreas | null {
  if (motoAreas && motoAreas.countries.length + motoAreas.zoneIds.length > 0) return motoAreas;
  const own = adminCountry ? [adminCountry] : (countries ?? []);
  return own.length > 0 ? { countries: own, zoneIds: [] } : null;
}

/**
 * Responsables de la livraison à moto, par pays ou par ville.
 *
 * Seul un super administrateur les nomme. Une nomination s'écrit sur la fiche
 * du membre : la retirer coupe ses droits à la requête suivante.
 */
@Injectable()
export class MotoManagersService {
  constructor(
    private readonly firestore: FirestoreService,
    private readonly users: UsersService,
    private readonly settings: MotoSettingsService,
    private readonly store: MotoStore,
    private readonly mailer: MailerService,
  ) {}

  /** Villes ouvertes à ce membre, resserrées au pays demandé par l'écran. */
  async scope(user: RequestUser, country?: string): Promise<Scope> {
    const { zones } = await this.settings.read();
    const scope = scopeOf(user, zones);
    if (!country) return scope;
    return new Set(zones.filter((zone) => zone.country === country && (!scope || scope.has(zone.id))).map((zone) => zone.id));
  }

  /** Responsables en poste, chacun avec son périmètre. */
  async list() {
    return (await this.members.list()).filter(appointed).map(present).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Membres que l'on peut nommer : le personnel, hors direction, qui n'a pas encore de périmètre. */
  async candidates() {
    return (await this.members.list())
      .filter((member) => !appointed(member) && !DIRECTION.includes(member.role ?? ''))
      .filter((member) => member.isActive !== false || member.role === Role.MOTO_MANAGER)
      .map(({ id, fullName, email, role, isActive }) => ({ id, name: fullName || email || '', email: email ?? '', role: role ?? Role.AGENT, active: isActive !== false }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Responsables à prévenir pour une course de cette ville. */
  async covering(zoneId: string): Promise<{ uid: string | null; email: string | null }[]> {
    const { zones } = await this.settings.read();
    return (await this.members.list())
      .filter((member) => appointed(member) && scopeOf(member, zones)?.has(zoneId))
      .map(({ uid, email }) => ({ uid: uid ?? null, email: email ?? null }));
  }

  async appoint(dto: ManagerDto) {
    const areas = await this.areas(dto);
    if (!dto.memberId) {
      if (!dto.fullName || !dto.email) throw new BadRequestException('Indiquez le nom et l’adresse e-mail de la personne.');
      const email = dto.email.trim().toLowerCase();
      if ((await this.members.list()).some((member) => member.email?.toLowerCase() === email)) {
        throw new ConflictException('Cette personne est déjà dans l’équipe : choisissez-la dans la liste.');
      }
      const created = await this.users.create({
        email,
        fullName: dto.fullName.trim(),
        phone: dto.phone?.trim() || undefined,
        role: Role.MOTO_MANAGER,
        countries: areas.home,
      });
      await this.members.put(created.id, { motoAreas: areas.value });
      const member = await this.member(created.id);
      void this.announce(member, areas.label);
      return {
        ...present(member),
        initialPassword: 'initialPassword' in created ? (created.initialPassword as string) : null,
        accountCreated: 'accountCreated' in created && Boolean(created.accountCreated),
      };
    }

    const member = await this.member(dto.memberId);
    if (DIRECTION.includes(member.role ?? '')) {
      throw new BadRequestException('Cette personne dirige déjà tous les pays : aucune nomination n’est nécessaire.');
    }
    const dedicated = member.role === Role.MOTO_MANAGER;
    if (member.isActive === false && !dedicated) {
      throw new BadRequestException('L’accès de cette personne est suspendu. Réactivez-la d’abord dans l’équipe.');
    }
    const has = effectivePermissions(member.role as Role, member.permissions ?? []).includes(PERMISSION);
    await this.members.put(member.id, {
      motoAreas: areas.value,
      ...(has ? {} : { permissions: [...(member.permissions ?? []), PERMISSION] }),
      ...(dedicated ? { countries: areas.home, isActive: true } : {}),
      updatedAt: new Date(),
    });
    const named = await this.member(member.id);
    void this.announce(named, areas.label);
    return { ...present(named), initialPassword: null, accountCreated: false };
  }

  async change(id: string, dto: ManagerAreasDto) {
    const member = await this.appointee(id);
    const areas = await this.areas(dto);
    await this.members.put(id, {
      motoAreas: areas.value,
      ...(member.role === Role.MOTO_MANAGER ? { countries: areas.home } : {}),
      updatedAt: new Date(),
    });
    return present(await this.member(id));
  }

  async renew(id: string) {
    await this.appointee(id);
    return this.users.renewAccess(id);
  }

  /**
   * Fin de mission. Qui n'était là que pour la livraison à moto perd son accès ;
   * un collègue garde son métier, sans la livraison si elle lui avait été
   * ajoutée.
   */
  async withdraw(id: string): Promise<{ removed: true }> {
    const member = await this.appointee(id);
    await this.members.put(id, {
      motoAreas: null,
      ...(member.role === Role.MOTO_MANAGER
        ? { countries: [], isActive: false }
        : { permissions: (member.permissions ?? []).filter((permission) => permission !== PERMISSION) }),
      updatedAt: new Date(),
    });
    return { removed: true };
  }

  /** Pays du service : leurs villes, leurs responsables et leur activité du jour. */
  async network(scope: Scope) {
    const today = localDay();
    const [{ zones, countries }, managers, riders, merchants, day, open] = await Promise.all([
      this.settings.read(),
      this.list(),
      this.store.riders.list(),
      this.store.merchants.list(),
      this.store.rides.where('day', ['==', today]),
      this.store.rides.where('open', ['==', true]),
    ]);
    const mine = zones.filter((zone) => !scope || scope.has(zone.id));
    const codes = [...new Set([...(scope ? [] : countries.map((item) => item.code)), ...mine.map((zone) => zone.country ?? '')])];
    return codes
      .map((code) => {
        const declared = countries.find((item) => item.code === code);
        const inCountry = mine.filter((zone) => (zone.country ?? '') === code);
        const ids = new Set(inCountry.map((zone) => zone.id));
        return {
          code,
          phone: declared?.phone ?? null,
          whatsapp: declared?.whatsapp ?? null,
          zones: inCountry.map((zone) => ({
            id: zone.id,
            name: zone.name,
            currency: zone.currency,
            active: zone.active,
            riders: riders.filter((rider) => rider.active && rider.zoneId === zone.id).length,
            merchants: merchants.filter((merchant) => merchant.active && merchant.zoneId === zone.id).length,
            open: open.filter((ride) => ride.zoneId === zone.id).length,
            delivered: day.filter((ride) => ride.zoneId === zone.id && ride.status === 'DELIVERED').length,
          })),
          managers: managers.filter((manager) => manager.areas.countries.includes(code) || manager.areas.zoneIds.some((id) => ids.has(id))),
        };
      })
      .sort((a, b) => Number(!a.code) - Number(!b.code) || b.zones.length - a.zones.length || a.code.localeCompare(b.code));
  }

  // --- Interne --------------------------------------------------------------

  private async areas(dto: ManagerAreasDto): Promise<{ value: MotoAreas; home: string[]; label: string }> {
    const { zones } = await this.settings.read();
    const countries = [...new Set(dto.countries)];
    // Une ville d'un pays entier n'a pas à être répétée.
    const cities = zones.filter((zone) => dto.zoneIds.includes(zone.id) && !countries.includes(zone.country ?? ''));
    if (cities.length + countries.length === 0) throw new BadRequestException('Choisissez au moins un pays ou une ville.');
    return {
      value: { countries, zoneIds: cities.map((zone) => zone.id) },
      home: [...new Set([...countries, ...cities.flatMap((zone) => zone.country ?? [])])],
      label: [...countries.map(countryLabel), ...cities.map((zone) => zone.name)].join(', '),
    };
  }

  private async member(id: string): Promise<Member> {
    const member = await this.members.get(id);
    if (!member) throw new NotFoundException('Ce membre de l’équipe n’existe plus.');
    return member;
  }

  private async appointee(id: string): Promise<Member> {
    const member = await this.member(id);
    if (!appointed(member)) throw new NotFoundException('Cette personne n’est plus responsable. Rechargez la page.');
    return member;
  }

  private async announce(member: Member, where: string): Promise<void> {
    if (!member.email) return;
    await this.mailer.send({
      to: member.email,
      ...composeMail({
        subject: `Vous êtes responsable de la livraison à moto : ${where}`,
        title: 'Votre mission de responsable',
        to: member.fullName ?? undefined,
        paragraphs: [
          `${brandShort()} vous confie la livraison à moto : ${where}.`,
          'Vous y suivez les courses, les motards, les e-commerçants et la caisse. Chaque nouvelle demande de votre secteur vous est envoyée.',
        ],
        button: { label: 'Ouvrir le centre moto', href: `${publicSiteUrl()}/admin/moto` },
      }),
      category: 'account',
    });
  }

  private get members() {
    return documentStore<Member>(COLLECTIONS.users, Boolean(this.firestore.ready), () => this.firestore.client);
  }
}

/** En poste : nommé avec un périmètre, ou responsable moto créé depuis l'écran Équipe. */
function appointed(member: Member): boolean {
  if (member.isActive === false || DIRECTION.includes(member.role ?? '')) return false;
  const named = Boolean(member.motoAreas && member.motoAreas.countries.length + member.motoAreas.zoneIds.length > 0);
  return named || (member.role === Role.MOTO_MANAGER && (member.countries ?? []).length > 0);
}

function present(member: Member) {
  return {
    id: member.id,
    name: member.fullName || member.email || '',
    email: member.email ?? '',
    phone: member.phone ?? null,
    role: member.role ?? Role.AGENT,
    areas: areasOf(member) ?? { countries: [], zoneIds: [] },
  };
}

const names = new Intl.DisplayNames('fr', { type: 'region', fallback: 'code' });
const countryLabel = (code: string) => names.of(code) ?? code;
