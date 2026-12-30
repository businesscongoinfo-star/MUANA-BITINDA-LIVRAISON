"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { API_URL, apiFetch } from "@/lib/api";
import type { ActionState } from "@/lib/action-state";
import { readSession } from "@/lib/server-api";

/**
 * Espace fournisseur.
 *
 * Les appels passent par `/shop/vendor/*`, où la boutique est retrouvée par le
 * **compte connecté** : aucun identifiant de boutique ne vient du formulaire.
 * Un fournisseur ne peut donc agir que sur la sienne, même en modifiant la
 * page dans son navigateur.
 */

/** Nettoie une liste de photos : adresses http(s) valides, huit au plus. */
function imageList(values: FormDataEntryValue[]): string[] {
  return values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => /^https?:\/\//i.test(value) || value.startsWith("data:image/"))
    .slice(0, 8);
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function parsePriceToCents(raw: string): number | null {
  const normalised = raw.replace(/\s/g, "").replace(",", ".");
  if (!normalised) return null;
  const value = Number(normalised);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

async function send(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: Record<string, unknown>,
  success = "Enregistré.",
): Promise<ActionState> {
  const session = await readSession();
  try {
    const response = await apiFetch(`${API_URL}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(session.token ? { authorization: `Bearer ${session.token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const message = Array.isArray(payload?.message)
        ? payload.message.join(" · ")
        : (payload?.message ?? `Erreur ${response.status}`);
      return { error: message, ok: null };
    }

    // « layout » : les sous-pages aussi (catalogue, commande, fiche publique).
    revalidatePath("/fournisseur", "layout");
    revalidatePath("/boutique", "layout");
    return { error: null, ok: success };
  } catch {
    return { error: "L’API ne répond pas : rien n’a été enregistré. Réessayez.", ok: null };
  }
}

/** Ouvre la boutique du compte connecté. */
export async function createVendor(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const name = text(formData.get("name"));
  const slug = text(formData.get("slug"));
  if (name.length < 2) return { error: "Donnez un nom à votre boutique.", ok: null };
  if (slug.length < 2) return { error: "Choisissez une adresse de boutique.", ok: null };

  return send("/shop/vendor", "POST", {
    name,
    slug,
    city: text(formData.get("city")) || undefined,
    country: text(formData.get("country")) || undefined,
    phone: text(formData.get("phone")) || undefined,
    contactName: text(formData.get("contactName")) || undefined,
    description: text(formData.get("description")) || undefined,
    currency: text(formData.get("currency")) || undefined,
  });
}

/** Réglages de sa propre boutique : jamais le statut ni la commission. */
export async function saveVendorShop(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return send("/shop/vendor", "PATCH", {
    name: text(formData.get("name")) || undefined,
    description: text(formData.get("description")),
    city: text(formData.get("city")),
    country: text(formData.get("country")),
    phone: text(formData.get("phone")),
    contactName: text(formData.get("contactName")),
    email: text(formData.get("email")),
    pickupInfo: text(formData.get("pickupInfo")),
    // Le logo est une adresse d'image : vide = on retire le logo existant.
    logoUrl: text(formData.get("logoUrl")),
    bannerUrl: text(formData.get("bannerUrl")),
    accentColor: text(formData.get("accentColor")),
    open: formData.get("open") === "on",
  });
}

/**
 * Dépôt de la référence d'abonnement (virement ou Mobile Money) : l'admin
 * la valide ensuite. Aucune passerelle automatique.
 */
export async function paySubscription(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reference = text(formData.get("reference"));
  if (reference.length < 2) return { error: "Indiquez la référence du paiement.", ok: null };
  return send("/shop/vendor/subscription/pay", "POST", { reference }, "Référence transmise, en attente de validation.");
}

export type OnlinePaymentState = ActionState & { url: string | null };

/** Abonnement par Mobile Money : push au numéro, confirmation par webhook. */
export async function paySubscriptionOnline(
  _state: OnlinePaymentState,
  formData: FormData,
): Promise<OnlinePaymentState> {
  const phone = text(formData.get("phone"));
  const country = text(formData.get("country")) || "CG";
  if (country === "CG" && phone.replace(/\D/g, "").length < 6) {
    return { error: "Numéro Mobile Money requis.", ok: null, url: null };
  }
  const session = await readSession();
  try {
    const response = await apiFetch(`${API_URL}/shop/vendor/subscription/pay-online`, {
      method: "POST",
      headers: {
        // Retour de la page de paiement sur la même adresse du site.
        origin: (await headers()).get("origin") ?? "",
        "content-type": "application/json",
        ...(session.token ? { authorization: `Bearer ${session.token}` } : {}),
      },
      body: JSON.stringify({ phone, country }),
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const message = Array.isArray(payload?.message)
        ? payload.message.join(" · ")
        : (payload?.message ?? `Erreur ${response.status}`);
      return { error: message, ok: null, url: null };
    }
    const data = (await response.json().catch(() => null)) as {
      ussdCode?: string | null;
      url?: string | null;
    } | null;
    return {
      error: null,
      url: data?.url ?? null,
      ok: `Demande envoyée : validez sur votre téléphone${
        data?.ussdCode ? ` (code USSD ${data.ussdCode})` : ""
      }.`,
    };
  } catch {
    return { error: "Service injoignable. Réessayez.", ok: null, url: null };
  }
}

export async function saveVendorProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const name = text(formData.get("name"));
  if (name.length < 2) return { error: "Donnez un nom à l'article.", ok: null };

  const priceCents = parsePriceToCents(text(formData.get("price")));
  if (priceCents === null) return { error: "Indiquez un prix valide, par exemple 12,50.", ok: null };

  const stockRaw = text(formData.get("stock"));
  const stock = stockRaw === "" ? null : Number.parseInt(stockRaw, 10);
  if (stock !== null && (!Number.isFinite(stock) || stock < 0)) {
    return { error: "Le stock doit être un nombre entier positif.", ok: null };
  }

  // Les photos viennent du champ caché rempli par l'upload : une liste
  // ordonnée, la première servant de vignette. `imageUrl` reste le contrat
  // public du catalogue (vitrine, factures, e-mails), il recopie la première.
  const images = imageList(formData.getAll("images"));
  const manualImage = text(formData.get("imageUrl"));
  const cover = images[0] ?? manualImage ?? "";

  const compareAtRaw = text(formData.get("compareAt"));
  const compareAtCents = compareAtRaw === "" ? null : parsePriceToCents(compareAtRaw);
  if (compareAtRaw !== "" && compareAtCents === null) {
    return { error: "Indiquez un prix barré valide, ou laissez le champ vide.", ok: null };
  }
  if (compareAtCents !== null && compareAtCents <= priceCents) {
    return { error: "Le prix barré doit être supérieur au prix de vente.", ok: null };
  }

  const weightRaw = text(formData.get("weightGrams"));
  const weightGrams = weightRaw === "" ? null : Number.parseInt(weightRaw, 10);
  if (weightGrams !== null && (!Number.isFinite(weightGrams) || weightGrams < 0)) {
    return { error: "Le poids se saisit en grammes, par exemple 500.", ok: null };
  }

  const cargo = text(formData.get("cargoCategory"));
  // Un champ vidé part en chaîne vide (ou `null`) : c'est ainsi que l'API sait
  // qu'il faut l'effacer. `undefined` voulait dire « ne touche à rien », si bien
  // qu'une description supprimée revenait à la relecture.
  const body: Record<string, unknown> = {
    name,
    description: text(formData.get("description")),
    priceCents,
    compareAtCents,
    currency: text(formData.get("currency")) || "USD",
    category: text(formData.get("category")),
    sku: text(formData.get("sku")),
    tags: text(formData.get("tags")),
    weightGrams,
    imageUrl: cover,
    images,
    stock,
    published: formData.get("published") === "on",
    // À la création, « non précisée » se dit en n'envoyant rien.
    ...(cargo ? { cargoCategory: cargo } : id ? { cargoCategory: null } : {}),
  };

  const path = id
    ? `/shop/vendor/products/${encodeURIComponent(id)}`
    : "/shop/vendor/products";
  const state = await send(path, id ? "PATCH" : "POST", body, id ? "Article enregistré." : "Article ajouté.");
  if (id && state.error && /cargoCategory should not exist/.test(state.error)) {
    // API pas encore à jour : le reste de la fiche ne doit pas être bloqué.
    const { cargoCategory: _cargo, ...known } = body;
    void _cargo;
    return send(path, "PATCH", known, "Article enregistré.");
  }
  return state;
}

/**
 * Publie ou retire un article de la vitrine, sans toucher au reste.
 *
 * Le bouton repassait par l'enregistrement complet de la fiche : il lui
 * manquait le prix (refus) et la liste de photos (effacées).
 */
export async function toggleVendorProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Article inconnu.", ok: null };
  const published = text(formData.get("published")) === "true";
  return send(
    `/shop/vendor/products/${encodeURIComponent(id)}`,
    "PATCH",
    { published },
    published ? "Article publié." : "Article retiré de la vitrine.",
  );
}

/**
 * Ajuste le stock d'un article en un geste (+1, -1, ou valeur saisie).
 *
 * Passer par l'enregistrement complet du produit obligerait le vendeur à
 * rouvrir la fiche pour compter une boîte reçue. Le prix, la description et
 * les photos ne sont pas touchés : seul le compteur change.
 */
export async function adjustVendorStock(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Article inconnu.", ok: null };
  const raw = text(formData.get("stock"));
  const stock = Number.parseInt(raw, 10);
  if (!Number.isFinite(stock) || stock < 0 || stock > 1_000_000) {
    return { error: "Indiquez une quantité valide.", ok: null };
  }
  return send(
    `/shop/vendor/products/${encodeURIComponent(id)}`,
    "PATCH",
    { stock },
    stock === 0 ? "Article marqué en rupture." : `Stock mis à jour : ${stock}.`,
  );
}

export async function deleteVendorProduct(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Article inconnu.", ok: null };
  return send(
    `/shop/vendor/products/${encodeURIComponent(id)}`,
    "DELETE",
    undefined,
    "Article supprimé.",
  );
}

/**
 * Avancement d'une part de commande : valider / en préparation / prête.
 *
 * `CONFIRMED` est la **validation** par la boutique : elle accepte la commande
 * et s'engage à la préparer. `DELIVERED` et `CANCELLED` restent des décisions
 * de l'opérateur — la boutique ne peut pas clore une livraison qu'elle n'a pas
 * faite.
 */
export async function setVendorOrderStatus(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  const status = text(formData.get("status"));
  if (!id || !["CONFIRMED", "PREPARING", "READY"].includes(status)) {
    return { error: "Demande invalide.", ok: null };
  }
  return send(`/shop/vendor/orders/${encodeURIComponent(id)}`, "PATCH", { status });
}

/**
 * Invite un collègue et lui remet un **code d'accès**.
 *
 * C'est le parcours normal d'une boutique : le propriétaire saisit le nom et
 * l'e-mail, reçoit un code court, le dicte au collègue. Celui-ci ouvre
 * `/acces-boutique`, choisit son mot de passe, et arrive sur **son** tableau
 * de bord. Aucun compte du personnel n'est nécessaire.
 */
export async function inviteVendorTeamMember(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = text(formData.get("email")).toLowerCase();
  if (!email.includes("@")) return { error: "Indiquez l’e-mail du collègue.", ok: null };
  const role = text(formData.get("role"));
  return send(
    "/shop/vendor/team/invites",
    "POST",
    {
      email,
      fullName: text(formData.get("fullName")) || undefined,
      role: ["MANAGER", "PREPARER", "SUPPORT"].includes(role) ? role : "PREPARER",
      canManageProducts: formData.get("canManageProducts") === "on",
      canManageOrders: formData.get("canManageOrders") === "on",
      canManageSettings: formData.get("canManageSettings") === "on",
    },
    "Invitation créée : le code s’affiche ci-dessous, il ne s’affichera plus ensuite.",
  );
}

/** Annule une invitation : le code cesse de fonctionner immédiatement. */
export async function cancelVendorInvite(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Invitation inconnue.", ok: null };
  return send(
    `/shop/vendor/team/invites/${encodeURIComponent(id)}`,
    "DELETE",
    undefined,
    "Invitation annulée.",
  );
}

/** Rattache un collègue **déjà inscrit** à l'équipe de la boutique, par e-mail. */
export async function addVendorTeamMember(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = text(formData.get("email"));
  if (!email.includes("@")) return { error: "Indiquez l’e-mail du collègue.", ok: null };
  const role = text(formData.get("role"));
  return send("/shop/vendor/team", "POST", {
    email,
    role: ["MANAGER", "PREPARER", "SUPPORT"].includes(role) ? role : "PREPARER",
    canManageProducts: formData.get("canManageProducts") === "on",
    canManageOrders: formData.get("canManageOrders") === "on",
    canManageSettings: formData.get("canManageSettings") === "on",
    note: text(formData.get("note")) || undefined,
  });
}

/** Change le rôle ou les droits d'un membre déjà rattaché. */
export async function updateVendorTeamMember(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre inconnu.", ok: null };
  const role = text(formData.get("role"));
  const body: Record<string, unknown> = {
    canManageProducts: formData.get("canManageProducts") === "on",
    canManageOrders: formData.get("canManageOrders") === "on",
    canManageSettings: formData.get("canManageSettings") === "on",
  };
  if (["MANAGER", "PREPARER", "SUPPORT"].includes(role)) body.role = role;
  if (formData.get("active") !== null) body.active = formData.get("active") === "on";
  return send(`/shop/vendor/team/${encodeURIComponent(id)}`, "PATCH", body);
}

export async function removeVendorTeamMember(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = text(formData.get("id"));
  if (!id) return { error: "Membre inconnu.", ok: null };
  return send(`/shop/vendor/team/${encodeURIComponent(id)}`, "DELETE");
}
