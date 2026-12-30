/*
 * Service worker de NATAPHIL.
 *
 * Un site de logistique sert souvent sur un téléphone, dans un entrepôt ou sur
 * une route sans réseau. Ce fichier garde donc le site utilisable hors
 * connexion, avec trois règles simples :
 *
 *  1. **les pages déjà visitées s'ouvrent encore** (réseau d'abord, cache
 *     ensuite) — un agent qui rouvre un suivi ne voit pas une page blanche ;
 *  2. **les fichiers de l'application** (JS, CSS, polices, images) viennent du
 *     cache quand ils y sont : c'est ce qui rend le rechargement instantané et
 *     fonctionnel sans réseau ;
 *  3. **l'API n'est jamais servie depuis le cache** : une donnée métier périmée
 *     (statut d'un colis, commande) serait pire qu'une erreur. Les écrans qui
 *     peuvent s'en passer ont leur propre repli.
 *
 * Une page de secours (`/hors-ligne`) s'affiche si la page demandée n'a jamais
 * été visitée : elle explique la situation au lieu d'une erreur du navigateur.
 */

const VERSION = "mb-v1";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/hors-ligne";

/** Ressources minimales pour que la page hors-ligne s'affiche seule. */
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/icon.png"];

/** Pages utiles, préchargées : elles s'ouvrent même jamais visitées. */
const WARM_PAGES = ["/", "/suivi", "/boutique", "/boutique/panier", "/destinations", "/aide"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Chaque ressource est pré-cachée séparément : une icône manquante ne
      // doit pas empêcher la page hors-ligne d'être disponible.
      const cache = await caches.open(STATIC_CACHE);
      await Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => undefined)));

      const pages = await caches.open(PAGE_CACHE);
      await Promise.all(
        WARM_PAGES.map((url) =>
          fetch(url)
            .then((response) => (response.ok ? pages.put(url, response) : null))
            .catch(() => null),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Une requête vers l'API ou l'administration ne doit jamais venir du cache. */
function isApiRequest(url) {
  return (
    url.pathname.startsWith("/api") ||
    url.pathname.startsWith("/api-proxy") ||
    url.pathname.startsWith("/admin")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isApiRequest(url)) return;

  // Pages : réseau d'abord (contenu à jour), cache ensuite (déjà visitée),
  // page de secours en dernier recours.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(PAGE_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offline = await caches.match(OFFLINE_URL);
          return (
            offline ??
            new Response("<h1>Hors connexion</h1>", {
              status: 503,
              headers: { "content-type": "text/html; charset=utf-8" },
            })
          );
        }),
    );
    return;
  }

  // Fichiers statiques : cache d'abord, puis réseau (et on met en cache).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached ?? Response.error());
    }),
  );
});

/** Préchauffe les pages utiles dès que le navigateur est libre. */
self.addEventListener("message", (event) => {
  if (event.data !== "warm") return;
  const pages = ["/", "/suivi", "/boutique", "/boutique/panier", "/destinations", "/aide"];
  event.waitUntil(
    caches.open(PAGE_CACHE).then((cache) =>
      Promise.all(
        pages.map((page) =>
          fetch(page)
            .then((response) => (response.ok ? cache.put(page, response) : null))
            .catch(() => null),
        ),
      ),
    ),
  );
});
