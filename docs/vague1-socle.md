# Vague 1 — Socle multi-pays

Statut : **livré, testé, à valider visuellement en production après déploiement.**

## Ce qui est en place

### 1. Rôles et permissions (19 rôles, 17 permissions)
- `packages/shared/src/roles.ts` : source unique (`Role`, `ROLES`, `ROLE_LABELS`,
  `ROLE_DESCRIPTIONS`, `ROLE_KIND`, `Permission`, `ROLE_PERMISSIONS`,
  `effectivePermissions`, `isStaffRole`, `isAdminRole`).
- `apps/api/src/common/enums.ts` et `permissions.ts` : mirroirs serveur.
- Les 4 rôles d'origine (ADMIN, MANAGER, AGENT, COURIER) conservent exactement
  leurs droits : **aucune migration de données** n'est nécessaire. Les 15
  nouveaux rôles (super admin, admin pays, responsables logistique /
  import-export / entrepôt / livraison / finance / commercial, agent de suivi,
  service client, gestion de stock, chauffeur, partenaire, client entreprise,
  client particulier) se posent sur une fiche sans changer l'existant.

### 2. Module réseau (`/api/network`)
Pays, villes, sites (siège, bureau, agence, entrepôt, point de collecte, centre
de transit) et zones de livraison, sur la collection `agencies` déjà utilisée —
pas de collection concurrente pour les sites.

| Route | Accès |
| --- | --- |
| `GET /api/network/overview` | session |
| `GET /api/network/{countries,cities,sites,zones}` | session |
| `POST/PATCH /api/network/countries`, `cities`, `zones` | permission `network.manage` |
| `POST/PATCH /api/network/sites` | permission `agencies.manage` |

Garde-fous : code pays ISO à 2 lettres, devise normalisée en majuscules, refus
d'un site dont le pays n'est pas ouvert, refus d'un code de site en double,
ville ajoutée automatiquement au référentiel quand un site est créé. Une agence
créée avant ce module reste lisible et apparaît comme `AGENCY`.

### 3. Écran `/admin/network`
Synthèse (pays ouverts, villes, sites par type, zones, agences sans
responsable), listes, et quatre formulaires (pays, ville, site, zone).
La navigation affiche « Réseau » pour les profils de direction.

Écran Équipe : les sélecteurs de rôle proposent désormais les 15 rôles du
personnel ; les rôles partenaires / clients en sont exclus volontairement (ils
viendront avec les espaces dédiés).

### 4. Limitation de débit
`apps/api/src/common/rate-limit.interceptor.ts`, appliqué globalement :

| Route | Quota |
| --- | --- |
| `/api/public/client` (recherche par téléphone) | 20 / min / IP |
| `/api/public/track`, `/receipt` | 60 / min / IP |
| `/api/auth/bootstrap` | 5 / min / IP |
| `/api/newsletter` | 20 / min / IP |
| reste de l'API | 600 / min / IP |

Compteur en mémoire, purgé chaque minute. En serverless chaque instance a son
propre compteur : c'est une première barrière, un pare-feu en amont
(Vercel WAF / Cloudflare) reste recommandé.

## Tests effectués
- `apps/api` : `tsc --noEmit` (0 erreur), **104 tests unitaires** (dont 7 sur le
  réseau, 5 sur la limitation de débit), **34 tests e2e HTTP** (dont 4 sur le
  réseau : lecture par un agent, ouverture pays → ville → site → zone, refus
  d'un pays non ouvert, 403 pour un agent).
- `apps/web` : `tsc --noEmit` (0 erreur), `eslint` (0 erreur), script
  `check-server-actions` OK, rendu réel de `/admin/network` vérifié en
  développement avec une API de test (pays, sites, villes, zones affichés).
- `next build` échoue dans cet environnement sur `/_not-found` **avant et après
  ces changements** (rendu dynamique nécessitant l'API) : ce n'est pas une
  régression introduite ici.

## Corrections au passage
- Écran web : l'appel serveur de l'API utilisait un chemin relatif
  (`/api-proxy`) hors du navigateur, ce qui cassait toutes les pages admin en
  prévisualisation. Résolu vers l'origine du relais côté serveur.
- Tri des fiches équipe tolérant aux rôles inconnus (`roleRank`).

## À configurer côté production
- Aucune clé nouvelle n'est nécessaire pour cette vague.
- Les collections `countries`, `cities`, `zones` se créent à la première
  écriture ; rien à initialiser à la main.

## Reste à faire (vagues suivantes)
Cloisonnement des données par pays, comptes clients / partenaires, demandes
clients, import-export, entrepôts et stocks, conteneurs, finances et
tarification, interface livreur, tickets SAV, PWA complète.
