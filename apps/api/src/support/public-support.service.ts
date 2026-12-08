import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore, type DocumentStore } from '../common/document-store.js';
import { MailerService } from '../notifications/mailer.service.js';
import { SiteService } from '../site/site.service.js';
import { FaqService } from '../catalog/faq.service.js';
import { publicSiteUrl } from '../common/public-site.js';
import { phoneDigits } from '../common/phone.js';
import {
  SUPPORT_TOPIC_LABELS,
  type SupportStatus,
  type SupportTopic,
} from './support.dto.js';

/**
 * Support **sans compte** : assistant public et ticket nominatif.
 *
 * Pourquoi ce service existe à côté de `SupportService` :
 *
 *  - `SupportService` est bâti sur un `uid` Firebase et une fiche client. Un
 *    visiteur qui n'a pas encore de compte — c'est le cas au moment précis où
 *    il hésite à en créer un — ne peut rien lui demander.
 *  - Ici, **aucune donnée client n'est lue** : ni colis, ni compte, ni
 *    historique. L'assistant public ne répond qu'avec ce qui est déjà publié
 *    sur le site (questions fréquentes, réglages, réseau d'agences).
 *  - Un ticket public est un **document séparé** (`support_public_threads`).
 *    Il ne peut pas se glisser dans la liste des conversations d'un client
 *    authentifié, et un agent le voit dans `GET /api/support/public-threads`
 *    avec son adresse, pour rappeler la personne.
 *
 * Le suivi d'un colis, lui, n'est jamais fait ici : il demande le numéro ET
 * les quatre derniers chiffres du téléphone, sur la page `/suivi`. Un
 * assistant public qui accepterait un numéro seul ouvrirait l'énumération que
 * le reste de l'API s'efforce de fermer.
 */

export type PublicAssistantAnswer = {
  answer: string;
  suggestions: string[];
  sources: { label: string; href: string }[];
  /** Vrai quand l'assistant ne peut pas trancher : un ticket prend le relais. */
  handoff: boolean;
  intent: string;
};

export type PublicThreadMessage = {
  id: string;
  author: 'CLIENT' | 'SUPPORT' | 'INTERNAL';
  authorName: string | null;
  body: string;
  createdAt: Date;
  internal?: boolean;
};

export type PublicSupportThread = {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string | null;
  subject: string;
  topic: SupportTopic;
  status: SupportStatus;
  /** Libellé de la question restée sans réponse, quand le ticket en vient. */
  question: string | null;
  messages: PublicThreadMessage[];
  createdAt: Date;
  updatedAt: Date;
  lastSupportReplyAt: Date | null;
};

/** Vue transmise au visiteur : sans notes internes ni adresse e-mail. */
export type PublicThreadReceipt = {
  id: string;
  reference: string;
  subject: string;
  status: SupportStatus;
  createdAt: Date;
};

@Injectable()
export class PublicSupportService {
  private readonly logger = new Logger(PublicSupportService.name);

  constructor(
    private readonly firestore: FirestoreService,
    private readonly mailer: MailerService,
    private readonly site: SiteService,
    private readonly faq: FaqService,
  ) {}

  private get store(): DocumentStore<PublicSupportThread> {
    return documentStore<PublicSupportThread>(
      COLLECTIONS.supportPublicThreads,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  // --- Assistant -----------------------------------------------------------

  /**
   * Répond à partir des seules informations publiées.
   *
   * Aucune invention : si la question touche un colis précis, un prix ou un
   * remboursement, la réponse le dit et propose un ticket — c'est l'équipe qui
   * décide.
   */
  async answer(question: string): Promise<PublicAssistantAnswer> {
    const text = question.trim();
    if (text.length < 2) {
      throw new BadRequestException('Posez votre question en quelques mots.');
    }

    const site = await this.site.read();
    const q = normalise(text);
    const offices = site.contacts
      .map(
        (contact) =>
          `• ${contact.label}${contact.location ? ` (${contact.location})` : ''} — ${contact.phone}` +
          (contact.hours ? ` · ${contact.hours}` : ''),
      )
      .join('\n');

    // Un numéro de suivi est reconnu, mais l'assistant ne le consulte pas :
    // il renvoie vers la page de suivi, qui exige une preuve supplémentaire.
    if (/MB-?\d{4}-?\d{3,}/i.test(text) || /(suivi|suivre|tracking|où est|ou est)/.test(q)) {
      return {
        intent: 'TRACK',
        answer:
          'Le suivi d’un colis se fait sur la page « Suivre un colis » : saisissez le numéro reçu au dépôt (format MB-AAAA-000000) ' +
          'et les quatre derniers chiffres du téléphone laissé à l’enregistrement. Ces deux informations sont demandées exprès : ' +
          'un numéro seul ne suffit pas à lire le contenu d’une expédition. Si vous n’avez pas le numéro, votre reçu le porte ; ' +
          'à défaut, un ticket ci-dessous permet à l’agence de le retrouver.',
        suggestions: ['Ouvrir le suivi', 'Créer un ticket'],
        sources: [
          { label: 'Suivre un colis', href: '/suivi' },
          { label: 'Aide', href: '/aide' },
        ],
        handoff: false,
      };
    }

    if (/(prix|tarif|combien|cout|coût|devis|facture|cher|kg|kilo|conteneur)/.test(q)) {
      return {
        intent: 'PRICE',
        answer:
          'Un tarif dépend du poids réel, du volume, du mode (aérien, maritime ou routier) et de l’itinéraire : aucun prix n’est affiché ' +
          'sur le site parce qu’un chiffre inventé serait faux. Le formulaire « Demander un devis » enregistre votre demande, ' +
          'lui donne une référence et l’agence revient avec un prix et un délai. Vous pouvez aussi ouvrir un ticket si vous préférez un échange écrit.',
        suggestions: ['Demander un devis', 'Créer un ticket'],
        sources: [
          { label: 'Demander un devis', href: '/#devis' },
          { label: 'Nos destinations', href: '/destinations' },
        ],
        handoff: false,
      };
    }

    if (/(reclamation|réclamation|litige|abime|abîmé|casse|cassé|perdu|vol|avarie|remboursement|rembourse|indemnisation)/.test(q)) {
      return {
        intent: 'CLAIM',
        answer:
          'Une réclamation ou un remboursement n’est jamais décidé automatiquement : la décision dépend de la nature de la marchandise, ' +
          'de l’assurance éventuelle et du constat fait à la réception, selon les conditions générales acceptées au dépôt. ' +
          'Le bon réflexe est d’ouvrir un ticket ici en décrivant le colis et le problème ; l’équipe répond avec une référence citable au téléphone. ' +
          'Si vous avez déjà un compte, votre espace client garde l’historique complet.',
        suggestions: ['Créer un ticket', 'Lire les conditions'],
        sources: [
          { label: 'Conditions d’utilisation', href: '/conditions' },
          { label: 'Aide', href: '/aide' },
        ],
        handoff: true,
      };
    }

    if (/(delai|délai|combien de temps|quand|arrive|retard|duree|durée)/.test(q)) {
      return {
        intent: 'DELAY',
        answer:
          'Un délai ferme est confirmé avec le devis : il dépend du mode de transport, du départ réel et du dédouanement. ' +
          'La page Destinations donne les délais indicatifs des couloirs réellement ouverts, sans les présenter comme une promesse. ' +
          'Si un colis dépasse la date annoncée sur son suivi, ouvrez un ticket : l’équipe vérifie l’étape réelle.',
        suggestions: ['Voir les destinations', 'Créer un ticket'],
        sources: [
          { label: 'Destinations', href: '/destinations' },
          { label: 'Suivre un colis', href: '/suivi' },
        ],
        handoff: false,
      };
    }

    if (/(contact|telephone|téléphone|whatsapp|adresse|agence|bureau|joindre|appeler|horaire)/.test(q)) {
      return {
        intent: 'CONTACT',
        answer:
          'Voici les bureaux publiés sur le site :\n' +
          `${offices}\n\nE-mail : ${site.email}\nHoraires du siège : ${site.hours}`,
        suggestions: ['Nos agences', 'Créer un ticket'],
        sources: [
          { label: 'Nos agences', href: '/#contact' },
          { label: 'Aide', href: '/aide' },
        ],
        handoff: false,
      };
    }

    if (/(compte|connexion|connecter|inscription|inscrire|mot de passe|espace client|creer un compte|créer un compte)/.test(q)) {
      return {
        intent: 'ACCOUNT',
        answer:
          'Un compte client se crée en une minute depuis « Mon compte » : nom, téléphone, e-mail et mot de passe de 8 caractères minimum. ' +
          'Le même écran sert à se connecter. Le compte rassemble tous vos colis — y compris ceux déposés au guichet avec votre e-mail ou ' +
          'votre téléphone — et donne accès à la messagerie avec l’équipe. Le suivi d’un colis reste possible sans compte.',
        suggestions: ['Créer mon compte', 'Suivre un colis'],
        sources: [
          { label: 'Mon compte', href: '/compte' },
          { label: 'Suivre un colis', href: '/suivi' },
        ],
        handoff: false,
      };
    }

    // Questions fréquentes publiées par l'équipe : c'est la source la plus
    // fiable pour tout le reste, et elle est modifiable sans redéploiement.
    const fromFaq = await this.fromFaq(text);
    if (fromFaq) return fromFaq;

    // Rien de sûr : on le dit, et le ticket est proposé plutôt qu'imposé.
    return {
      intent: 'UNKNOWN',
      answer:
        'Je ne trouve pas de réponse fiable à cette question, et je préfère ne rien inventer sur un colis, un prix ou un remboursement. ' +
        'Deux options : ouvrir un ticket ci-dessous (l’équipe répond et vous gardez une référence), ' +
        `ou appeler directement le bureau : ${site.contacts[0]?.phone ?? site.phone}.`,
      suggestions: ['Créer un ticket', 'Nous appeler'],
      sources: [
        { label: 'Centre d’aide', href: '/aide' },
        { label: 'Nous joindre', href: '/#contact' },
      ],
      handoff: true,
    };
  }

  private async fromFaq(question: string): Promise<PublicAssistantAnswer | null> {
    const entries = await this.faq.list().catch(() => []);
    const words = normalise(question)
      .split(/\s+/)
      .filter((word) => word.length > 3);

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
      suggestions: ['Créer un ticket', 'Poser une autre question'],
      sources: [{ label: 'Centre d’aide', href: '/aide' }],
      handoff: false,
    };
  }

  // --- Tickets -------------------------------------------------------------

  /**
   * Ouvre un ticket à partir du site public.
   *
   * Le contact (nom, e-mail, téléphone facultatif) est **obligatoire** : un
   * ticket sans moyen de réponse ne servirait à rien. L'e-mail est validé par
   * le DTO ; le téléphone, s'il est fourni, est normalisé en chiffres pour que
   * l'équipe puisse rappeler sans se demander quel format a été saisi.
   */
  async open(input: {
    fullName: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    topic?: SupportTopic;
    question?: string;
  }): Promise<{ thread: PublicThreadReceipt }> {
    const now = new Date();
    const phone = input.phone?.trim() ? input.phone.trim() : null;
    if (phone && phoneDigits(phone).length < 6) {
      throw new BadRequestException(
        'Le numéro de téléphone semble incomplet : indiquez l’indicatif et le numéro.',
      );
    }

    const thread: PublicSupportThread = {
      id: newId(),
      reference: await this.nextReference(),
      fullName: input.fullName.trim(),
      email: input.email.trim().toLowerCase(),
      phone,
      subject: input.subject.trim(),
      topic: input.topic ?? 'AUTRE',
      status: 'OPEN',
      question: input.question?.trim() || null,
      messages: [
        {
          id: newId(),
          author: 'CLIENT',
          authorName: input.fullName.trim(),
          body: input.message.trim(),
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
      lastSupportReplyAt: null,
    };

    await this.store.put(thread.id, thread as unknown as Record<string, unknown>);
    await this.acknowledge(thread);

    return {
      thread: {
        id: thread.id,
        reference: thread.reference,
        subject: thread.subject,
        status: thread.status,
        createdAt: thread.createdAt,
      },
    };
  }

  /** Fils visibles par l'équipe (permission `support.manage`). */
  async listForStaff(params: { status?: string; search?: string } = {}) {
    const needle = (params.search ?? '').trim().toLowerCase();
    const all = await this.store.list();
    return all
      .filter((thread) => !params.status || thread.status === params.status)
      .filter(
        (thread) =>
          !needle ||
          thread.subject.toLowerCase().includes(needle) ||
          thread.reference.toLowerCase().includes(needle) ||
          thread.email.toLowerCase().includes(needle) ||
          thread.fullName.toLowerCase().includes(needle),
      )
      .sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
      .map((thread) => ({
        ...thread,
        // L'équipe a besoin de répondre : l'adresse et le téléphone restent
        // dans cette vue, jamais dans la réponse faite au visiteur.
        messages: thread.messages,
      }));
  }

  /** Réponse de l'équipe (route protégée par `support.manage`). */
  async replyFromStaff(
    id: string,
    dto: { message: string; status?: SupportStatus; internalNote?: string },
    actor: { fullName?: string | null },
  ) {
    const thread = await this.store.get(id);
    if (!thread) {
      throw new BadRequestException('Ticket introuvable.');
    }

    const now = new Date();
    const messages = [...thread.messages];

    if (dto.message.trim()) {
      messages.push({
        id: newId(),
        author: 'SUPPORT',
        authorName: actor.fullName ?? 'Support',
        body: dto.message.trim(),
        createdAt: now,
      });
    }
    if (dto.internalNote?.trim()) {
      messages.push({
        id: newId(),
        author: 'INTERNAL',
        authorName: actor.fullName ?? 'Support',
        body: dto.internalNote.trim(),
        createdAt: now,
        internal: true,
      });
    }

    const next: PublicSupportThread = {
      ...thread,
      status: dto.status ?? (dto.message.trim() ? 'PENDING' : thread.status),
      messages,
      updatedAt: now,
      lastSupportReplyAt: dto.message.trim() ? now : thread.lastSupportReplyAt,
    };
    await this.store.put(next.id, next as unknown as Record<string, unknown>);

    if (dto.message.trim()) await this.notifyReply(next, dto.message.trim());
    return next;
  }

  /** Référence lisible : `SUP-2026-000123`, citable au téléphone. */
  private async nextReference(): Promise<string> {
    const year = new Date().getFullYear();
    const all = await this.store.list();
    let max = 0;
    for (const thread of all) {
      const match = thread.reference?.match(/^SUP-\d{4}-(\d+)$/);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `SUP-${year}-${String(max + 1).padStart(6, '0')}`;
  }

  private async acknowledge(thread: PublicSupportThread) {
    try {
      const site = await this.site.read();
      await this.mailer.send({
        to: thread.email,
        subject: `Votre demande a été enregistrée — ${thread.reference}`,
        text: [
          `Bonjour ${thread.fullName},`,
          '',
          `Votre demande a bien été enregistrée sous la référence ${thread.reference}.`,
          `Sujet : ${thread.subject}`,
          `Catégorie : ${SUPPORT_TOPIC_LABELS[thread.topic]}`,
          '',
          'L’équipe répond par e-mail à cette adresse. Pour un suivi immédiat :',
          `${publicSiteUrl()}/aide`,
          '',
          `${site.brandName} — ${site.email}`,
        ].join('\n'),
        html: `
          <p>Bonjour ${escapeHtml(thread.fullName)},</p>
          <p>Votre demande a bien été enregistrée sous la référence
             <strong>${escapeHtml(thread.reference)}</strong>.</p>
          <ul>
            <li>Sujet : ${escapeHtml(thread.subject)}</li>
            <li>Catégorie : ${escapeHtml(SUPPORT_TOPIC_LABELS[thread.topic])}</li>
          </ul>
          <p>L’équipe répond par e-mail à cette adresse.</p>
          <p style="color:#5c6b62;font-size:12px">
            ${escapeHtml(site.brandName)} — ${escapeHtml(site.email)}
          </p>
        `,
      });
    } catch (cause) {
      // Sans e-mail, le ticket existe toujours côté équipe : rien n'est perdu.
      this.logger.warn(`Accusé de ticket public non envoyé : ${String(cause)}`);
    }
  }

  private async notifyReply(thread: PublicSupportThread, body: string) {
    try {
      const site = await this.site.read();
      await this.mailer.send({
        to: thread.email,
        subject: `Réponse du support — ${thread.reference}`,
        text: [
          `Bonjour ${thread.fullName},`,
          '',
          `L’équipe a répondu à votre demande ${thread.reference}.`,
          '',
          body,
          '',
          `${site.brandName} — ${site.email}`,
        ].join('\n'),
        html: `
          <p>Bonjour ${escapeHtml(thread.fullName)},</p>
          <p>L’équipe a répondu à votre demande
             <strong>${escapeHtml(thread.reference)}</strong>.</p>
          <blockquote style="border-left:3px solid #016239;margin:0;padding-left:12px">
            ${escapeHtml(body).replace(/\n/g, '<br/>')}
          </blockquote>
          <p style="color:#5c6b62;font-size:12px">
            ${escapeHtml(site.brandName)} — ${escapeHtml(site.email)}
          </p>
        `,
      });
    } catch (cause) {
      this.logger.warn(`Réponse de ticket non envoyée : ${String(cause)}`);
    }
  }
}

function time(value: Date | string | undefined): number {
  if (!value) return 0;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** Minuscules, accents retirés : les visiteurs écrivent avec ou sans accents. */
function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
