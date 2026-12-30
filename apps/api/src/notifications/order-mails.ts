import { publicSiteUrl } from '../common/public-site.js';
import { composeMail, mailLocale, type Mail, type MailLocale } from './mail-layout.js';

/**
 * E-mails d'une commande, dans la langue où le client l'a passée.
 *
 * Une commande ouvre au plus six messages : paiement demandé ou non reçu,
 * reçue, confirmée, en préparation, prête, remise ou annulée.
 */
export type OrderForMail = {
  reference: string;
  fullName: string;
  locale?: string | null;
  currency: string;
  /** Livraison à domicile ; sinon retrait au bureau. */
  delivery: boolean;
  office?: string | null;
};

const INTL = { fr: 'fr-FR', en: 'en-GB', pt: 'pt-PT' } as const;

const money = (cents: number, currency: string, locale: MailLocale) =>
  new Intl.NumberFormat(INTL[locale], {
    style: 'currency',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
  }).format(cents / 100);

const trackingHref = (reference: string) =>
  `${publicSiteUrl()}/boutique/suivi?reference=${encodeURIComponent(reference)}`;

const TEXT = {
  fr: {
    order: 'Commande',
    total: 'Total',
    subtotal: 'Sous-total',
    delivery: 'Livraison',
    pickup: 'Retrait',
    payment: 'Paiement',
    paid: 'reçu',
    cod: 'à régler au retrait ou à la livraison',
    note: 'Votre précision',
    reason: 'Motif',
    ussd: 'Code de secours',
    track: 'Suivre ma commande',
    shop: 'Revenir à la boutique',
    expired: 'délai dépassé',
    pdf: 'Le justificatif PDF est joint à ce message.',
    keep: 'Pour suivre la commande, gardez sa référence et les 4 derniers chiffres de votre téléphone.',
    received: (r: string) => `Commande ${r} enregistrée`,
    receivedTitle: 'Merci pour votre commande',
    receivedIntro: (shop: string | null) =>
      `Votre commande${shop ? ` chez ${shop}` : ''} est bien enregistrée. Nous vous écrirons à chaque étape.`,
    pay: (r: string) => `Paiement en attente : commande ${r}`,
    payTitle: 'Validez votre paiement',
    payIntro: 'Une demande Mobile Money vient d’arriver sur votre téléphone : validez-la avec votre code secret.',
    payAfter: 'Dès le paiement reçu, vous recevez votre justificatif et la boutique prépare la commande.',
    failed: (r: string) => `Paiement non reçu : commande ${r}`,
    failedTitle: 'Paiement non reçu',
    failedIntro:
      'Le paiement n’a pas abouti et la commande n’est pas préparée. Vous pouvez la repasser quand vous voulez.',
  },
  en: {
    order: 'Order',
    total: 'Total',
    subtotal: 'Subtotal',
    delivery: 'Delivery',
    pickup: 'Pickup',
    payment: 'Payment',
    paid: 'received',
    cod: 'due on pickup or delivery',
    note: 'Your note',
    reason: 'Reason',
    ussd: 'Backup code',
    track: 'Track my order',
    shop: 'Back to the shop',
    expired: 'time limit exceeded',
    pdf: 'Your PDF receipt is attached to this message.',
    keep: 'To track the order, keep its reference and the last 4 digits of your phone number.',
    received: (r: string) => `Order ${r} received`,
    receivedTitle: 'Thank you for your order',
    receivedIntro: (shop: string | null) =>
      `Your order${shop ? ` from ${shop}` : ''} has been received. We will write to you at every step.`,
    pay: (r: string) => `Payment pending: order ${r}`,
    payTitle: 'Confirm your payment',
    payIntro: 'A Mobile Money request has just reached your phone: confirm it with your PIN.',
    payAfter: 'Once the payment is received, you get your receipt and the shop prepares the order.',
    failed: (r: string) => `Payment not received: order ${r}`,
    failedTitle: 'Payment not received',
    failedIntro:
      'The payment did not go through and the order is not being prepared. You can place it again at any time.',
  },
  pt: {
    order: 'Encomenda',
    total: 'Total',
    subtotal: 'Subtotal',
    delivery: 'Entrega',
    pickup: 'Levantamento',
    payment: 'Pagamento',
    paid: 'recebido',
    cod: 'a pagar no levantamento ou na entrega',
    note: 'A sua observação',
    reason: 'Motivo',
    ussd: 'Código alternativo',
    track: 'Seguir a minha encomenda',
    shop: 'Voltar à loja',
    expired: 'prazo ultrapassado',
    pdf: 'O comprovativo em PDF está anexado a esta mensagem.',
    keep: 'Para seguir a encomenda, guarde a referência e os 4 últimos dígitos do seu telefone.',
    received: (r: string) => `Encomenda ${r} registada`,
    receivedTitle: 'Obrigado pela sua encomenda',
    receivedIntro: (shop: string | null) =>
      `A sua encomenda${shop ? ` em ${shop}` : ''} foi registada. Escrevemos-lhe em cada etapa.`,
    pay: (r: string) => `Pagamento pendente: encomenda ${r}`,
    payTitle: 'Confirme o pagamento',
    payIntro: 'Um pedido Mobile Money acabou de chegar ao seu telefone: confirme-o com o seu código secreto.',
    payAfter: 'Assim que o pagamento for recebido, envia-se o comprovativo e a loja prepara a encomenda.',
    failed: (r: string) => `Pagamento não recebido: encomenda ${r}`,
    failedTitle: 'Pagamento não recebido',
    failedIntro:
      'O pagamento não foi concluído e a encomenda não será preparada. Pode refazê-la quando quiser.',
  },
} as const;

/** Étapes annoncées au client ; `NEW` a déjà son propre message. */
export type OrderStep = 'CONFIRMED' | 'PREPARING' | 'READY' | 'DELIVERED' | 'CANCELLED';

const STEPS: Record<
  MailLocale,
  Record<OrderStep, { title: string; intro: string; atHome?: string }> & { refund: string }
> = {
  fr: {
    CONFIRMED: {
      title: 'Votre commande est confirmée',
      intro: 'Nous avons vérifié votre commande. La préparation commence bientôt.',
    },
    PREPARING: {
      title: 'Votre commande est en préparation',
      intro: 'Vos articles sont rassemblés et emballés. Nous vous écrivons dès que tout est prêt.',
    },
    READY: {
      title: 'Votre commande est prête',
      intro: 'Vous pouvez venir la retirer. Présentez la référence de la commande et une pièce d’identité.',
      atHome: 'Elle part en livraison. Gardez votre téléphone à portée : le livreur vous appelle avant de passer.',
    },
    DELIVERED: {
      title: 'Votre commande vous a été remise',
      intro: 'Merci pour votre confiance. Un problème avec un article ? Répondez simplement à ce message.',
    },
    CANCELLED: {
      title: 'Votre commande est annulée',
      intro: 'Elle ne sera ni préparée ni livrée. Si vous n’êtes pas à l’origine de cette annulation, répondez à ce message.',
    },
    refund: 'Vous aviez payé en ligne : répondez à ce message au sujet de votre remboursement.',
  },
  en: {
    CONFIRMED: {
      title: 'Your order is confirmed',
      intro: 'We have checked your order. Preparation starts soon.',
    },
    PREPARING: {
      title: 'Your order is being prepared',
      intro: 'Your items are being gathered and packed. We will write to you as soon as everything is ready.',
    },
    READY: {
      title: 'Your order is ready',
      intro: 'You can come and collect it. Bring the order reference and an ID.',
      atHome: 'It is on its way. Keep your phone close: the courier will call before arriving.',
    },
    DELIVERED: {
      title: 'Your order has been handed over',
      intro: 'Thank you for your trust. A problem with an item? Just reply to this message.',
    },
    CANCELLED: {
      title: 'Your order is cancelled',
      intro: 'It will not be prepared or delivered. If you did not ask for this, reply to this message.',
    },
    refund: 'You had paid online: reply to this message about your refund.',
  },
  pt: {
    CONFIRMED: {
      title: 'A sua encomenda está confirmada',
      intro: 'Verificámos a sua encomenda. A preparação começa em breve.',
    },
    PREPARING: {
      title: 'A sua encomenda está em preparação',
      intro: 'Os seus artigos estão a ser reunidos e embalados. Escrevemos-lhe assim que tudo estiver pronto.',
    },
    READY: {
      title: 'A sua encomenda está pronta',
      intro: 'Pode vir levantá-la. Apresente a referência da encomenda e um documento de identificação.',
      atHome: 'Segue agora para entrega. Mantenha o telefone por perto: o estafeta liga antes de chegar.',
    },
    DELIVERED: {
      title: 'A sua encomenda foi entregue',
      intro: 'Obrigado pela sua confiança. Algum problema com um artigo? Responda a esta mensagem.',
    },
    CANCELLED: {
      title: 'A sua encomenda foi cancelada',
      intro: 'Não será preparada nem entregue. Se não pediu este cancelamento, responda a esta mensagem.',
    },
    refund: 'Tinha pago online: responda a esta mensagem sobre o seu reembolso.',
  },
};

export const isOrderStep = (status: string): status is OrderStep => status in STEPS.fr && status !== 'refund';

/** Commande enregistrée : récapitulatif, avec le justificatif PDF joint. */
export function orderReceivedEmail(
  order: OrderForMail & {
    vendorName: string | null;
    lines: { name: string; quantity: number; lineTotalCents: number }[];
    deliveryCents: number;
    totalCents: number;
    paid: boolean;
    note?: string | null;
  },
): Mail {
  const locale = mailLocale(order.locale);
  const t = TEXT[locale];
  const price = (cents: number) => money(cents, order.currency, locale);
  return composeMail({
    locale,
    subject: t.received(order.reference),
    title: t.receivedTitle,
    to: order.fullName,
    paragraphs: [t.receivedIntro(order.vendorName)],
    code: { label: t.order, value: order.reference },
    rows: [
      ...order.lines.map((line) => ({
        label: `${line.quantity} × ${line.name}`,
        value: price(line.lineTotalCents),
      })),
      ...(order.deliveryCents > 0
        ? [
            { label: t.subtotal, value: price(order.totalCents - order.deliveryCents) },
            { label: t.delivery, value: price(order.deliveryCents) },
          ]
        : []),
      { label: t.total, value: price(order.totalCents), strong: true },
      { label: t.payment, value: order.paid ? t.paid : t.cod },
      ...(order.office ? [{ label: t.pickup, value: order.office }] : []),
      ...(order.note ? [{ label: t.note, value: order.note }] : []),
    ],
    button: { label: t.track, href: trackingHref(order.reference) },
    footnote: `${t.pdf} ${t.keep}`,
  });
}

/** Changement d'état décidé par l'équipe. */
export function orderStatusEmail(
  order: OrderForMail & { step: OrderStep; totalCents: number; paid: boolean },
): Mail {
  const locale = mailLocale(order.locale);
  const t = TEXT[locale];
  const step = STEPS[locale][order.step];
  const cancelled = order.step === 'CANCELLED';
  return composeMail({
    locale,
    subject: `${step.title} (${order.reference})`,
    title: step.title,
    to: order.fullName,
    paragraphs: [
      (order.delivery && step.atHome) || step.intro,
      ...(cancelled && order.paid ? [STEPS[locale].refund] : []),
    ],
    code: { label: t.order, value: order.reference },
    rows: [
      { label: t.total, value: money(order.totalCents, order.currency, locale), strong: true },
      ...(order.paid || cancelled ? [] : [{ label: t.payment, value: t.cod }]),
      ...(order.office && !order.delivery ? [{ label: t.pickup, value: order.office }] : []),
    ],
    button: cancelled
      ? { label: t.shop, href: `${publicSiteUrl()}/boutique` }
      : { label: t.track, href: trackingHref(order.reference) },
    tone: cancelled ? 'warning' : 'normal',
  });
}

/** Paiement Mobile Money demandé : le client valide sur son téléphone. */
export function paymentRequestEmail(
  order: OrderForMail & { message?: string | null; ussdCode?: string | null },
): Mail {
  const locale = mailLocale(order.locale);
  const t = TEXT[locale];
  return composeMail({
    locale,
    subject: t.pay(order.reference),
    title: t.payTitle,
    to: order.fullName,
    paragraphs: [t.payIntro, ...(order.message ? [order.message] : []), t.payAfter],
    code: { label: t.order, value: order.reference },
    rows: order.ussdCode ? [{ label: t.ussd, value: order.ussdCode }] : [],
    button: { label: t.track, href: trackingHref(order.reference) },
  });
}

/** Paiement échoué ou expiré : la commande n'est pas préparée. */
export function paymentFailedEmail(order: OrderForMail & { expired: boolean }): Mail {
  const locale = mailLocale(order.locale);
  const t = TEXT[locale];
  return composeMail({
    locale,
    subject: t.failed(order.reference),
    title: t.failedTitle,
    to: order.fullName,
    paragraphs: [t.failedIntro],
    code: { label: t.order, value: order.reference },
    rows: order.expired ? [{ label: t.reason, value: t.expired }] : [],
    button: { label: t.shop, href: `${publicSiteUrl()}/boutique` },
    tone: 'warning',
  });
}
