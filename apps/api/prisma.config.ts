import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Prisma 6.19 — moteur "js" : les migrations passent par l'adaptateur `pg`
 * (driver pur JavaScript) au lieu du binaire schema-engine.
 * Utile en CI / sandbox où `binaries.prisma.sh` n'est pas accessible.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  experimental: {
    adapter: true,
  },
  migrations: {
    path: 'prisma/migrations',
    seed: 'vite-node prisma/seed.ts',
  },
  engine: 'js',
  adapter: async () =>
    new PrismaPg({
      connectionString: process.env.DATABASE_URL,
    }),
});
