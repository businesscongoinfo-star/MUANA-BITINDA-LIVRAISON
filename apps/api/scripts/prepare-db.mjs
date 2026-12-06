/**
 * Préparation de la base au déploiement.
 *
 * Firebase n'a pas de migration à appliquer : le schéma est implicite.
 * Ce script ne fait donc qu'un contrôle de configuration, pour éviter de
 * déployer une API qui retomberait silencieusement en mode démonstration.
 *
 * `MB_SEED=1` (optionnel) demande l'amorçage du jeu de démonstration au
 * premier démarrage : le seed est idempotent (marqueur `meta/seed`).
 */
const raw = process.env.FIREBASE_SERVICE_ACCOUNT;

if (!raw) {
  console.log(
    '[prepare-db] FIREBASE_SERVICE_ACCOUNT absente — mode démonstration conservé.',
  );
  process.exit(0);
}

try {
  const credentials = JSON.parse(raw);
  const projectId = credentials.project_id ?? credentials.projectId;
  if (!projectId || !credentials.private_key && !credentials.privateKey) {
    throw new Error('project_id ou private_key manquant');
  }
  console.log(
    `[prepare-db] Compte de service Firebase valide (projet ${projectId}).`,
  );
} catch (error) {
  console.error(
    `[prepare-db] FIREBASE_SERVICE_ACCOUNT illisible : ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exit(1);
}
