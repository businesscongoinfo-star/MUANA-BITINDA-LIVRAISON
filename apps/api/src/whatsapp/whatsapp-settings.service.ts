import { Injectable, Logger } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { readOne } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { CLIENT_EVENTS } from '../common/enums.js';

/**
 * Réglages WhatsApp du réseau.
 *
 * Ce que l'administrateur règle ici vit en base (`meta/whatsapp`) : activer ou
 * non le canal, choisir les événements qui déclenchent un message, autoriser
 * l'envoi manuel, borner les agences autorisées, désigner le modèle approuvé.
 *
 * Ce qui n'y est **jamais** : le jeton d'accès et le secret d'application. Ils
 * restent des variables d'environnement côté serveur, l'écran se contente
 * d'afficher « configuré / non configuré ». Un jeton en base finirait dans une
 * sauvegarde, un export ou une capture d'écran.
 */
export type WhatsappSettings = {
  /** Interrupteur général du canal. */
  enabled: boolean;
  /** Messages automatiques à chaque étape (point 3 du cahier des charges). */
  automaticEnabled: boolean;
  /** Bouton « Envoyer une notification WhatsApp » dans les dossiers. */
  manualEnabled: boolean;
  /** Identifiant du numéro expéditeur (Meta > WhatsApp > API Setup). */
  phoneNumberId: string | null;
  /** Compte WhatsApp Business (WABA). */
  businessAccountId: string | null;
  /** Nom affiché de l'entreprise, imprimé dans les messages. */
  displayName: string | null;
  /** Langue des modèles approuvés (`fr`, `fr_FR`…). */
  language: string;
  /**
   * Nom du modèle approuvé utilisé pour les messages automatiques.
   *
   * WhatsApp n'autorise un message non sollicité que par un modèle validé :
   * sans ce nom, les envois automatiques restent en attente de configuration
   * plutôt que d'être refusés par Meta.
   */
  templateName: string | null;
  /** Événements autorisés en automatique (vide = tous les événements client). */
  allowedEvents: string[];
  /** Agences autorisées (vide = tout le réseau). */
  allowedAgencyIds: string[];
  /** Réglages par agence : un bureau peut couper ses automatiques. */
  agencyOverrides: Record<
    string,
    { enabled?: boolean; automaticEnabled?: boolean }
  >;
  updatedAt: string | null;
  updatedBy: string | null;
};

export const DEFAULT_WHATSAPP_SETTINGS: WhatsappSettings = {
  enabled: false,
  automaticEnabled: false,
  manualEnabled: true,
  phoneNumberId: null,
  businessAccountId: null,
  displayName: 'NATAPHIL GLOBAL LOGISTICS',
  language: 'fr',
  templateName: null,
  allowedEvents: [],
  allowedAgencyIds: [],
  agencyOverrides: {},
  updatedAt: null,
  updatedBy: null,
};

const DOC = 'whatsapp';

@Injectable()
export class WhatsappSettingsService {
  private readonly logger = new Logger('WhatsappSettings');
  /** Mémoire du mode démonstration (pas de Firestore). */
  private demo: WhatsappSettings | null = null;

  constructor(private readonly firestore: FirestoreService) {}

  private get db() {
    return this.firestore.client;
  }

  /**
   * Le transport est-il branché ?
   *
   * Un identifiant de numéro **et** un jeton sont nécessaires : l'un sans
   * l'autre ne permet aucun envoi, et prétendre le contraire ferait écrire
   * « envoyé » à un message resté sur le serveur.
   */
  get transportConfigured(): boolean {
    return Boolean(process.env.WHATSAPP_TOKEN && this.envPhoneNumberId);
  }

  private get envPhoneNumberId(): string | null {
    return process.env.WHATSAPP_PHONE_NUMBER_ID ?? null;
  }

  /** Identifiant effectif : la base prime, la variable d'environnement sert de repli. */
  phoneNumberId(settings: WhatsappSettings): string | null {
    return settings.phoneNumberId ?? this.envPhoneNumberId;
  }

  async read(): Promise<WhatsappSettings> {
    if (isDemoMode())
      return { ...DEFAULT_WHATSAPP_SETTINGS, ...(this.demo ?? {}) };

    try {
      const row = await readOne<WhatsappSettings>(
        this.db,
        COLLECTIONS.meta,
        DOC,
      );
      if (!row) return { ...DEFAULT_WHATSAPP_SETTINGS };
      return this.normalize(row);
    } catch (error) {
      // Un réglage illisible ne doit pas empêcher l'application de démarrer :
      // on repart des valeurs sûres (canal éteint, envoi manuel autorisé).
      this.logger.warn(
        `Réglages WhatsApp illisibles (${
          error instanceof Error ? error.message : String(error)
        }) : valeurs par défaut.`,
      );
      return { ...DEFAULT_WHATSAPP_SETTINGS };
    }
  }

  async update(
    patch: Partial<WhatsappSettings>,
    actor?: { memberId?: string | null; fullName?: string | null } | null,
  ): Promise<WhatsappSettings> {
    const current = await this.read();
    const next: WhatsappSettings = {
      ...current,
      ...patch,
      // Les listes et les surcharges remplacent, elles ne fusionnent pas :
      // décocher un événement doit vraiment le retirer.
      allowedEvents: patch.allowedEvents ?? current.allowedEvents,
      allowedAgencyIds: patch.allowedAgencyIds ?? current.allowedAgencyIds,
      agencyOverrides: patch.agencyOverrides ?? current.agencyOverrides,
      updatedAt: new Date().toISOString(),
      updatedBy:
        actor?.fullName ?? actor?.memberId ?? current.updatedBy ?? null,
    };

    if (isDemoMode()) {
      this.demo = next;
      return next;
    }

    await this.db
      .collection(COLLECTIONS.meta)
      .doc(DOC)
      .set(toPlain(next) as Record<string, unknown>, { merge: true });
    return next;
  }

  /**
   * Le canal est-il ouvert pour cette agence et cet événement ?
   *
   * Trois verrous, dans cet ordre : interrupteur général, agence autorisée
   * (avec sa propre exception), puis liste d'événements. Un bureau qui a coupé
   * ses automatiques reste joignable en manuel — c'est voulu : le guichet doit
   * pouvoir prévenir un client d'un retard sans dépendre d'un réglage global.
   */
  isEnabledFor(settings: WhatsappSettings, agencyId?: string | null): boolean {
    if (!settings.enabled) return false;
    if (agencyId && settings.agencyOverrides[agencyId]?.enabled === false) {
      return false;
    }
    if (
      agencyId &&
      settings.allowedAgencyIds.length > 0 &&
      !settings.allowedAgencyIds.includes(agencyId)
    ) {
      return false;
    }
    return true;
  }

  /** Événement déclencheur : automatique autorisé ou non. */
  isAutomaticFor(
    settings: WhatsappSettings,
    event: string,
    agencyId?: string | null,
  ): boolean {
    if (!this.isEnabledFor(settings, agencyId)) return false;
    if (!settings.automaticEnabled) return false;
    if (
      agencyId &&
      settings.agencyOverrides[agencyId]?.automaticEnabled === false
    ) {
      return false;
    }
    // Liste vide = tout ce qui est adressable au client.
    if (settings.allowedEvents.length === 0) return CLIENT_EVENTS.has(event);
    return settings.allowedEvents.includes(event);
  }

  /** Vue publique (sans secret) pour l'écran de réglages et la fiche colis. */
  describe(settings: WhatsappSettings) {
    return {
      ...settings,
      transport: {
        configured: this.transportConfigured,
        provider: this.transportConfigured ? ('meta' as const) : null,
        /** La configuration vient-elle des variables d'environnement ? */
        fromEnvironment: Boolean(this.envPhoneNumberId),
        webhookSecretConfigured: Boolean(process.env.WHATSAPP_APP_SECRET),
        verifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
      },
      events: [...CLIENT_EVENTS].map((value) => ({
        value,
        enabled:
          settings.allowedEvents.length === 0 ||
          settings.allowedEvents.includes(value),
      })),
    };
  }

  private normalize(row: WhatsappSettings): WhatsappSettings {
    return {
      ...DEFAULT_WHATSAPP_SETTINGS,
      ...row,
      allowedEvents: Array.isArray(row.allowedEvents) ? row.allowedEvents : [],
      allowedAgencyIds: Array.isArray(row.allowedAgencyIds)
        ? row.allowedAgencyIds
        : [],
      agencyOverrides:
        row.agencyOverrides && typeof row.agencyOverrides === 'object'
          ? row.agencyOverrides
          : {},
    };
  }
}
