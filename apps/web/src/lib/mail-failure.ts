/**
 * Traduction des échecs d'envoi pour l'agent du guichet.
 *
 * Resend répond en anglais avec du JSON technique (« You can only send testing
 * emails to your own email address… »). Affiché tel quel, l'agent croit à une
 * panne alors qu'il s'agit d'un réglage : un domaine d'envoi non vérifié.
 * Ces fonctions transforment la cause en une phrase et une action.
 */

export type MailFailureReason =
  | "sandbox_recipient"
  | "domain_unverified"
  | "missing_transport"
  | "invalid_key"
  | "rate_limited"
  | "unknown";

/** Reconnaît la cause depuis le message brut (API plus ancienne comprise). */
export function mailFailureReason(
  reason?: MailFailureReason | null,
  error?: string | null,
): MailFailureReason {
  if (reason) return reason;
  const text = (error ?? "").toLowerCase();
  if (!text) return "unknown";
  if (text.includes("only send testing emails") || text.includes("own email address")) {
    return "sandbox_recipient";
  }
  if (text.includes("not verified")) return "domain_unverified";
  if (text.includes("api key") || text.includes("unauthorized")) return "invalid_key";
  if (text.includes("rate limit") || text.includes("too many")) return "rate_limited";
  return "unknown";
}

export type MailFailureHelp = {
  /** Titre court, en français. */
  title: string;
  /** Ce qui s'est réellement passé. */
  detail: string;
  /** Ce qu'il faut faire pour que l'e-mail parte au client. */
  action: string;
  /** L'envoi a-t-il été redirigé vers le compte (message de test reçu) ? */
  redirected: boolean;
};

export function explainMailFailure(input: {
  reason?: MailFailureReason | null;
  error?: string | null;
  to?: string | null;
  deliveredTo?: string | null;
}): MailFailureHelp {
  const reason = mailFailureReason(input.reason, input.error);
  const delivered = input.deliveredTo ?? null;
  const redirected = Boolean(delivered && input.to && delivered !== input.to);

  switch (reason) {
    case "sandbox_recipient":
      return {
        title: "Adresse de test Resend : le client n’a pas reçu le message",
        detail: redirected
          ? `Resend n’accepte que l’adresse du compte tant qu’aucun domaine n’est vérifié. Le message a donc été envoyé à ${delivered}, pas à ${input.to}.`
          : "Resend n’accepte que l’adresse du compte tant qu’aucun domaine d’envoi n’est vérifié.",
        action:
          "Vérifiez le domaine dans Resend (Domains → Add domain → muana-bitinda.com), puis remplacez MAIL_FROM par une adresse de ce domaine. Les e-mails partiront alors à vos clients.",
        redirected,
      };
    case "domain_unverified":
      return {
        title: "Domaine d’envoi non vérifié dans Resend",
        detail:
          "Resend refuse l’expéditeur tant que son domaine n’est pas validé (enregistrements DNS).",
        action:
          "Dans Resend → Domains, ajoutez le domaine puis recopiez les enregistrements DNS (SPF, DKIM) chez votre hébergeur. L’état doit passer à « Verified ».",
        redirected: false,
      };
    case "missing_transport":
      return {
        title: "Aucun service d’envoi configuré",
        detail: "Ni RESEND_API_KEY ni SMTP ne sont présents côté serveur.",
        action:
          "Renseignez RESEND_API_KEY (ou SMTP_HOST/SMTP_USER/SMTP_PASS) dans Vercel, puis redéployez l’API.",
        redirected: false,
      };
    case "invalid_key":
      return {
        title: "Clé Resend refusée",
        detail: "Le fournisseur rejette la clé ou ses droits d’envoi.",
        action:
          "Créez une nouvelle clé « Sending access » dans Resend, mettez-la dans RESEND_API_KEY puis redéployez.",
        redirected: false,
      };
    case "rate_limited":
      return {
        title: "Quota d’envoi atteint chez Resend",
        detail: "Trop de messages envoyés sur la période autorisée.",
        action: "Attendez la fin de la fenêtre ou augmentez le plan Resend.",
        redirected: false,
      };
    default:
      return {
        title: "Envoi refusé par le fournisseur",
        detail: input.error ?? "Le fournisseur n’a pas communiqué de raison.",
        action:
          "Vérifiez l’adresse du destinataire, puis testez depuis Réglages → Notifications.",
        redirected: false,
      };
  }
}
