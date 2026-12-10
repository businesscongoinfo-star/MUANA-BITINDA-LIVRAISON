import { Injectable } from '@nestjs/common';
import { documentStore } from '../common/document-store.js';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS } from '../firebase/firestore.helpers.js';
import { newId } from '../firebase/firestore.utils.js';
import type { StoredFile } from './file-storage.service.js';

/**
 * Trace des fichiers envoyés par le personnel.
 *
 * Deux problèmes réels, que cette trace règle :
 *
 *  1. **La photo qu'on croyait perdue.** À la création d'un colis, la photo
 *     part sous un identifiant de brouillon, puis le formulaire enregistre
 *     l'URL. Si l'agent quitte l'écran, ou si la validation échoue, le fichier
 *     existe dans le stockage mais plus personne ne connaît son adresse. Une
 *     trace par envoi permet à l'écran de la retrouver et de la rattacher.
 *
 *  2. **Le contrôle.** Savoir qui a envoyé quoi, quand, et pour quel dossier,
 *     sans ouvrir la console Firebase.
 *
 * Rien de confidentiel ici : seulement l'URL, la clé de stockage, le dossier et
 * l'auteur. Le service est réservé au personnel.
 */

export type UploadRecord = {
  id: string;
  url: string;
  path: string;
  bucket: string;
  folder: string;
  /** Dossier métier visé (colis, incident…) — `draft` avant enregistrement. */
  entityId: string;
  caption: string | null;
  contentType: string;
  size: number;
  uploadedBy: string | null;
  uploadedByEmail: string | null;
  createdAt: string;
};

@Injectable()
export class UploadsService {
  constructor(private readonly firestore: FirestoreService) {}

  private get store() {
    return documentStore<UploadRecord>(
      COLLECTIONS.uploads,
      this.firestore.ready,
      () => this.firestore.client,
    );
  }

  /** Enregistre un envoi réussi. Ne lève jamais : la trace ne bloque pas l'envoi. */
  async record(input: {
    stored: StoredFile;
    folder: string;
    entityId: string;
    caption?: string | null;
    uid?: string | null;
    email?: string | null;
  }): Promise<UploadRecord | null> {
    try {
      const record: UploadRecord = {
        id: newId(),
        url: input.stored.url,
        path: input.stored.path,
        bucket: input.stored.bucket,
        folder: input.folder,
        entityId: input.entityId,
        caption: input.caption ?? null,
        contentType: input.stored.contentType,
        size: input.stored.size,
        uploadedBy: input.uid ?? null,
        uploadedByEmail: input.email ?? null,
        createdAt: new Date().toISOString(),
      };
      await this.store.put(record.id, { ...record });
      return record;
    } catch {
      return null;
    }
  }

  /** Derniers envois, du plus récent au plus ancien. */
  async list(options: {
    folder?: string;
    entityId?: string;
    uid?: string;
    limit?: number;
  } = {}): Promise<UploadRecord[]> {
    const all = await this.store.list();
    const limit = Math.min(100, Math.max(1, options.limit ?? 20));

    return all
      .filter((item) => (options.folder ? item.folder === options.folder : true))
      .filter((item) => (options.entityId ? item.entityId === options.entityId : true))
      .filter((item) => (options.uid ? item.uploadedBy === options.uid : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  /**
   * Dernières photos d'un agent pour un dossier donné.
   *
   * C'est ce qu'utilise le formulaire de création : il envoie sous un
   * identifiant de brouillon, puis retrouve l'adresse exacte sans dépendre
   * d'un état conservé dans la page.
   */
  async recentForDraft(input: { uid: string; folder: string }): Promise<UploadRecord[]> {
    return this.list({ uid: input.uid, folder: input.folder, limit: 10 });
  }
}
