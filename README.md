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

## Endpoints principaux

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/api/agencies` | Créer une agence |
| `POST` | `/api/customers` | Créer un client |
| `POST` | `/api/shipments` | Créer une expédition (numéro `MB-AAAA-000123`) |
| `PATCH` | `/api/shipments/:id/status` | Changer le statut (transitions contrôlées) |
| `GET` | `/api/shipments/track/:numéro` | Suivi public d'un colis |

Documentation complète : [`docs/api.md`](docs/api.md).

## Notes

- `apps/api/.env` contient des secrets et n'est **pas** versionné ; utiliser `.env.example` comme modèle.
- L'API écoute sur `3001` et le web sur `3000` (CORS déjà configuré pour cette combinaison).
