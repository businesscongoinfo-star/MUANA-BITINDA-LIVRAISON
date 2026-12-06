# MUANA-BITINDA-LIVRAISON

Monorepo de la plateforme de logistique / livraison **Muana Bitinda**.

## Structure

```
apps/
  api/   NestJS 12 (ESM) + Prisma 6 + PostgreSQL   — API REST
  web/   Next.js 16 (App Router) + React 19 + Tailwind 4 — interface web
```

## Démarrage

### API (`apps/api`)

```bash
cd apps/api
cp .env.example .env      # puis renseigner DATABASE_URL et les clés Observe
npm install
npm run start:dev         # http://localhost:3001
```

Scripts utiles : `npm run build`, `npm test` (Vitest), `npm run test:e2e`, `npm run lint` (oxlint).

### Web (`apps/web`)

```bash
cd apps/web
npm install
npm run dev               # http://localhost:3000
```

## Base de données

### Provisionnement automatique (Vercel)

`apps/api/scripts/prepare-db.mjs` est exécuté par `npm run build` :

- **sans** `DATABASE_URL` → rien ne change, le mode démonstration reste actif ;
- **avec** `DATABASE_URL` → `prisma migrate deploy` puis `prisma/seed.ts`.

Un échec de migration **interrompt le déploiement** : l'API ne peut pas être
publiée en pointant vers une base non migrée. Il suffit donc d'ajouter la
variable d'environnement sur le projet Vercel `api` et de redéployer.

### Activer la base réelle sur Vercel (2 minutes)

1. Dans Supabase, copier la chaîne **Session pooler** de la base :
   `postgresql://postgres.<ref>:<mot-de-passe>@aws-0-<région>.pooler.supabase.com:5432/postgres`
2. L'ajouter sur le projet Vercel `muana-bitinda-livraison-api`
   (Settings → Environment Variables), nom `DATABASE_URL`,
   environnements *Production*, *Preview*, *Development*.
3. Redéployer (Deployments → Redeploy). Le build applique alors les migrations
   et le seed automatiquement.

L'API bascule seule du mode démonstration au mode base réelle dès que la
variable est présente : les créations (colis, clients, agences, membres)
deviennent persistantes entre les redémarrages et les réponses ne contiennent
plus `"demo": true`.

#### Si Supabase refuse la création d'un projet

Le plan gratuit limite à **2 projets** par compte — un projet simplement mis en
pause compte dedans. Message type :

> maximum limits for the number of active free projects … (2 project limit)

Il faut donc supprimer ou passer en Pro un projet existant avant d'en créer un
nouveau. Aucune manipulation côté application ne permet de contourner cette
limite.


Schéma Prisma : `apps/api/prisma/schema.prisma` (PostgreSQL).
Modèles : `Agency`, `User`, `Customer`, `Shipment`, `TrackingEvent`, `TrackingCounter`.

```bash
cd apps/api
npx prisma migrate deploy   # applique prisma/migrations
npm run db:seed            # agences, personnel et une expédition de démo
npm run db:studio          # explorateur de données
```

> Prisma est configuré avec `engine: "js"` + `@prisma/adapter-pg` : aucune
> compilation de binaire moteur n'est nécessaire (utile en CI / sandbox).

## Multi-pays et équipe

- **Pays** : chaque agence et chaque expédition porte un pays (ISO 3166-1
  alpha-2). Les colis peuvent partir et arriver hors du réseau grâce aux villes
  libres (`originCity` / `destinationCity`) ; les agences restent optionnelles.
- **Catalogue** : `packages/shared/src/countries.ts` — 249 pays (nom français,
  nom anglais, indicatif), partagé par l'API et l'interface. Filtres
  `destinationCountry` / `originCountry` sur `GET /api/shipments`, `country`
  sur les agences.
- **Équipe** (`/api/users`) : rôles `ADMIN`, `MANAGER`, `AGENT`, `COURIER`,
  **pays de travail** (tableau vide = tous les pays), **permissions
  supplémentaires** accordées par un administrateur (héritage du rôle +
  extras), activation/suspension. Répartition et couverture géographique :
  `GET /api/users/overview`.
- Automatisations (`prisma/seed.ts`) : le compte admin garde tous les droits.

## Identité visuelle

Logo officiel : « Muana Bitinda Logistique — Stockage • Préparation • Livraison
• Distribution — Brazzaville & Pointe-Noire ».

| Fichier | Usage |
|---|---|
| `apps/web/public/brand/logo.png` | Logo complet détouré (fond transparent), 900 px |
| `apps/web/public/brand/marque.svg` | Monogramme (cube jaune sur carré vert) — net à toutes les tailles, utilisé sous 64 px |
| `apps/web/public/brand/logo-plaque.jpg` | Version sur plaque noire, 1024 px (partage social `og:image`) |
| `apps/web/src/app/icon.png` | Favicon / icône d'application |
| `apps/web/public/brand/icon-192.png`, `icon-512.png` | Icônes PWA (`manifest.webmanifest`) |

Les composants `Logo` et `LogoLockup` (`apps/web/src/components/logo.tsx`)
choisissent automatiquement le monogramme ou le logo complet selon la taille.

## Interface web

| Page | Rôle |
|---|---|
| `/` | Accueil : suivi rapide + indicateurs + accès aux deux espaces |
| `/suivi?numero=MB-2026-000003` | Suivi public d'un colis (progression + historique) |
| `/client` | **Espace client** : rechercher ses colis par téléphone, historique |
| `/client/recu/:id` | **Reçu imprimable** d'une expédition |
| `/admin` | **Tableau de bord** : indicateurs, répartition par statut, dernières expéditions |
| `/admin/shipments` | Liste filtrable, recherche, pagination |
| `/admin/shipments/new` | Création d'expédition (client, trajet, colis, paiement) |
| `/admin/shipments/:id` | Fiche expédition : changement de statut, historique, clients |
| `/admin/customers` (+ `/:id`) | Fichier clients, fiche client avec ses expéditions |
| `/admin/team` (+ `/:id`) | **Équipe** : rôles, pays de travail, permissions, colis affectés |
| `/admin/agencies` | Réseau d'agences, volumes départ / arrivée, création |

> **Mode démonstration** : si `DATABASE_URL` n'est pas définie, l'API sert un
> jeu d'exemple en mémoire et accepte les écritures (création d'expédition,
> changements de statut, clients, agences). Un bandeau orange l'indique sur
> le site. Les données sont remises à zéro au redémarrage de la fonction.
> Numéros de téléphone de démonstration : `+243 810 000 020` à `… 023`.

## Endpoints principaux

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/api/agencies` | Créer une agence |
| `POST` | `/api/customers` | Créer un client |
| `POST` | `/api/shipments` | Créer une expédition (numéro `MB-AAAA-000123`) |
| `PATCH` | `/api/shipments/:id/status` | Changer le statut (transitions contrôlées) |
| `GET` | `/api/shipments/track/:numéro` | Suivi public d'un colis |
| `GET` | `/api/shipments/stats` | Indicateurs du tableau de bord |
| `GET` | `/api/shipments/couriers` | Livreurs disponibles |
| `GET` | `/api/shipments?customerId=…` | Expéditions d'un client (envoyées ou reçues) |

Documentation complète : [`docs/api.md`](docs/api.md).

## Déploiement

Deux projets Vercel sont reliés au dépôt (branche `main` en production) :

| Projet | Racine | Framework | URL |
|---|---|---|---|
| `muana-bitinda-livraison-web` | `apps/web` | Next.js | https://muana-bitinda-livraison-web.vercel.app |
| `muana-bitinda-livraison-api` | `apps/api` | Node (serverless) | https://muana-bitinda-livraison-api.vercel.app |

L'API est exposée via `apps/api/api/index.js` (handler Vercel) qui délègue à
`src/serverless.ts`, où l'instance Nest est mise en cache entre les invocations.

### Variables d'environnement à définir dans Vercel

Sur le projet **api** :

- `DATABASE_URL` — chaîne de connexion Postgres (Supabase : *Connection pooling*, port 6543)
- `CORS_ORIGINS` — ex. `https://muana-bitinda-livraison-web.vercel.app`
- `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` (optionnel)

Sur le projet **web** :

- `NEXT_PUBLIC_API_URL` — ex. `https://muana-bitinda-livraison-api.vercel.app/api`

Après avoir renseigné `DATABASE_URL`, appliquer la migration :
`npx prisma migrate deploy` (depuis `apps/api`).

## Notes

- `apps/api/.env` contient des secrets et n'est **pas** versionné ; utiliser `.env.example` comme modèle.
- L'API écoute sur `3001` et le web sur `3000` (CORS déjà configuré pour cette combinaison).
