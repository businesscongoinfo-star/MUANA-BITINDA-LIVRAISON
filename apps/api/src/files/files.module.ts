import { Module } from '@nestjs/common';
import { FileStorageService } from './file-storage.service.js';
import { FilesController } from './files.controller.js';
import { UploadsService } from './uploads.service.js';

/**
 * Envoi de photos (Firebase Storage).
 *
 * Module autonome : les dossiers métier (colis, incidents, livraisons)
 * n'envoient qu'un identifiant et une URL, ils ne connaissent ni le bucket ni
 * les règles de type de fichier.
 */
@Module({
  controllers: [FilesController],
  providers: [FileStorageService, UploadsService],
  exports: [FileStorageService, UploadsService],
})
export class FilesModule {}
