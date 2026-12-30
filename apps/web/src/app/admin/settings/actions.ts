"use server";

import { revalidatePath } from "next/cache";
import {
  ApiError,
  changePassword,
  sendTestEmail,
  sendTestSms,
  updateProfile,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { adminText } from "@/lib/i18n/screens";
import { currentLocale } from "@/lib/i18n/server";
import { explainMailFailure } from "@/lib/mail-failure";
import { saveIntegrationsApi, saveSiteSettings } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import type { SiteContact } from "@/lib/api";

/**
 * État des formulaires de Réglages.
 *
 * La valeur initiale vit dans `@/lib/action-state` : un fichier `"use server"`
 * ne peut exporter que des fonctions asynchrones.
 */
export type SettingsState = ActionState;

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Enregistre l'identité affichée (nom, téléphone) et la photo de profil. */
export async function saveProfile(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const fullName = text(formData.get("fullName"));
  const phone = text(formData.get("phone"));
  const avatarUrl = text(formData.get("avatarUrl"));

  if (fullName.length < 2) {
    return {
      error: "Le nom complet doit contenir au moins 2 caractères.",
      ok: null,
    };
  }

  if (
    avatarUrl &&
    !/^https:\/\/|^data:image\/(png|jpeg|webp);base64,/i.test(avatarUrl)
  ) {
    return {
      error: "La photo doit être une URL https:// ou une image PNG/JPEG/WebP.",
      ok: null,
    };
  }

  const session = await readSession();

  try {
    await updateProfile({ fullName, phone, avatarUrl }, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Profil non enregistré pour le moment.",
      ok: null,
    };
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  return { error: null, ok: "Profil mis à jour." };
}

/**
 * Change le mot de passe.
 *
 * En production le compte vit dans Firebase Authentication : la mise à jour
 * passe par l'API. En mode démonstration (aucune base), l'API répond qu'elle ne
 * peut pas le faire — le message remonte tel quel, sans faire croire à un succès.
 */
export async function submitPassword(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const currentPassword = text(formData.get("currentPassword"));
  const newPassword = text(formData.get("newPassword"));
  const confirm = text(formData.get("confirmPassword"));

  if (!currentPassword) {
    return { error: "Saisissez votre mot de passe actuel.", ok: null };
  }
  if (newPassword.length < 8) {
    return {
      error: "Le nouveau mot de passe doit contenir au moins 8 caractères.",
      ok: null,
    };
  }
  if (newPassword !== confirm) {
    return {
      error: "Les deux saisies du nouveau mot de passe diffèrent.",
      ok: null,
    };
  }
  if (newPassword === currentPassword) {
    return {
      error: "Le nouveau mot de passe doit être différent de l'actuel.",
      ok: null,
    };
  }

  const session = await readSession();

  try {
    const result = await changePassword(
      { currentPassword, newPassword },
      session,
    );
    return { error: null, ok: result.message || "Mot de passe mis à jour." };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Changement de mot de passe impossible pour le moment.",
      ok: null,
    };
  }
}

/**
 * Coordonnées publiques (pied de page, contact, aide, e-mails).
 *
 * Modifiables sans redéploiement : un nouveau numéro ou une adresse de support
 * doit pouvoir être publié depuis le téléphone, en déplacement.
 */
export async function saveSite(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const text_ = (key: string) => text(formData.get(key));

  const email = text_("email");
  const supportEmail = text_("supportEmail");
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(email)) {
    return { error: "L’adresse e-mail de contact est invalide.", ok: null };
  }
  if (supportEmail && !emailPattern.test(supportEmail)) {
    return { error: "L’adresse de support est invalide.", ok: null };
  }

  // Un champ obligatoire vidé doit être signalé ici : l'API refuserait de son
  // côté de publier un site sans adresse de contact.
  if (!text_("brandName")) {
    return { error: "Le nom de la marque ne peut pas être vide.", ok: null };
  }

  // Bureaux : le navigateur envoie `contact-<clé>-<champ>` plus un champ
  // `contact-order` par ligne. On reconstruit la liste dans l'ordre affiché.
  const keys = formData
    .getAll("contact-order")
    .filter((value): value is string => typeof value === "string" && value !== "");

  const contacts: SiteContact[] = [];
  for (const key of keys) {
    const label = text_(`contact-${key}-label`);
    const phone = text_(`contact-${key}-phone`);
    const whatsapp = text_(`contact-${key}-whatsapp`);
    // Une ligne entièrement vide (bureau supprimé côté client) est ignorée.
    if (!label && !phone && !whatsapp) continue;

    if (!phone) {
      return {
        error: `Numéro manquant pour « ${label || "un bureau"} ».`,
        ok: null,
      };
    }

    for (const [champ, value] of [
      ["téléphone", phone],
      ["WhatsApp", whatsapp],
    ] as const) {
      if (value && !/^\+?[\d\s().-]{6,}$/.test(value)) {
        return {
          error: `Le numéro ${champ} de « ${label || phone} » contient des caractères inattendus.`,
          ok: null,
        };
      }
    }

    contacts.push({
      label: label || phone,
      phone,
      whatsapp: whatsapp || phone,
      location: text_(`contact-${key}-location`),
      hours: text_(`contact-${key}-hours`),
    });
  }

  if (contacts.length === 0) {
    return {
      error: "Indiquez au moins un numéro joignable pour le site.",
      ok: null,
    };
  }

  const payload = {
    brandName: text_("brandName"),
    tagline: text_("tagline"),
    email,
    supportEmail: supportEmail || email,
    contacts,
    address: text_("address"),
    city: text_("city"),
    country: text_("country"),
    hours: text_("hours"),
    facebook: text_("facebook"),
    instagram: text_("instagram"),
    linkedin: text_("linkedin"),
    // Langue par défaut de la vitrine : un visiteur sans préférence la voit.
    defaultLocale:
      (["fr", "en", "pt"] as const).find(
        (code) => code === formData.get("defaultLocale"),
      ) ?? "fr",
  };

  const session = await readSession();

  try {
    await saveSiteSettings(payload, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : "Coordonnées non enregistrées pour le moment.",
      ok: null,
    };
  }

  revalidatePath("/admin/settings");
  revalidatePath("/");
  revalidatePath("/contact");
  revalidatePath("/aide");
  return {
    error: null,
    ok: "Coordonnées publiques et langue par défaut mises à jour.",
  };
}

/**
 * Test réel d'envoi d'e-mail depuis les Réglages.
 *
 * Le résultat brut du fournisseur est affiché : « envoyé » sans identifiant, ou
 * le message exact de Resend (domaine non vérifié, clé refusée…).
 */
export async function testEmail(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const to = text(formData.get("to"));

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    return { error: "Saisissez une adresse e-mail valide.", ok: null };
  }

  const session = await readSession();

  try {
    const result = await sendTestEmail(to, session);

    if (!result.sent) {
      const help = explainMailFailure({
        reason: result.reason,
        error: result.error,
        to,
        deliveredTo: result.deliveredTo,
      });
      return {
        error: `${help.title} — ${help.detail} ${help.action}`,
        ok: null,
      };
    }

    // En bac à sable, Resend n'a livré qu'au compte : le dire franchement évite
    // de croire que le client est prévenu.
    if (result.reason === "sandbox_recipient") {
      return {
        error: null,
        ok: `Message de test reçu dans ${result.deliveredTo ?? to} — mais il n'est PAS parti vers ${to}. ${explainMailFailure(
          { reason: "sandbox_recipient", to, deliveredTo: result.deliveredTo },
        ).action}`,
      };
    }

    return {
      error: null,
      ok: `Message envoyé à ${to} via Resend${result.id ? ` (id ${result.id})` : ""}.`,
    };
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? `L'API a répondu ${cause.status} : ${cause.message}`
          : "Impossible de joindre l'API.",
      ok: null,
    };
  }
}

/**
 * Enregistre les clés d'API (SMS + services personnalisés).
 *
 * Réservé au super administrateur : l'API applique elle-même le garde
 * `settings.manage`. Un champ secret **vide** conserve la valeur déjà
 * enregistrée — l'interface affiche « déjà enregistré » à la place du jeton,
 * jamais le jeton lui-même.
 */
export async function saveIntegrations(
  _previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const ids = formData
    .getAll("custom-order")
    .filter((value): value is string => typeof value === "string" && value !== "");

  const custom = ids.map((id) => ({
    id,
    name: text(formData.get(`custom-${id}-name`)),
    url: text(formData.get(`custom-${id}-url`)),
    key: text(formData.get(`custom-${id}-key`)),
  }));

  const input = {
    sms: {
      enabled: formData.get("smsEnabled") === "on",
      provider: text(formData.get("smsProvider")) || undefined,
      accountSid: text(formData.get("smsSid")) || undefined,
      authToken: text(formData.get("smsToken")) || undefined,
      from: text(formData.get("smsFrom")) || undefined,
    },
    custom,
  };

  const session = await readSession();
  const tr = adminText(await currentLocale());
  try {
    await saveIntegrationsApi(input, session);
  } catch (cause) {
    return {
      error:
        cause instanceof ApiError
          ? cause.message
          : tr("integrations/msg-erreur"),
      ok: null,
    };
  }

  revalidatePath("/admin/settings");
  return {
    error: null,
    ok: tr("integrations/msg-ok"),
  };
}

/** SMS de test : la réponse du fournisseur s'affiche telle quelle. */
export async function testSms(_previous: SettingsState, formData: FormData): Promise<SettingsState> {
  const tr = adminText(await currentLocale());
  try {
    const result = await sendTestSms(text(formData.get("to")), await readSession());
    if (result.status === "sent") {
      return { error: null, ok: `${tr("integrations/test-ok")} ${result.to}.` };
    }
    return { error: result.error ?? tr("integrations/test-rien"), ok: null };
  } catch (cause) {
    return { error: cause instanceof ApiError ? cause.message : tr("change/panne"), ok: null };
  }
}
