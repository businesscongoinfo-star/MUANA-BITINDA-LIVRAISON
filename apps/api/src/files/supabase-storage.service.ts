import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { StoredFile, UploadInput } from './file-storage.service.js';

/**
 * Envoi des photos vers **Supabase Storage**.
 *
 * Pourquoi ce second stockage : le projet Firebase de production n'a **aucun
 * bucket** (`/api/status` le prouve : `bucketExists: false`). Firebase Storage
 * n'a donc jamais été activé, et aucune photo ne pouvait être enregistrée —
 * l'API répondait « bucket introuvable », ce qui était exact mais sans issue.
 * Ouvrir Firebase Storage demande de souscrire au forfait Blaze (carte
 * bancaire) ; l'entreprise dispose déjà d'un projet Supabase actif.
 *
 * Ici, l'écriture passe par la clé `service_role` (jamais exposée au
 * navigateur) : le bucket est privé côté écriture, et les photos sont lues par
 * leur URL publique. Une photo de colis n'est pas un secret — elle est déjà
 * montrée au client sur son bordereau — mais l'écriture reste réservée au
 * serveur.
 */

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'photos';

/** Extension déduite du type vérifié (jamais du nom fourni par le client). */
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

/**
 * Configuration Supabase lue à chaque appel.
 *
 * Pourquoi pas au chargement du module : Vercel injecte les variables après
 * l'import, et une constante figée au démarrage garderait `undefined`.
 */
export type SupabaseConfig = {
  url: string;
  key: string;
  bucket: string;
};

export function readSupabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): SupabaseConfig | null {
  const url = (
    env.SUPABASE_URL ??
    env.NEXT_PUBLIC_SUPABASE_URL ??
    ''
  ).replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY ?? '';
  if (!url || !key) return null;
  return { url, key, bucket: env.SUPABASE_STORAGE_BUCKET?.trim() || BUCKET };
}

/** Vrai si le stockage Supabase est branché sur ce serveur. */
export function supabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return readSupabaseConfig(env) !== null;
}

/** URL publique d'un objet (le bucket `photos` est public en lecture). */
export function publicUrl(
  config: Pick<SupabaseConfig, 'url' | 'bucket'>,
  path: string,
): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `${config.url}/storage/v1/object/public/${config.bucket}/${encoded}`;
}

/**
 * Traduit un refus de Supabase en cause **nommée**.
 *
 * Même exigence que pour Firebase : l'agent doit lire ce qui bloque et quoi
 * faire, jamais un « vérifiez la connexion » indifférencié.
 */
export function explainSupabaseFailure(status: number, body: string): string {
  const detail = body.toLowerCase();
  // Supabase répond 400 avec `Bucket not found` quand le bucket n'existe pas :
  // le statut seul ne le distingue pas d'un format refusé, le corps si.
  if (/bucket.*not found|no such bucket/.test(detail)) {
    return 'Le bucket de photos n’existe pas dans Supabase : créez le bucket « photos » (Storage → New bucket).';
  }
  if (status === 413 || /exceeded the maximum allowed size|payload too large/.test(detail)) {
    return 'Photo trop lourde pour le serveur (6 Mo maximum) : reprenez-la, ou choisissez une photo plus légère.';
  }
  if (status === 401 || status === 403) {
    return 'Le serveur n’a pas le droit d’écrire dans Supabase Storage : vérifiez la clé SUPABASE_SERVICE_ROLE_KEY dans Vercel.';
  }
  if (status === 404) {
    return 'Le bucket de photos est introuvable dans Supabase : vérifiez son nom (Storage → buckets).';
  }
  if (/invalid mime type|mime type .* is not supported/.test(detail)) {
    return 'Ce format d’image n’est pas accepté par le stockage : envoyez une photo JPEG, PNG ou WEBP.';
  }
  if (status >= 500) {
    return 'Supabase Storage n’a pas répondu : réessayez dans un instant. Aucune photo n’a été perdue.';
  }
  return `Envoi de la photo refusé par le stockage (${status}). ${
    body.slice(0, 160) || 'Réessayez ; si cela persiste, prévenez l’administration.'
  }`;
}

@Injectable()
export class SupabaseStorageService {
  private readonly logger = new Logger('SupabaseStorage');

  /** Le stockage Supabase est-il utilisable ? */
  get configured(): boolean {
    return supabaseConfigured();
  }

  get bucketName(): string | null {
    return readSupabaseConfig()?.bucket ?? null;
  }

  /**
   * Vérifie **sans écrire** que le bucket existe et que la clé de service y a
   * accès. Sert à la sonde publique `/api/status` : après un réglage dans
   * Vercel, on peut constater en une seconde que les photos partiront, au lieu
   * de refaire un essai au guichet.
   */
  async diagnose(): Promise<{
    configured: boolean;
    bucket: string | null;
    reachable: boolean | null;
    cause: string | null;
  }> {
    const config = readSupabaseConfig();
    if (!config) {
      return {
        configured: false,
        bucket: null,
        reachable: null,
        cause:
          'Supabase Storage n’est pas configuré sur ce serveur : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY manquent dans Vercel.',
      };
    }
    try {
      const response = await fetch(
        `${config.url}/storage/v1/bucket/${encodeURIComponent(config.bucket)}`,
        { headers: { authorization: `Bearer ${config.key}` } },
      );
      if (response.ok) {
        return { configured: true, bucket: config.bucket, reachable: true, cause: null };
      }
      const body = await response.text().catch(() => '');
      return {
        configured: true,
        bucket: config.bucket,
        reachable: false,
        cause: explainSupabaseFailure(response.status, body),
      };
    } catch (error) {
      return {
        configured: true,
        bucket: config.bucket,
        reachable: false,
        cause: `Supabase est injoignable depuis le serveur : ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }
  }

  async upload(input: UploadInput): Promise<StoredFile> {
    const config = readSupabaseConfig();
    if (!config) {
      throw new Error(
        'Supabase Storage n’est pas configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).',
      );
    }

    const extension = EXTENSIONS[input.contentType] ?? 'bin';
    const safeEntity = input.entityId.replace(/[^a-zA-Z0-9_-]/g, '');
    // Nom d'objet fabriqué côté serveur : aucun chemin fourni par le client.
    const path = `${input.folder}/${safeEntity}/${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;

    const response = await fetch(
      `${config.url}/storage/v1/object/${config.bucket}/${path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.key}`,
          'content-type': input.contentType,
          'cache-control': 'public, max-age=31536000',
          // Remplacer un objet de même nom ne doit pas être possible : le nom
          // contient un horodatage et un suffixe aléatoire.
          'x-upsert': 'false',
        },
        body: new Uint8Array(input.buffer),
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      this.logger.error(
        `Envoi vers ${config.bucket}/${path} refusé (${response.status}) : ${body.slice(0, 300)}`,
      );
      const error = new Error(explainSupabaseFailure(response.status, body));
      (error as Error & { status?: number }).status = response.status;
      (error as Error & { storageUnavailable?: boolean }).storageUnavailable =
        response.status === 401 || response.status === 403 || response.status >= 500;
      throw error;
    }

    this.logger.log(
      `Fichier stocké (Supabase) : ${path} (${Math.round(input.buffer.length / 1024)} Ko)`,
    );

    return {
      url: publicUrl(config, path),
      path,
      bucket: config.bucket,
      contentType: input.contentType,
      size: input.buffer.length,
      expiresIn: null,
    };
  }
}
