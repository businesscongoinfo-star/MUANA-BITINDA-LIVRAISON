"use client";

import { API_URL, apiFetch, callApi } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";

/** Un colis suivi sans compte, ou le compte connecté. */
export type PushTarget = { parcel: string } | "account";

/** `ios` : iPhone et iPad n'acceptent les alertes que du site installé. */
export type PushSupport = "ready" | "denied" | "ios" | "unsupported";

export function pushSupport(): PushSupport {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) {
    return Notification.permission === "denied" ? "denied" : "ready";
  }
  // Un iPad récent se présente comme un Mac : seul l'écran tactile le trahit.
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return apple ? "ios" : "unsupported";
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  // Suivre un colis est public : inutile d'attendre une session.
  const token = /^(?:account|test)/.test(path) ? await currentIdToken() : null;
  const response = await apiFetch(`${API_URL}/push/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`push ${path} : ${response.status}`);
  return (await response.json()) as T;
}

const route = (target: PushTarget) => (target === "account" ? "account" : "parcel");
const details = (target: PushTarget) =>
  target === "account" ? {} : { trackingNumber: target.parcel };

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function isPushActive(target: PushTarget): Promise<boolean> {
  if (Notification.permission !== "granted") return false;
  const subscription = await currentSubscription();
  if (!subscription) return false;
  const { active } = await call<{ active: boolean }>(`${route(target)}/status`, {
    endpoint: subscription.endpoint,
    ...details(target),
  });
  return active;
}

const bytes = (value: string) =>
  Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) =>
    char.charCodeAt(0),
  );

/** L'abonnement existant ne sert que s'il a été créé avec la clé actuelle du site. */
function madeWith(subscription: PushSubscription, key: Uint8Array): boolean {
  const used = subscription.options.applicationServerKey;
  if (!used) return false;
  const own = new Uint8Array(used);
  return own.length === key.length && own.every((byte, index) => byte === key[index]);
}

export type PushResult = "sent" | "late" | "dismissed" | "denied";

/** Demande l'accord puis abonne cet appareil, ou rend son refus. */
async function subscribeDevice(): Promise<PushSubscription | "dismissed" | "denied"> {
  // En premier : Safari n'affiche la question que juste après un toucher.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "dismissed";

  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = bytes((await call<{ key: string }>("key")).key);

  let subscription = await pushManager.getSubscription();
  if (subscription && !madeWith(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  return subscription ?? pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Alertes d'une course à moto : le lien de suivi sert d'identité. */
export async function followRide(
  ride: { reference: string; key: string },
  locale: string,
): Promise<PushResult> {
  const subscription = await subscribeDevice();
  if (typeof subscription === "string") return subscription;
  const { endpoint, keys } = subscription.toJSON();
  const { active, delivered } = await callApi<{ active: boolean; delivered: boolean }>(
    "/moto/track/follow",
    undefined,
    { body: { ...ride, subscription: { endpoint, keys }, locale } },
  );
  if (!active) {
    await subscription.unsubscribe();
    throw new Error("push : adresse expirée");
  }
  return delivered ? "sent" : "late";
}

export async function enablePush(target: PushTarget, locale: string): Promise<PushResult> {
  const subscription = await subscribeDevice();
  if (typeof subscription === "string") return subscription;

  const { endpoint, keys } = subscription.toJSON();
  const { active, delivered } = await call<{ active: boolean; delivered: boolean }>(route(target), {
    subscription: { endpoint, keys },
    locale,
    ...details(target),
  });
  if (!active) {
    // Adresse déjà morte : en repartir d'une neuve à la prochaine tentative.
    await subscription.unsubscribe();
    throw new Error("push : adresse expirée");
  }
  return delivered ? "sent" : "late";
}

export async function disablePush(target: PushTarget): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await call(`${route(target)}/remove`, { endpoint: subscription.endpoint, ...details(target) });
}

export async function testPush(): Promise<PushResult> {
  const subscription = await currentSubscription();
  if (!subscription) throw new Error("push : aucun abonnement");
  const { active, delivered } = await call<{ active: boolean; delivered: boolean }>("test", {
    endpoint: subscription.endpoint,
  });
  if (!active) throw new Error("push : adresse expirée");
  return delivered ? "sent" : "late";
}

/**
 * À la déconnexion : ce téléphone ne doit plus recevoir les nouvelles du compte.
 * Jamais bloquant, et borné : on doit pouvoir se déconnecter sans réseau.
 */
export async function forgetAccountPush(): Promise<void> {
  if (typeof navigator === "undefined" || pushSupport() !== "ready") return;
  await Promise.race([
    disablePush("account").catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, 2_000)),
  ]);
}
