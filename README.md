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
npm run start:dev         # http://localhost:3000
```

Scripts utiles : `npm run build`, `npm test` (Vitest), `npm run test:e2e`, `npm run lint` (oxlint).

### Web (`apps/web`)

```bash
cd apps/web
npm install
npm run dev               # http://localhost:3000
```

## Base de données

Le schéma Prisma se trouve dans `apps/api/prisma/schema.prisma` (datasource PostgreSQL,
aucun modèle défini pour l'instant). Après ajout de modèles :

```bash
cd apps/api
npx prisma migrate dev
```

## Notes

- `apps/api/.env` contient des secrets et n'est **pas** versionné ; utiliser `.env.example` comme modèle.
- L'API et le web écoutent tous les deux sur le port 3000 en développement — lancer l'un sur `3001`
  si vous avez besoin des deux en parallèle.
