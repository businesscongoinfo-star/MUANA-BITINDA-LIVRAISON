import type { MailLocale } from './mail-layout.js';

/**
 * Textes des alertes sur téléphone.
 *
 * Une alerte s'affiche sur un écran verrouillé, parfois devant quelqu'un
 * d'autre : ni nom de client, ni montant, ni contenu de message. Elle dit ce
 * qui s'est passé, et le site dit le reste.
 */
export type PushAlert = {
  text: Record<MailLocale, { title: string; body: string }>;
  /** Page ouverte au toucher : toujours un chemin du site. */
  url: string;
  /** Une nouvelle alerte de même étiquette remplace la précédente. */
  tag: string;
};

type Texts = Record<MailLocale, string>;

/** Étapes qu'un client veut connaître : statuts du colis et passages au bureau. */
const PARCEL_STEPS: Record<string, Texts> = {
  CONFIRMED: {
    fr: 'Votre envoi est confirmé.',
    en: 'Your shipment is confirmed.',
    pt: 'O seu envio está confirmado.',
  },
  PICKED_UP: {
    fr: 'Votre colis est pris en charge.',
    en: 'We have your parcel.',
    pt: 'O seu envio está connosco.',
  },
  IN_TRANSIT: {
    fr: 'Votre colis est en route.',
    en: 'Your parcel is on its way.',
    pt: 'O seu envio está a caminho.',
  },
  DEPARTED: {
    fr: 'Votre colis est parti vers l’étape suivante.',
    en: 'Your parcel has left for its next stop.',
    pt: 'O seu envio partiu para a etapa seguinte.',
  },
  RECEIVED_AT_OFFICE: {
    fr: 'Votre colis est arrivé dans notre bureau.',
    en: 'Your parcel has reached our office.',
    pt: 'O seu envio chegou ao nosso escritório.',
  },
  READY_FOR_PICKUP: {
    fr: 'Votre colis vous attend au bureau. Venez avec une pièce d’identité.',
    en: 'Your parcel is ready at the office. Please bring an ID.',
    pt: 'O seu envio espera por si no escritório. Traga um documento de identidade.',
  },
  OUT_FOR_DELIVERY: {
    fr: 'Votre colis est en cours de livraison. Gardez votre téléphone près de vous.',
    en: 'Your parcel is out for delivery. Keep your phone close.',
    pt: 'O seu envio está em entrega. Mantenha o telefone por perto.',
  },
  DELIVERED: {
    fr: 'Votre colis est livré. Merci de votre confiance.',
    en: 'Your parcel has been delivered. Thank you.',
    pt: 'O seu envio foi entregue. Obrigado pela confiança.',
  },
  RETURNED: {
    fr: 'Votre colis est renvoyé à l’expéditeur.',
    en: 'Your parcel is being returned to the sender.',
    pt: 'O seu envio é devolvido ao remetente.',
  },
  CANCELLED: {
    fr: 'Cet envoi est annulé.',
    en: 'This shipment has been cancelled.',
    pt: 'Este envio foi cancelado.',
  },
  INCIDENT: {
    fr: 'Un problème retarde votre colis. Ouvrez le suivi pour en savoir plus.',
    en: 'A problem is delaying your parcel. Open tracking to learn more.',
    pt: 'Um problema atrasa o seu envio. Abra o rastreio para saber mais.',
  },
};

/** Après ces étapes, un colis ne bouge plus : on cesse de le suivre. */
export const FINAL_STEPS = new Set(['DELIVERED', 'RETURNED', 'CANCELLED']);

const both = (title: Texts, body: Texts): PushAlert['text'] => ({
  fr: { title: title.fr, body: body.fr },
  en: { title: title.en, body: body.en },
  pt: { title: title.pt, body: body.pt },
});

const same = (value: string): Texts => ({ fr: value, en: value, pt: value });

const parcelTitle = (number: string): Texts => ({
  fr: `Colis ${number}`,
  en: `Parcel ${number}`,
  pt: `Envio ${number}`,
});

const trackingPath = (number: string) =>
  `/suivi?numero=${encodeURIComponent(number)}`;

/** `null` pour une étape qui ne mérite pas de faire sonner un téléphone. */
export function parcelAlert(
  trackingNumber: string,
  step: string,
): PushAlert | null {
  const body = PARCEL_STEPS[step];
  if (!body) return null;
  return {
    text: both(parcelTitle(trackingNumber), body),
    url: trackingPath(trackingNumber),
    tag: `colis-${trackingNumber}`,
  };
}

/** Envoyée à l'activation : elle prouve tout de suite que le téléphone reçoit. */
export function parcelFollowedAlert(trackingNumber: string): PushAlert {
  return {
    text: both(parcelTitle(trackingNumber), {
      fr: 'Alertes activées. Vous serez prévenu à chaque étape.',
      en: 'Alerts are on. We will tell you about every step.',
      pt: 'Alertas ativados. Será avisado em cada etapa.',
    }),
    url: trackingPath(trackingNumber),
    tag: `colis-${trackingNumber}`,
  };
}

export const accountReadyAlert = (url: string): PushAlert => ({
  text: both(
    {
      fr: 'Les alertes fonctionnent',
      en: 'Alerts are working',
      pt: 'Os alertas funcionam',
    },
    {
      fr: 'Ce téléphone recevra vos prochaines nouvelles.',
      en: 'This device will receive your next updates.',
      pt: 'Este aparelho receberá as próximas novidades.',
    },
  ),
  url,
  tag: 'essai',
});

const ORDER_STEPS: Record<string, Texts> = {
  NEW: {
    fr: 'Commande enregistrée. La boutique la prépare.',
    en: 'Order received. The shop is preparing it.',
    pt: 'Encomenda registada. A loja está a prepará-la.',
  },
  CONFIRMED: {
    fr: 'Votre commande est confirmée.',
    en: 'Your order is confirmed.',
    pt: 'A sua encomenda está confirmada.',
  },
  PREPARING: {
    fr: 'Votre commande est en préparation.',
    en: 'Your order is being prepared.',
    pt: 'A sua encomenda está em preparação.',
  },
  READY: {
    fr: 'Votre commande est prête.',
    en: 'Your order is ready.',
    pt: 'A sua encomenda está pronta.',
  },
  DELIVERED: {
    fr: 'Votre commande est livrée.',
    en: 'Your order has been delivered.',
    pt: 'A sua encomenda foi entregue.',
  },
  CANCELLED: {
    fr: 'Votre commande est annulée.',
    en: 'Your order has been cancelled.',
    pt: 'A sua encomenda foi cancelada.',
  },
  PAYMENT_FAILED: {
    fr: 'Le paiement n’a pas abouti. Votre commande n’est pas validée.',
    en: 'The payment did not go through. Your order is not confirmed.',
    pt: 'O pagamento não foi concluído. A sua encomenda não está validada.',
  },
};

const orderTitle = (reference: string): Texts => ({
  fr: `Commande ${reference}`,
  en: `Order ${reference}`,
  pt: `Encomenda ${reference}`,
});

export function orderAlert(reference: string, step: string): PushAlert | null {
  const body = ORDER_STEPS[step];
  if (!body) return null;
  return {
    text: both(orderTitle(reference), body),
    url: '/compte/espace#commandes-boutique',
    tag: `commande-${reference}`,
  };
}

/** Pour la boutique et l'équipe, chacune vers son propre écran. */
export const newOrderAlert = (reference: string, url: string): PushAlert => ({
  text: both(
    { fr: 'Nouvelle commande', en: 'New order', pt: 'Nova encomenda' },
    {
      fr: `${reference} attend d’être préparée.`,
      en: `${reference} is waiting to be prepared.`,
      pt: `${reference} aguarda preparação.`,
    },
  ),
  url,
  tag: `commande-${reference}`,
});

export const orderCancelledAlert = (reference: string): PushAlert => ({
  text: both(orderTitle(reference), {
    fr: 'Commande annulée : ne la préparez plus.',
    en: 'Order cancelled: please stop preparing it.',
    pt: 'Encomenda cancelada: não a prepare.',
  }),
  url: '/fournisseur/commandes',
  tag: `commande-${reference}`,
});

/** `from` : nom de la boutique côté client ; absent côté boutique. */
export const shopMessageAlert = (
  conversationId: string,
  url: string,
  from?: string,
): PushAlert => ({
  text: both(
    from
      ? same(from)
      : {
          fr: 'Message d’un client',
          en: 'Customer message',
          pt: 'Mensagem de um cliente',
        },
    {
      fr: 'Vous avez un nouveau message.',
      en: 'You have a new message.',
      pt: 'Tem uma nova mensagem.',
    },
  ),
  url,
  tag: `message-${conversationId}`,
});

export const supportReplyAlert = (
  reference: string,
  url: string,
): PushAlert => ({
  text: both(
    {
      fr: 'Le support vous a répondu',
      en: 'Support has replied',
      pt: 'O suporte respondeu',
    },
    {
      fr: `Ouvrez la conversation ${reference}.`,
      en: `Open conversation ${reference}.`,
      pt: `Abra a conversa ${reference}.`,
    },
  ),
  url,
  tag: `support-${reference}`,
});

export const supportRequestAlert = (reference: string): PushAlert => ({
  text: both(
    {
      fr: 'Un client attend une réponse',
      en: 'A customer is waiting for a reply',
      pt: 'Um cliente espera resposta',
    },
    {
      fr: `Demande ${reference}.`,
      en: `Request ${reference}.`,
      pt: `Pedido ${reference}.`,
    },
  ),
  url: '/admin/support',
  tag: `support-${reference}`,
});

export const quoteRequestAlert = (reference: string): PushAlert => ({
  text: both(
    {
      fr: 'Nouvelle demande de devis',
      en: 'New quote request',
      pt: 'Novo pedido de orçamento',
    },
    same(reference),
  ),
  url: '/admin/quotes',
  tag: `devis-${reference}`,
});

export const teamMessageAlert = (
  threadId: string,
  author: string,
): PushAlert => ({
  text: both(same(author), {
    fr: 'Vous a écrit dans la messagerie de l’équipe.',
    en: 'Sent you a message in the team inbox.',
    pt: 'Escreveu-lhe nas mensagens da equipa.',
  }),
  url: '/admin/messages',
  tag: `equipe-${threadId}`,
});

export const deliveryAssignedAlert = (
  shipmentId: string,
  trackingNumber: string,
): PushAlert => ({
  text: both(
    {
      fr: 'Colis à livrer',
      en: 'Parcel to deliver',
      pt: 'Encomenda a entregar',
    },
    {
      fr: `${trackingNumber} vous est confié.`,
      en: `${trackingNumber} has been assigned to you.`,
      pt: `${trackingNumber} foi-lhe atribuída.`,
    },
  ),
  url: `/admin/shipments/${encodeURIComponent(shipmentId)}`,
  tag: `livraison-${trackingNumber}`,
});
