/**
 * Provisionnement automatique de la base au déploiement.
 *
 * Exécuté par `npm run build` (donc par Vercel). Comportement :
 *  - `DATABASE_URL` absente  → rien n'est fait, le mode démonstration reste actif ;
 *  - `DATABASE_URL` présente → `prisma migrate deploy` puis `prisma/seed.ts`.
 *
 * Un échec de migration **casse le build** : impossible de déployer une API qui
 * pointerait vers une base non migrée.
 */
import { spawnSync } from 'node:child_process';

const url = process.env.DATABASE_URL;

if (!url) {
  console.log(
    '[prepare-db] DATABASE_URL absente — mode démonstration conservé (aucune migration).',
  );
  process.exit(0);
}

console.log('[prepare-db] DATABASE_URL détectée — application des migrations…');

const run = (command, args) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  return result.status ?? 1;
};

const migrate = run('npx', ['prisma', 'migrate', 'deploy']);
if (migrate !== 0) {
  console.error('[prepare-db] Échec de `prisma migrate deploy` — build interrompu.');
  process.exit(migrate);
}

console.log('[prepare-db] Migrations appliquées — exécution du seed…');
const seed = run('npx', ['vite-node', 'prisma/seed.ts']);
if (seed !== 0) {
  console.error('[prepare-db] Le seed a échoué (schéma migré, données de départ absentes).');
  process.exit(seed);
}

console.log('[prepare-db] Base prête : schéma + données de départ.');
