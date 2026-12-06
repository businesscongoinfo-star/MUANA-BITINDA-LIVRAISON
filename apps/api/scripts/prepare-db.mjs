/**
 * Préparation de la base au déploiement.
 *
 * Firebase n'a pas de migration à appliquer : le schéma est implicite.
 * Ce script ne fait donc qu'un contrôle de configuration, pour éviter de
 * déployer une API qui retomberait silencieusement en mode démonstration.
 *
 * Deux présentations équivalentes, comme dans `src/firebase/credentials.ts` :
 *  - FIREBASE_SERVICE_ACCOUNT (JSON complet, une ligne) ;
 *  - FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.
 *
 * `MB_SEED_IF_EMPTY=1` (optionnel) demande l'amorçage du jeu de démonstration
 * au premier démarrage : le seed est idempotent (marqueur `meta/seed`).
 */
const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();

/** @param {{project_id?: string, client_email?: string, private_key?: string}} credentials */
function check(credentials, source) {
  const projectId = credentials.project_id ?? credentials.projectId;
  const clientEmail = credentials.client_email ?? credentials.clientEmail;
  const privateKey = credentials.private_key ?? credentials.privateKey;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('project_id, client_email ou private_key manquant');
  }
  if (!privateKey.includes('BEGIN PRIVATE KEY')) {
    throw new Error('private_key ne ressemble pas à une clé PEM');
  }

  console.log(
    `[prepare-db] Compte de service Firebase valide (projet ${projectId}, via ${source}).`,
  );
}

if (raw) {
  try {
    check(JSON.parse(raw), 'FIREBASE_SERVICE_ACCOUNT');
  } catch (error) {
    console.error(
      `[prepare-db] FIREBASE_SERVICE_ACCOUNT illisible : ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    process.exit(1);
  }
} else if (
  process.env.FIREBASE_PROJECT_ID &&
  process.env.FIREBASE_CLIENT_EMAIL &&
  process.env.FIREBASE_PRIVATE_KEY
) {
  try {
    check(
      {
        project_id: process.env.FIREBASE_PROJECT_ID,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      },
      'FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY',
    );
  } catch (error) {
    console.error(
      `[prepare-db] Variables Firebase séparées illisibles : ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    process.exit(1);
  }
} else {
  console.log(
    '[prepare-db] Aucune clé de compte de service — mode démonstration conservé.',
  );
}
