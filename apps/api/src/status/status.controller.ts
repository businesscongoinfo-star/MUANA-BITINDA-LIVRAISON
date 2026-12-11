import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { FirestoreService } from '../firebase/firestore.service.js';
import { hasServiceAccount } from '../firebase/credentials.js';
import { FileStorageService } from '../files/file-storage.service.js';
import { SupabaseStorageService } from '../files/supabase-storage.service.js';

/**
 * Contrôle de configuration, public et sans secret.
 *
 * Une fois la clé de compte de service ajoutée dans Vercel, il faut pouvoir
 * vérifier en une seconde qu'elle a bien été prise en compte — sans passer par
 * l'espace d'administration. Cette route ne révèle que des booléens.
 *
 *   GET https://muana-bitinda-livraison-api.vercel.app/api/status
 */
@Controller('status')
export class StatusController {
  constructor(
    private readonly firestore: FirestoreService,
    private readonly storage: FileStorageService,
    private readonly supabase: SupabaseStorageService,
  ) {}

  @Get()
  async status(@Res({ passthrough: true }) response: Response) {
    const configured = hasServiceAccount() || this.firestore.ready;

    // 503 quand la base n'est pas branchée : la supervision peut alerter.
    response.status(configured ? 200 : 503);

    return {
      database: this.firestore.ready ? 'firestore' : 'demo',
      configured,
      message: configured
        ? 'Firebase est configuré : les données sont persistées dans Firestore.'
        : 'Firebase n’est pas encore configuré sur ce serveur : les données affichées sont celles du jeu de démonstration et les écritures ne sont pas conservées.',
      hint: configured
        ? null
        : 'Renseigner FIREBASE_SERVICE_ACCOUNT (JSON sur une ligne) ou FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY dans Vercel, puis redéployer.',
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      // État réel du stockage des photos : bucket trouvé, écriture autorisée.
      // Aucun octet n'est écrit, aucun secret n'est révélé.
      // Stockage des photos : Firebase d'abord (règles du dépôt), Supabase en
      // secours. Les deux sont sondés : celui qui répond est celui qui sert.
      supabaseStorage: await this.supabase.diagnose().catch(
        (error: unknown): { cause: string } => ({
          cause: error instanceof Error ? error.message : String(error),
        }),
      ),
      storage: await this.storage.diagnose().catch(
        (error: unknown): { cause: string } => ({
          cause: error instanceof Error ? error.message : String(error),
        }),
      ),
    };
  }
}
