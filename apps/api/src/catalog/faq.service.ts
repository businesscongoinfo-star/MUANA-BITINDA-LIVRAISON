import { Injectable, NotFoundException } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, searchKey } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import { documentStore } from '../common/document-store.js';
import { CreateFaqDto, UpdateFaqDto } from './catalog.dto.js';

/**
 * Questions fréquentes du site.
 *
 * Contenu administrable : la lecture publique ne renvoie que les questions
 * actives, la gestion (ajout, modification, retrait) est réservée aux
 * administrateurs depuis le tableau de bord.
 *
 * **Amorçage** : tant qu'aucune question n'a été saisie, `list()` sert la
 * liste de référence ci-dessous. Elle n'est jamais écrite automatiquement en
 * base : l'administrateur reste maître du contenu publié, et peut tout
 * remplacer sans qu'un réamorçage ne réapparaisse.
 */

export type FaqEntry = {
  id: string;
  question: string;
  answer: string;
  category: string;
  order: number;
  isActive: boolean;
  /** `true` pour les questions de référence, pas encore saisies en base. */
  seeded?: boolean;
};

/**
 * Questions de démarrage.
 *
 * Elles couvrent les parcours réels du site (importer, suivre, demander un
 * devis, retirer un colis). Aucune promesse chiffrée : le délai et le tarif
 * renvoient au devis, seule réponse vérifiable.
 */
export const DEFAULT_FAQ: Omit<FaqEntry, 'id' | 'order'>[] = [
  {
    question: 'Comment importer depuis la Chine ?',
    answer:
      'Vous nous transmettez la liste de vos achats et l’adresse de vos fournisseurs (Guangzhou, Yiwu, Shenzhen…). Nous réceptionnons la marchandise dans notre entrepôt de regroupement, la contrôlons, la pesons et l’enregistrons, puis nous organisons le fret aérien vers Brazzaville ou Pointe-Noire. Vous suivez chaque étape avec un numéro MB-…',
    category: 'import',
    isActive: true,
  },
  {
    question: 'Comment faire venir un colis depuis Dubaï ?',
    answer:
      'Indiquez-nous la nature de la marchandise, son poids et le fournisseur. Nous vous communiquons un devis (fret aérien par défaut depuis les Émirats), puis nous prenons en charge l’enlèvement, l’emballage et l’expédition jusqu’au Congo.',
    category: 'import',
    isActive: true,
  },
  {
    question: 'Comment expédier depuis la Turquie ?',
    answer:
      'Le couloir Turquie → Congo est desservi en fret aérien depuis Istanbul et Izmir. Envoyez une demande de devis avec le type de marchandise et le volume : nous répondons avec le mode, le délai indicatif et le tarif au poids ou au volume.',
    category: 'import',
    isActive: true,
  },
  {
    question: 'Comment transporter un conteneur ?',
    answer:
      'Nous organisons des conteneurs complets de 20 ou 40 pieds, en maritime ou en groupage selon le volume. Une demande de devis « conteneur » avec le nombre de cartons, le poids et la marchandise suffit pour recevoir une proposition.',
    category: 'transport',
    isActive: true,
  },
  {
    question: 'Comment fonctionne le groupage ?',
    answer:
      'Le groupage consiste à partager un conteneur ou un envoi aérien avec d’autres clients : vous ne payez que le poids ou le volume de votre marchandise. Chaque colis reste identifié et pesé séparément à la réception.',
    category: 'transport',
    isActive: true,
  },
  {
    question: 'Comment suivre un colis ?',
    answer:
      'Saisissez le numéro MB-… remis au dépôt dans le module de suivi du site. Vous obtenez le statut, l’origine, la destination, l’historique horodaté et, quand elle est connue, la date de livraison estimée. Aucun compte n’est nécessaire.',
    category: 'suivi',
    isActive: true,
  },
  {
    question: 'Comment demander un devis ?',
    answer:
      'Le formulaire de devis du site vous demande le trajet, la marchandise, le poids, le volume et le mode souhaité. Vous recevez immédiatement une référence DEV-… par e-mail, puis une proposition de notre équipe.',
    category: 'devis',
    isActive: true,
  },
  {
    question: 'Comment devenir partenaire ?',
    answer:
      'Écrivez-nous via le formulaire de contact en précisant votre activité (commerce, e-commerce, agence de transport, fournisseur). Nous étudions chaque demande et revenons vers vous pour définir les conditions.',
    category: 'entreprise',
    isActive: true,
  },
  {
    question: 'Quels sont les moyens de paiement disponibles ?',
    answer:
      'Le transport se règle à l’agence de départ : en espèces ou par mobile money, selon les moyens acceptés par l’agence concernée. Aucun paiement n’est demandé sur le site. Le montant, l’acompte éventuel et le solde restant dû figurent sur le reçu remis au dépôt.',
    category: 'paiement',
    isActive: true,
  },
  {
    question: 'Que se passe-t-il si mon colis prend du retard ?',
    answer:
      'Les délais annoncés sont indicatifs : ils dépendent des départs, des douanes et de la route. En cas de retard, l’agence vous prévient par téléphone ou WhatsApp et le statut du colis est mis à jour dans le suivi en ligne. Contactez le support avec votre numéro MB-… si vous n’avez pas de nouvelles.',
    category: 'transport',
    isActive: true,
  },
  {
    question: 'Comment recevoir un colis au Congo ?',
    answer:
      'Deux possibilités : le retrait en agence (Brazzaville ou Pointe-Noire, sur présentation du reçu ou du numéro de suivi) ou la livraison à domicile, à demander lors du dépôt ou depuis votre espace client.',
    category: 'livraison',
    isActive: true,
  },
];

@Injectable()
export class FaqService {
  constructor(private readonly firestore: FirestoreService) {}

  private get store() {
    return documentStore<FaqEntry>(
      COLLECTIONS.faq,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /** Liste publique : questions actives, dans l'ordre choisi. */
  async list(): Promise<FaqEntry[]> {
    const stored = await this.readStored();
    if (stored.length === 0) {
      return DEFAULT_FAQ.map((entry, index) => ({
        ...entry,
        id: `default-${index}`,
        order: index,
      }));
    }
    return stored
      .filter((entry) => entry.isActive !== false)
      .sort((a, b) => a.order - b.order);
  }

  /** Liste complète pour l'administration (y compris les questions retirées). */
  async listAll(): Promise<FaqEntry[]> {
    const stored = await this.readStored();
    return stored.length === 0
      ? DEFAULT_FAQ.map((entry, index) => ({
          ...entry,
          id: `default-${index}`,
          order: index,
          seeded: true,
        }))
      : stored.sort((a, b) => a.order - b.order);
  }

  async create(dto: CreateFaqDto) {
    const id = newId();
    const stored = await this.readStored();
    const entry: FaqEntry = {
      id,
      question: dto.question.trim(),
      answer: dto.answer.trim(),
      category: dto.category?.trim() || 'general',
      order:
        dto.order ??
        stored.reduce((max, item) => Math.max(max, item.order ?? 0), 0) + 1,
      isActive: dto.isActive ?? true,
    };

    await this.store.put(
      id,
      {
        question: entry.question,
        answer: entry.answer,
        category: entry.category,
        order: entry.order,
        isActive: entry.isActive,
        searchKey: searchKey(entry.question),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      { merge: false },
    );

    return entry;
  }

  async update(id: string, dto: UpdateFaqDto) {
    const existing = await this.readOne(id);
    if (!existing) throw new NotFoundException('Question introuvable.');

    const changes = {
      ...(dto.question ? { question: dto.question.trim() } : {}),
      ...(dto.answer ? { answer: dto.answer.trim() } : {}),
      ...(dto.category !== undefined
        ? { category: dto.category.trim() || 'general' }
        : {}),
      ...(dto.order !== undefined ? { order: dto.order } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.question ? { searchKey: searchKey(dto.question) } : {}),
      updatedAt: new Date(),
    };

    await this.store.put(id, changes, { merge: true });
    return { ...existing, ...changes };
  }

  private async readOne(id: string) {
    if (id.startsWith('default-')) return null;
    return this.store.get(id);
  }

  private async readStored(): Promise<FaqEntry[]> {
    try {
      return await this.store.list();
    } catch {
      return [];
    }
  }
}
