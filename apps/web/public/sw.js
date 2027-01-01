/*
 * Service worker de NATAPHIL.
 *
 * Un site de logistique sert souvent sur un téléphone, dans un entrepôt ou sur
 * une route sans réseau. Ce fichier garde le site ouvrable hors connexion, avec
 * trois règles :
 *
 *  1. **les pages publiques déjà visitées s'ouvrent encore** (réseau d'abord,
 *     cache ensuite) ;
 *  2. **seuls les fichiers de l'application** (JS, CSS, polices, images) viennent
 *     du cache. Tout le reste passe au réseau sans être touché : l'API, mais
 *     aussi les données des pages (`?_rsc=…`). Les garder montrait d'anciens
 *     prix, stocks et commandes à qui revenait sur le site ;
 *  3. **aucune page personnelle n'est gardée** (administration, espaces client et
 *     boutique, connexion, suivi) : un téléphone se prête.
 *
 * Changer `VERSION` efface tout ce que les versions précédentes ont gardé.
 */

const VERSION = "mb-v2";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/hors-ligne";

/** Le minimum pour que la page hors-ligne s'affiche. */
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/icon.png"];

/** Pages gardées pour une lecture hors connexion : publiques, sans données personnelles. */
const PUBLIC_PAGES =
  /^\/(?:$|aide$|boutique(?:$|\/panier$|\/article\/|\/b\/)|conditions$|confidentialite$|destinations$|devenir-fournisseur$|tarifs$)/;

/** Nom unique à chaque version : le contenu ne change jamais. */
const IMMUTABLE = /^\/_next\/static\//;
/** Même nom, contenu qui peut changer : servi du cache, puis rafraîchi. */
const ASSET = /^\/(?:brand|photos)\/|^\/(?:icon\.png|manifest\.webmanifest)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Séparément : une icône manquante ne doit pas priver de page hors-ligne.
      const cache = await caches.open(STATIC_CACHE);
      await Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => undefined)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

/** Garde une copie, sans retarder la réponse ni échouer si l'espace manque. */
function keep(event, cacheName, response) {
  if (!response.ok || response.redirected || response.type !== "basic") return;
  const copy = response.clone();
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.put(event.request, copy))
      .catch(() => undefined),
  );
}

async function page(event, isPublic) {
  try {
    const response = await fetch(event.request);
    if (isPublic) keep(event, PAGE_CACHE, response);
    return response;
  } catch {
    const cached = isPublic ? await caches.match(event.request) : undefined;
    return (
      cached ??
      (await caches.match(OFFLINE_URL)) ??
      new Response("<h1>Hors connexion</h1>", {
        status: 503,
        headers: { "content-type": "text/html; charset=utf-8" },
      })
    );
  }
}

async function asset(event, immutable) {
  const cached = await caches.match(event.request);
  if (cached && immutable) return cached;
  const fresh = fetch(event.request).then((response) => {
    keep(event, STATIC_CACHE, response);
    return response;
  });
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => undefined));
  return cached;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(page(event, PUBLIC_PAGES.test(url.pathname)));
  } else if (IMMUTABLE.test(url.pathname)) {
    event.respondWith(asset(event, true));
  } else if (ASSET.test(url.pathname)) {
    event.respondWith(asset(event, false));
  }
});

/* ------------------------------------------------- alertes sur téléphone */

self.addEventListener("push", (event) => {
  let alert = {};
  try {
    alert = event.data?.json() ?? {};
  } catch {
    // Message illisible : le navigateur exige quand même une notification.
  }
  event.waitUntil(
    self.registration.showNotification(alert.title || "NATAPHIL GLOBAL LOGISTICS", {
      body: alert.body,
      lang: alert.lang,
      icon: "/brand/icon-192.png",
      tag: alert.tag,
      // Même étiquette : l'alerte remplace l'ancienne, mais sonne de nouveau.
      renotify: Boolean(alert.tag),
      data: { url: alert.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const home = self.location.origin;
  let target = new URL(event.notification.data?.url || "/", home);
  if (target.origin !== home) target = new URL("/", home);

  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = pages.find((client) => client.url === target.href);
      if (!open) return self.clients.openWindow(target.href);
      // Déjà ouverte : la page relit ses données sans perdre un texte en cours.
      open.postMessage("refresh");
      return open.focus();
    })(),
  );
});

/** Le navigateur renouvelle parfois l'adresse d'envoi : le site doit la connaître. */
self.addEventListener("pushsubscriptionchange", (event) => {
  const previous = event.oldSubscription;
  if (!previous) return;
  event.waitUntil(
    (async () => {
      const subscription =
        event.newSubscription ??
        (await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: previous.options.applicationServerKey,
        }));
      const { endpoint, keys } = subscription.toJSON();
      await fetch("/api-proxy/push/rotate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ previous: previous.endpoint, subscription: { endpoint, keys } }),
      });
    })(),
  );
});
