/**
 * Lecture des identifiants du compte de service Firebase.
 *
 * Deux présentations sont acceptées, pour ne pas dépendre d'un collage
 * délicat dans l'interface Vercel :
 *
 *  1. `FIREBASE_SERVICE_ACCOUNT` — le JSON complet de la clé, sur une ligne ;
 *  2. trois variables séparées, plus simples à saisir :
 *     `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`.
 *
 * La clé privée colle souvent avec des `\n` littéraux (« -----BEGIN…\n… ») :
 * on les restaure systématiquement avant de la donner au SDK.
 */

export type ServiceAccountCredentials = {
  project_id: string;
  client_email: string;
  private_key: string;
  /** Mêmes valeurs en camelCase, attendues par les types de firebase-admin. */
  projectId: string;
  clientEmail: string;
  privateKey: string;
  [field: string]: unknown;
};

/** Restaure les retours à la ligne échappés d'une clé privée PEM. */
export function normalizePrivateKey(key: string): string {
  let value = key.trim();
  // Guillemets éventuels laissés autour de la valeur par le copier-coller.
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value.replace(/\\r/g, '\r').replace(/\\n/g, '\n');
}

/**
 * Renvoie les identifiants du compte de service, ou `null` si le serveur n'est
 * pas configuré (ou si la valeur fournie est inexploitable).
 */
export function readServiceAccount(): ServiceAccountCredentials | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const projectId = (parsed.project_id ?? parsed.projectId) as
        string | undefined;
      const clientEmail = (parsed.client_email ?? parsed.clientEmail) as
        string | undefined;
      const privateKey = (parsed.private_key ?? parsed.privateKey) as
        string | undefined;

      if (!projectId || !clientEmail || !privateKey) return null;

      return {
        ...parsed,
        ...withCamelCase(projectId, clientEmail, privateKey),
      };
    } catch {
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey || privateKey.trim() === '') {
    return null;
  }

  return {
    type: 'service_account',
    ...withCamelCase(projectId, clientEmail, privateKey),
  };
}

/** Assemble les deux graphies (snake_case et camelCase) d'un compte de service. */
function withCamelCase(
  projectId: string,
  clientEmail: string,
  privateKey: string,
): Pick<
  ServiceAccountCredentials,
  | 'project_id'
  | 'client_email'
  | 'private_key'
  | 'projectId'
  | 'clientEmail'
  | 'privateKey'
> {
  const key = normalizePrivateKey(privateKey);
  return {
    project_id: projectId,
    client_email: clientEmail,
    private_key: key,
    projectId,
    clientEmail,
    privateKey: key,
  };
}

/** Vrai si le serveur a de quoi parler à Firebase (sans révéler la clé). */
export function hasServiceAccount(): boolean {
  return readServiceAccount() !== null;
}
