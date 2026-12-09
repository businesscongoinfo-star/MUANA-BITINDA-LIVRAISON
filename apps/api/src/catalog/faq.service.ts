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
  /**
   * Traductions facultatives, par langue.
   *
   * Le français reste la langue de saisie et la référence : une traduction
   * absente retombe sur le texte français plutôt que de laisser un trou.
   */
  translations?: Partial<Record<'en' | 'pt', { question?: string; answer?: string }>>;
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


/** Traductions de référence des questions ci-dessus (amorçage). */
const FAQ_TRANSLATIONS: Record<string, NonNullable<FaqEntry['translations']>> = {
  'Comment importer depuis la Chine ?': {
      en: {
        question: 'How do I import from China?',
        answer:
          'Send us the list of your purchases and your suppliers’ address (Guangzhou, Yiwu, Shenzhen…). We receive the goods in our consolidation warehouse, check them, weigh them and register them, then arrange air freight to Brazzaville or Pointe-Noire. You follow every step with an MB-… number.',
      },
      pt: {
        question: 'Como importar da China?',
        answer:
          'Envia-nos a lista das suas compras e o endereço dos seus fornecedores (Cantão, Yiwu, Shenzhen…). Recebemos a mercadoria no nosso armazém de agrupamento, controlamo-la, pesamo-la e registamo-la, e depois organizamos o frete aéreo para Brazzaville ou Pointe-Noire. Acompanha cada etapa com um número MB-…',
      }
  },
  'Comment faire venir un colis depuis Dubaï ?': {
      en: {
        question: 'How do I bring a parcel from Dubai?',
        answer:
          'Tell us the nature of the goods, their weight and the supplier. We send you a quote (air freight by default from the Emirates), then handle collection, packing and shipping to Congo.',
      },
      pt: {
        question: 'Como trazer uma encomenda do Dubai?',
        answer:
          'Indica-nos a natureza da mercadoria, o peso e o fornecedor. Enviamos-lhe um orçamento (frete aéreo por defeito a partir dos Emirados), depois tratamos do levantamento, da embalagem e da expedição até ao Congo.',
      }
  },
  'Comment expédier depuis la Turquie ?': {
      en: {
        question: 'How do I ship from Turkey?',
        answer:
          'The Turkey → Congo corridor is served by air freight from Istanbul and Izmir. Send a quote request with the type of goods and the volume: we reply with the mode, the indicative lead time and the price by weight or volume.',
      },
      pt: {
        question: 'Como expedir a partir da Turquia?',
        answer:
          'O corredor Turquia → Congo é servido por frete aéreo a partir de Istambul e Esmirna. Envie um pedido de orçamento com o tipo de mercadoria e o volume: respondemos com o modo, o prazo indicativo e o preço por peso ou volume.',
      }
  },
  'Comment transporter un conteneur ?': {
      en: {
        question: 'How do I ship a container?',
        answer:
          'We arrange full 20 or 40 foot containers, by sea or in groupage depending on the volume. A “container” quote request with the number of boxes, the weight and the goods is enough to receive a proposal.',
      },
      pt: {
        question: 'Como transportar um contentor?',
        answer:
          'Organizamos contentores completos de 20 ou 40 pés, em marítimo ou em agrupamento conforme o volume. Um pedido de orçamento «contentor» com o número de caixas, o peso e a mercadoria é suficiente para receber uma proposta.',
      }
  },
  'Comment fonctionne le groupage ?': {
      en: {
        question: 'How does groupage work?',
        answer:
          'Groupage means sharing a container or an air shipment with other customers: you only pay for the weight or volume of your goods. Every parcel stays identified and weighed separately on arrival.',
      },
      pt: {
        question: 'Como funciona o agrupamento?',
        answer:
          'O agrupamento consiste em partilhar um contentor ou um envio aéreo com outros clientes: paga apenas o peso ou o volume da sua mercadoria. Cada encomenda continua identificada e pesada separadamente à chegada.',
      }
  },
  'Comment suivre un colis ?': {
      en: {
        question: 'How do I track a parcel?',
        answer:
          'Enter the MB-… number given at drop-off in the site’s tracking module. You get the status, origin, destination, timestamped history and, when known, the estimated delivery date. No account needed.',
      },
      pt: {
        question: 'Como acompanhar uma encomenda?',
        answer:
          'Introduza o número MB-… entregue no balcão no módulo de rastreio do site. Obtém o estado, a origem, o destino, o histórico com datas e, quando conhecida, a data prevista de entrega. Não é necessária conta.',
      }
  },
  'Comment demander un devis ?': {
      en: {
        question: 'How do I request a quote?',
        answer:
          'The site’s quote form asks for the route, the goods, the weight, the volume and the preferred mode. You immediately receive a DEV-… reference by email, then a proposal from our team.',
      },
      pt: {
        question: 'Como pedir um orçamento?',
        answer:
          'O formulário de orçamento do site pede o percurso, a mercadoria, o peso, o volume e o modo desejado. Recebe imediatamente uma referência DEV-… por e-mail e depois uma proposta da nossa equipa.',
      }
  },
  'Comment devenir partenaire ?': {
      en: {
        question: 'How do I become a partner?',
        answer:
          'Write to us through the contact form, specifying your business (retail, e-commerce, freight agency, supplier). We review every request and get back to you to agree the terms.',
      },
      pt: {
        question: 'Como tornar-me parceiro?',
        answer:
          'Escreva-nos através do formulário de contacto indicando a sua atividade (comércio, comércio eletrónico, agência de transporte, fornecedor). Analisamos cada pedido e voltamos a contactá-lo para definir as condições.',
      }
  },
  'Quels sont les moyens de paiement disponibles ?': {
      en: {
        question: 'Which payment methods are available?',
        answer:
          'Transport is paid at the departure agency: in cash or by mobile money, depending on the methods accepted by that agency. No payment is requested on the site. The amount, any deposit and the remaining balance appear on the receipt given at drop-off.',
      },
      pt: {
        question: 'Que meios de pagamento estão disponíveis?',
        answer:
          'O transporte é pago na agência de partida: em dinheiro ou por mobile money, conforme os meios aceites pela agência em causa. Não é pedido qualquer pagamento no site. O montante, o eventual adiantamento e o saldo em falta constam do recibo entregue no balcão.',
      }
  },
  'Que se passe-t-il si mon colis prend du retard ?': {
      en: {
        question: 'What happens if my parcel is delayed?',
        answer:
          'Announced lead times are indicative: they depend on departures, customs and the road. In case of delay, the agency informs you by phone or WhatsApp and the parcel status is updated in online tracking. Contact support with your MB-… number if you hear nothing.',
      },
      pt: {
        question: 'O que acontece se a minha encomenda atrasar?',
        answer:
          'Os prazos anunciados são indicativos: dependem das partidas, das alfândegas e da estrada. Em caso de atraso, a agência avisa-o por telefone ou WhatsApp e o estado da encomenda é atualizado no rastreio em linha. Contacte o apoio com o seu número MB-… se não tiver notícias.',
      }
  },
  'Comment recevoir un colis au Congo ?': {
      en: {
        question: 'How do I receive a parcel in Congo?',
        answer:
          'Two options: collection at the agency (Brazzaville or Pointe-Noire, on presentation of the receipt or the tracking number) or home delivery, to be requested at drop-off or from your customer area.',
      },
      pt: {
        question: 'Como receber uma encomenda no Congo?',
        answer:
          'Duas possibilidades: levantamento na agência (Brazzaville ou Pointe-Noire, mediante apresentação do recibo ou do número de rastreio) ou entrega ao domicílio, a pedir no balcão ou a partir da sua área de cliente.',
      }
  },
};

/**
 * Applique la traduction demandée, champ par champ.
 *
 * Une question traduite mais pas sa réponse reste cohérente : chaque champ
 * retombe indépendamment sur le français.
 */
export function localizeFaq(entry: FaqEntry, locale?: string): FaqEntry {
  if (locale !== 'en' && locale !== 'pt') return entry;
  const translation = entry.translations?.[locale];
  if (!translation) return entry;
  return {
    ...entry,
    question: translation.question?.trim() || entry.question,
    answer: translation.answer?.trim() || entry.answer,
  };
}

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
  async list(locale: string = 'fr'): Promise<FaqEntry[]> {
    const stored = await this.readStored();
    const entries =
      stored.length === 0
        ? DEFAULT_FAQ.map((entry, index) => ({
            ...entry,
            translations: FAQ_TRANSLATIONS[entry.question],
            id: `default-${index}`,
            order: index,
          }))
        : stored
            .filter((entry) => entry.isActive !== false)
            .sort((a, b) => a.order - b.order);

    return entries.map((entry) => localizeFaq(entry, locale));
  }

  /** Liste complète pour l'administration (y compris les questions retirées). */
  async listAll(): Promise<FaqEntry[]> {
    const stored = await this.readStored();
    return stored.length === 0
      ? DEFAULT_FAQ.map((entry, index) => ({
          ...entry,
          translations: FAQ_TRANSLATIONS[entry.question],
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
      ...(dto.translations ? { translations: dto.translations } : {}),
    };

    await this.store.put(
      id,
      {
        question: entry.question,
        answer: entry.answer,
        category: entry.category,
        order: entry.order,
        isActive: entry.isActive,
        ...(entry.translations ? { translations: entry.translations } : {}),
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
      ...(dto.translations !== undefined
        ? { translations: dto.translations }
        : {}),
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
