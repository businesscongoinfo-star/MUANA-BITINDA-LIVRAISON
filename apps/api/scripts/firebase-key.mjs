#!/usr/bin/env node
/**
 * Outil de mise en service : prépare la clé de compte de service Firebase pour
 * Vercel, ou vérifie qu'elle fonctionne.
 *
 *   node scripts/firebase-key.mjs <chemin/serviceAccountKey.json>
 *       Affiche les 3 variables à recopier dans Vercel et la valeur compacte de
 *       FIREBASE_SERVICE_ACCOUNT, puis teste la connexion Firestore et la
 *       présence des collections de l'application.
 *
 *   node scripts/firebase-key.mjs --verifier
 *       Relit la clé depuis l'environnement (.env ou variables du shell),
 *       sans argument : utile pour contrôler une configuration existante.
 *
 *   node scripts/firebase-key.mjs --firestore-rules
 *       Affiche le contenu de firestore.rules, à coller dans la console
 *       Firebase (Firestore → Règles → Publier).
 *
 * Aucune clé n'est écrite dans le dépôt : le fichier JSON lu est seulement
 * affiché à l'écran, et `.gitignore` exclut déjà `*service-account*.json`.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');

/** Restaure les retours à la ligne d'une clé privée PEM. */
const normalizeKey = (key) => String(key).trim().replace(/\\n/g, '\n');

function readArgvFile(file) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) {
    fail(`Fichier introuvable : ${path}`);
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    fail(`JSON illisible (${path}) : ${error.message}`);
  }
}

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

/** Lit la clé depuis l'environnement, comme le fait l'API au démarrage. */
function readFromEnv() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT?.trim()) {
    try {
      return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch {
      fail('FIREBASE_SERVICE_ACCOUNT n’est pas un JSON valide.');
    }
  }
  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } =
    process.env;
  if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
    return {
      project_id: FIREBASE_PROJECT_ID,
      client_email: FIREBASE_CLIENT_EMAIL,
      private_key: FIREBASE_PRIVATE_KEY,
    };
  }
  return null;
}

/** Charge `.env` (ou `.env.local`) sans dépendance supplémentaire. */
async function loadDotEnv() {
  for (const name of ['.env', '.env.local']) {
    const path = resolve(here, '..', name);
    if (!existsSync(path)) continue;
    try {
      const { config } = await import('dotenv');
      config({ path, quiet: true });
      return name;
    } catch {
      // dotenv absent : les variables du shell suffisent.
    }
  }
  return null;
}

/** Teste la connexion et regarde si les collections de l'app sont là. */
async function probe(credentials) {
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');

  const app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: credentials.project_id ?? credentials.projectId,
        clientEmail: credentials.client_email ?? credentials.clientEmail,
        privateKey: normalizeKey(
          credentials.private_key ?? credentials.privateKey,
        ),
      }),
      projectId: credentials.project_id ?? credentials.projectId,
    });

  const db = getFirestore(app);

  console.log('→ Connexion à Firestore…');
  const collections = ['agencies', 'customers', 'shipments', 'users'];
  for (const name of collections) {
    const snapshot = await db.collection(name).limit(1).get();
    console.log(
      `  • ${name.padEnd(10)} ${snapshot.size > 0 ? 'contient des données' : 'vide'}`,
    );
  }

  const meta = await db.collection('meta').doc('seed').get();
  console.log(
    `  • meta/seed  ${meta.exists ? 'présent (jeu de démonstration semé)' : 'absent'}`,
  );
}

const args = process.argv.slice(2);

if (args.includes('--firestore-rules')) {
  const path = resolve(root, 'firestore.rules');
  if (!existsSync(path)) fail(`firestore.rules introuvable (${path}).`);
  console.log(readFileSync(path, 'utf8'));
  process.exit(0);
}

if (args.length === 0 || args.includes('--verifier')) {
  const loaded = await loadDotEnv();
  const credentials = readFromEnv();
  if (!credentials) {
    fail(
      'Aucune clé trouvée. Passez le fichier JSON en argument :\n' +
        '  node scripts/firebase-key.mjs ~/Téléchargements/serviceAccountKey.json\n' +
        `Ou renseignez FIREBASE_* dans apps/api/.env${loaded ? ` (${loaded} chargé)` : ''}.`,
    );
  }
  console.log(
    `\nClé trouvée pour le projet « ${credentials.project_id ?? credentials.projectId} »` +
      `${loaded ? ` (via ${loaded})` : ' (variables du shell)'}.\n`,
  );
  try {
    await probe(credentials);
    console.log('\n✓ La clé fonctionne : Firestore répond.\n');
  } catch (error) {
    fail(`Échec de la connexion Firestore : ${error.message}`);
  }
  process.exit(0);
}

// --- Mode 1 : préparer depuis un fichier --------------------------------
const credentials = readArgvFile(args[0]);

const projectId = credentials.project_id ?? credentials.projectId;
const clientEmail = credentials.client_email ?? credentials.clientEmail;
const privateKey = credentials.private_key ?? credentials.privateKey;

if (!projectId || !clientEmail || !privateKey) {
  fail(
    'Ce fichier ne ressemble pas à une clé de compte de service : ' +
      'project_id, client_email et private_key sont attendus.',
  );
}

console.log(`
┌──────────────────────────────────────────────────────────────────────────┐
│  Variables à créer dans Vercel → muana-bitinda-livraison-api → Settings   │
│  → Environment Variables (Production, Preview, Development)               │
└──────────────────────────────────────────────────────────────────────────┘

Option A — trois variables (le plus sûr : pas de JSON à coller)

  FIREBASE_PROJECT_ID
  ${projectId}

  FIREBASE_CLIENT_EMAIL
  ${clientEmail}

  FIREBASE_PRIVATE_KEY
  --- voir la valeur ci-dessous, à recopier en entier ---
`);

console.log('  FIREBASE_PRIVATE_KEY =');
console.log(
  `  ${JSON.stringify(normalizeKey(privateKey))}\n` +
    '  (le JSON.stringify conserve les \\n pour que la valeur tienne sur une\n' +
    '   seule ligne dans Vercel ; ils sont restaurés au démarrage)\n',
);

console.log(
  'Option B — une seule variable, si vous préférez\n\n' +
    '  FIREBASE_SERVICE_ACCOUNT =',
);
console.log(`  ${JSON.stringify(credentials)}\n`);

// Rappel de sécurité : le fichier ne doit jamais être versionné.
const fromRepo = relative(root, resolve(process.cwd(), args[0]));
if (!fromRepo.startsWith('..')) {
  console.warn(
    `⚠ Le fichier « ${fromRepo} » se trouve dans le dépôt. Vérifiez qu’il est ` +
      'ignoré par Git (dossier à exclure), et supprimez-le après la saisie.\n',
  );
}

console.log('→ Test de la clé et de la base…\n');
try {
  await probe(credentials);
  console.log('\n✓ Clé valide et Firestore accessible.');
  console.log(
    '\nÉtapes suivantes :\n' +
      '  1. Recopier les variables ci-dessus dans Vercel, puis Deployments → Redeploy.\n' +
      '  2. Ouvrir https://muana-bitinda-livraison-api.vercel.app/api/status :\n' +
      '     la réponse doit indiquer "database": "firestore".\n' +
      '  3. Coller les règles de sécurité : node scripts/firebase-key.mjs --firestore-rules\n',
  );
} catch (error) {
  fail(
    `La clé est lisible mais Firestore a refusé la connexion : ${error.message}\n` +
      'Vérifiez que Firestore est créé dans ce projet Firebase et que le compte\n' +
      'de service n’a pas été désactivé.',
  );
}
