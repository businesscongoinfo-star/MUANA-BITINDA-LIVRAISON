import { Injectable } from '@nestjs/common';
import { ClientAccountsService } from '../client-accounts/client-accounts.service.js';
import { ShipmentsService } from '../shipments/shipments.service.js';
import { SiteService, type SiteSettings } from '../site/site.service.js';
import { FaqService } from '../catalog/faq.service.js';
/**
 * Les seuls champs d'un colis dont l'assistant a besoin.
 *
 * Volontairement restreint : si un jour la projection de l'API change, seul
 * ce contrat minimal doit être mis à jour, et l'assistant ne peut pas se
 * mettre à divulguer un champ qu'il n'a pas demandé.
 */
type ShipmentView = {
  id: string;
  trackingNumber: string;
  status: string;
  originCountry: string;
  destinationCountry: string;
  originCity: string | null;
  destinationCity: string | null;
  paymentStatus: string;
  expectedAt: Date | string | null;
  deliveredAt: Date | string | null;
};

/**
 * Assistant de l'espace client.
 *
 * **Ce qu'il est** : un aide-mémoire qui lit les données réelles du client —
 * ses colis, ses réglages, les questions fréquentes publiées — et répond à
 * partir d'elles. Il ne devine pas, il ne chiffre pas, il ne promet pas de
 * délai.
 *
 * **Ce qu'il n'est pas** : un modèle de langage branché sur l'extérieur. Aucun
 * appel réseau n'est fait ici. C'est un choix : une réponse inventée sur un
 * colis ou un remboursement engage l'entreprise. Quand la question sort de ce
 * qu'il sait, il le dit et propose de transmettre à un agent.
 *
 * Les réponses sont donc **déterministes et vérifiables** : chaque phrase
 * s'appuie sur un document lu à l'instant.
 */

export type AssistantSource = { label: string; href: string };

export type AssistantAnswer = {
  /** Réponse en texte, prête à afficher. */
  answer: string;
  /** Sujets suivants proposés (boutons). */
  suggestions: string[];
  /** Éléments du site sur lesquels la réponse s'appuie. */
  sources: AssistantSource[];
  /** Vrai quand un agent doit prendre le relais. */
  handoff: boolean;
  /** Intention reconnue, utile pour l'équipe et pour les tests. */
  intent: string;
};

/** Intentions reconnues, dans l'ordre de priorité. */
const INTENTS = [
  'TRACK_ONE',
  'TRACK_ALL',
  'CLAIM',
  'PRICE',
  'DELAY',
  'PICKUP',
  'PAYMENT',
  'REFUND',
  'CONTACT',
  'FAQ',
  'UNKNOWN',
] as const;

type Intent = (typeof INTENTS)[number];

@Injectable()
export class AssistantService {
  constructor(
    private readonly accounts: ClientAccountsService,
    private readonly shipments: ShipmentsService,
    private readonly site: SiteService,
    private readonly faq: FaqService,
  ) {}

  /** Répond à une question, à partir des données du client connecté. */
  async answer(
    uid: string,
    email: string | null | undefined,
    question: string,
  ): Promise<AssistantAnswer> {
    const text = question.trim();
    const intent = this.classify(text);

    const account = await this.accounts.ensureAccount(uid, email);
    const page = await this.shipments
      .findAll({ customerId: account.id, pageSize: 100 } as never)
      .catch(() => null);
    const shipments = (page?.data ?? []) as unknown as ShipmentView[];
    const site = await this.site.read();

    switch (intent) {
      case 'TRACK_ONE':
        return this.trackOne(text, shipments);
      case 'TRACK_ALL':
        return this.trackAll(shipments, account.fullName);
      case 'CLAIM':
        return this.claim(shipments, site);
      case 'PRICE':
        return this.price(site);
      case 'DELAY':
        return this.delay(shipments, site);
      case 'PICKUP':
        return this.pickup(shipments, site);
      case 'PAYMENT':
        return this.payment(shipments);
      case 'REFUND':
        return this.refund(site);
      case 'CONTACT':
        return this.contact(site);
      case 'FAQ': {
        const found = await this.fromFaq(text);
        if (found) return found;
        return this.unknown(site);
      }
      default:
        return this.unknown(site);
    }
  }

  /** Reconnaissance d'intention, sans dépendance externe. */
  private classify(question: string): Intent {
    const q = normalise(question);
    if (/MB-?\d{4}-?\d{3,}/i.test(question)) return 'TRACK_ONE';
    if (/(suivi|suivre|ou est|où est|statut|tracking|colis).*(mon|mes|numero|numéro)/.test(q))
      return 'TRACK_ALL';
    if (/(suivi|suivre|tracking|localiser|retrouver)/.test(q)) return 'TRACK_ALL';
    if (/(reclamation|réclamation|litige|abime|abîmé|cassé|casse|perdu|perte|vole|volé|manquant|avarie|plainte)/.test(q))
      return 'CLAIM';
    if (/(prix|tarif|combien|cout|coût|devis|facture|cher)/.test(q)) return 'PRICE';
    if (/(delai|délai|combien de temps|quand|arrive|arrivée|retard|retardé)/.test(q))
      return 'DELAY';
    if (/(collecte|enlevement|enlèvement|venir chercher|recuperer|récupérer|retrait|depot|dépôt)/.test(q))
      return 'PICKUP';
    if (/(paiement|payer|paye|payé|regler|régler|especes|espèces|mobile money|facture)/.test(q))
      return 'PAYMENT';
    if (/(remboursement|rembourse|remboursé|indemnisation)/.test(q)) return 'REFUND';
    if (/(contact|telephone|téléphone|whatsapp|adresse|agence|bureau|joindre|appeler)/.test(q))
      return 'CONTACT';
    if (question.length > 6) return 'FAQ';
    return 'UNKNOWN';
  }

  // --- Réponses -----------------------------------------------------------

  private trackOne(question: string, shipments: ShipmentView[]): AssistantAnswer {
    const match = question.match(/MB-?\d{4}-?\d{3,}/i);
    const wanted = normaliseTrack(match?.[0] ?? '');
    const shipment = shipments.find(
      (row) => normaliseTrack(row.trackingNumber) === wanted,
    );

    if (!shipment) {
      // Ne jamais confirmer l'existence d'un colis qui n'est pas dans le compte.
      return {
        intent: 'TRACK_ONE',
        answer:
          `Je ne trouve aucun colis ${match?.[0] ?? ''} rattaché à votre compte. ` +
          'Vérifiez le numéro sur votre reçu, ou choisissez un colis dans la liste de votre espace. ' +
          'Si le colis a été déposé avec un autre numéro de téléphone, l’agence peut faire le lien.',
        suggestions: ['Voir mes colis', 'Contacter un agent'],
        sources: [{ label: 'Mes colis', href: '/compte/espace' }],
        handoff: true,
      };
    }

    return {
      intent: 'TRACK_ONE',
      answer: this.describe(shipment),
      suggestions: ['Ouvrir le reçu', 'Signaler un problème sur ce colis'],
      sources: [{ label: `Suivi ${shipment.trackingNumber}`, href: `/suivi?numero=${encodeURIComponent(shipment.trackingNumber)}` }],
      handoff: false,
    };
  }

  private trackAll(shipments: ShipmentView[], fullName: string): AssistantAnswer {
    if (shipments.length === 0) {
      return {
        intent: 'TRACK_ALL',
        answer:
          `Aucun colis n’est encore rattaché à votre compte, ${fullName}. ` +
          'Un colis déposé au guichet avec votre e-mail ou votre téléphone apparaîtra ici. ' +
          'Si vous venez de déposer un colis, demandez à l’agence de vérifier le numéro enregistré.',
        suggestions: ['Contacter un agent', 'Demander un devis'],
        sources: [{ label: 'Mes colis', href: '/compte/espace' }],
        handoff: false,
      };
    }

    const active = shipments.filter(
      (row) => !['DELIVERED', 'CANCELLED', 'RETURNED'].includes(row.status),
    );
    const lines = (active.length > 0 ? active : shipments.slice(0, 5))
      .slice(0, 5)
      .map((row) => `• ${this.describe(row)}`)
      .join('\n');

    return {
      intent: 'TRACK_ALL',
      answer:
        active.length > 0
          ? `Vous avez ${active.length} colis en cours :\n${lines}`
          : `Aucun colis en cours. Vos ${shipments.length} dernier(s) colis sont tous livrés ou clôturés :\n${lines}`,
      suggestions: ['Voir le détail', 'Signaler un problème'],
      sources: [{ label: 'Mes colis', href: '/compte/espace' }],
      handoff: false,
    };
  }

  private claim(shipments: ShipmentView[], site: SiteSettings): AssistantAnswer {
    const candidates = shipments.slice(0, 5);
    const hint =
      candidates.length > 0
        ? '\n\nColis concernés que je vois sur votre compte : ' +
          candidates.map((row) => row.trackingNumber).join(', ')
        : '';

    return {
      intent: 'CLAIM',
      answer:
        'Pour une réclamation, ouvrez un dossier depuis votre espace en choisissant la catégorie « Réclamation » : ' +
        'indiquez le colis, ce qui s’est passé et, si vous avez, le montant que vous demandez. ' +
        'Vous recevez une référence SUP-… immédiatement, et l’équipe vous répond dans la conversation.' +
        hint +
        `\n\nLes conditions de remboursement applicables sont publiées ici : ${site.brandName}.`,
      suggestions: ['Ouvrir une réclamation', 'Parler à un agent'],
      sources: [
        { label: 'Conditions — remboursement', href: '/conditions#remboursement' },
        { label: 'Mes colis', href: '/compte/espace' },
      ],
      handoff: false,
    };
  }

  private price(site: SiteSettings): AssistantAnswer {
    return {
      intent: 'PRICE',
      answer:
        'Un tarif dépend du poids réel, du volume, du mode (aérien ou maritime) et du trajet : ' +
        'je ne peux pas l’inventer. Déposez une demande depuis votre espace ou le formulaire de devis du site : ' +
        'l’agence revient avec un prix et un délai. Si vous avez des pièces (facture, photo du colis), ' +
        'joignez-les à votre message, cela accélère le chiffrage.',
      suggestions: ['Demander un devis', 'Voir mes demandes'],
      sources: [
        { label: 'Demander un devis', href: '/#devis' },
        { label: `Contacter ${site.brandName}`, href: '/#contact' },
      ],
      handoff: false,
    };
  }

  private delay(shipments: ShipmentView[], site: SiteSettings): AssistantAnswer {
    const dated = shipments
      .filter((row) => row.expectedAt && !['DELIVERED', 'CANCELLED'].includes(row.status))
      .slice(0, 3)
      .map(
        (row) =>
          `• ${row.trackingNumber} : arrivée prévue le ${formatDate(row.expectedAt)}`,
      );

    return {
      intent: 'DELAY',
      answer:
        (dated.length > 0
          ? `Voici les dates enregistrées pour vos colis en cours :\n${dated.join('\n')}\n\n`
          : '') +
        'Un délai n’est garanti qu’une fois le devis accepté : il dépend du mode de transport et du dédouanement. ' +
        'Si un colis dépasse la date annoncée, signalez-le : l’agence vérifie l’étape réelle et vous répond dans la conversation.',
      suggestions: ['Voir mes colis', 'Signaler un retard'],
      sources: [
        { label: 'Mes colis', href: '/compte/espace' },
        { label: `Contacter ${site.brandName}`, href: '/#contact' },
      ],
      handoff: false,
    };
  }

  private pickup(shipments: ShipmentView[], site: SiteSettings): AssistantAnswer {
    const ready = shipments.filter((row) => row.status === 'OUT_FOR_DELIVERY');
    return {
      intent: 'PICKUP',
      answer:
        (ready.length > 0
          ? `Colis en cours de livraison : ${ready.map((row) => row.trackingNumber).join(', ')}.\n\n`
          : '') +
        'Deux possibilités pour un colis : le retrait au bureau, ou la collecte à domicile. ' +
        'La collecte se demande depuis « Demander une livraison » dans votre espace (cochez « l’agence vient chercher le colis ») ' +
        'ou en le demandant à l’agence. Aucun frais n’est affiché ici : il figure sur le devis.' +
        `\n\nBureaux joignables : ${site.contacts
          .map((contact) => `${contact.label} ${contact.phone}`)
          .join(' · ')}`,
      suggestions: ['Demander une collecte', 'Voir les bureaux'],
      sources: [
        { label: 'Mes demandes', href: '/compte/espace' },
        { label: 'Nos agences', href: '/#contact' },
      ],
      handoff: false,
    };
  }

  private payment(shipments: ShipmentView[]): AssistantAnswer {
    const unpaid = shipments.filter((row) => row.paymentStatus !== 'PAID').slice(0, 5);
    return {
      intent: 'PAYMENT',
      answer:
        (unpaid.length > 0
          ? `Colis dont le paiement n’est pas soldé : ${unpaid
              .map((row) => `${row.trackingNumber} (${row.paymentStatus})`)
              .join(', ')}.\n\n`
          : 'Tous les colis de votre compte apparaissent comme payés.\n\n') +
        'Le paiement se règle au bureau, sur le reçu remis au dépôt. Je n’encaisse rien et je ne donne pas de coordonnées de paiement : ' +
        'si un message vous demande de payer ailleurs, ne le faites pas et prévenez l’agence.',
      suggestions: ['Voir mes colis', 'Contacter un agent'],
      sources: [{ label: 'Mes colis', href: '/compte/espace' }],
      handoff: false,
    };
  }

  private refund(site: SiteSettings) {
    return {
      intent: 'REFUND' as const,
      answer:
        'Un remboursement suit les conditions générales acceptées au dépôt : il dépend de la nature de la marchandise, ' +
        'de l’assurance éventuelle et du constat fait à la réception. La démarche est une réclamation écrite depuis votre espace, ' +
        'avec photos si possible. La décision est prise par l’entreprise, pas par l’assistant : ' +
        'vous recevez la réponse dans la conversation, avec sa référence.',
      suggestions: ['Ouvrir une réclamation', 'Lire les conditions'],
      sources: [
        { label: 'Politique de remboursement', href: '/conditions#remboursement' },
        { label: 'Politique de livraison', href: '/conditions#livraison' },
        { label: `Écrire à ${site.brandName}`, href: '/#contact' },
      ],
      handoff: true,
    };
  }

  private contact(site: SiteSettings): AssistantAnswer {
    return {
      intent: 'CONTACT',
      answer:
        'Voici les bureaux publiés sur le site :\n' +
        site.contacts
          .map(
            (contact) =>
              `• ${contact.label}${contact.location ? ` (${contact.location})` : ''} — ${contact.phone}` +
              (contact.whatsapp && contact.whatsapp !== contact.phone
                ? ` · WhatsApp ${contact.whatsapp}`
                : '') +
              (contact.hours ? ` · ${contact.hours}` : ''),
          )
          .join('\n') +
        `\n\nE-mail : ${site.email}\nHoraires du siège : ${site.hours}`,
      suggestions: ['Écrire à un agent', 'Voir les agences'],
      sources: [
        { label: 'Nos agences', href: '/#contact' },
        { label: 'Centre d’aide', href: '/aide' },
      ],
      handoff: false,
    };
  }

  private async fromFaq(question: string): Promise<AssistantAnswer | null> {
    const entries = await this.faq.list().catch(() => []);
    const q = normalise(question);
    const words = q.split(/\s+/).filter((word) => word.length > 3);

    let best: { entry: (typeof entries)[number]; score: number } | null = null;
    for (const entry of entries) {
      const haystack = normalise(`${entry.question} ${entry.answer}`);
      const score = words.filter((word) => haystack.includes(word)).length;
      if (score > 0 && (!best || score > best.score)) best = { entry, score };
    }

    if (!best || best.score < 2) return null;

    return {
      intent: 'FAQ',
      answer: `${best.entry.question}\n\n${best.entry.answer}`,
      suggestions: ['Ouvrir une conversation', 'Poser une autre question'],
      sources: [{ label: 'Centre d’aide', href: '/aide' }],
      handoff: false,
    };
  }

  private unknown(site: SiteSettings): AssistantAnswer {
    return {
      intent: 'UNKNOWN',
      answer:
        'Je ne suis pas certain de la réponse, et je préfère ne rien inventer sur un colis, un prix ou un remboursement. ' +
        'Je peux transmettre votre question à un agent : elle reste dans la conversation, avec vos colis et vos références, ' +
        `et l’équipe répond ici. Vous pouvez aussi appeler directement : ${site.contacts[0]?.phone ?? site.phone}.`,
      suggestions: [
        'Suivre mes colis',
        'Ouvrir une réclamation',
        'Demander un devis',
        'Transmettre à un agent',
      ],
      sources: [
        { label: 'Centre d’aide', href: '/aide' },
        { label: 'Nous joindre', href: '/#contact' },
      ],
      handoff: true,
    };
  }

  /** Une phrase factuelle sur un colis, sans rien promettre. */
  private describe(shipment: ShipmentView): string {
    const label = STATUS_LABELS[shipment.status] ?? shipment.status;
    const route = [shipment.originCity ?? shipment.originCountry, shipment.destinationCity ?? shipment.destinationCountry]
      .filter(Boolean)
      .join(' → ');
    const eta = shipment.expectedAt
      ? `, arrivée prévue le ${formatDate(shipment.expectedAt)}`
      : shipment.deliveredAt
        ? `, livré le ${formatDate(shipment.deliveredAt)}`
        : '';
    return `${shipment.trackingNumber} — ${label} (${route}${eta})`;
  }
}

/**
 * Libellés de statut côté API.
 *
 * L'interface a les siens (`apps/web/src/lib/api.ts`) ; dupliquer une table de
 * huit mots ici évite de faire transiter le module web dans la réponse
 * automatique, et garantit que l'assistant nomme l'état que le client voit.
 */
const STATUS_LABELS: Record<string, string> = {
  PENDING: 'enregistré',
  CONFIRMED: 'confirmé',
  PICKED_UP: 'récupéré',
  IN_TRANSIT: 'en transit',
  OUT_FOR_DELIVERY: 'en cours de livraison',
  DELIVERED: 'livré',
  RETURNED: 'retourné',
  CANCELLED: 'annulé',
};

/** Minuscules, accents retirés : les clients écrivent avec ou sans accents. */
export function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normaliseTrack(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatDate(value: string | Date | null): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}
