import {
  BadRequestException,
  ForbiddenException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UploadedFile,
  Logger,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsOptional, Matches, ValidateIf } from 'class-validator';
import {
  FirebaseAuthGuard,
  ManagerGuard,
  StaffOnlyGuard,
  type AuthenticatedRequest,
} from '../firebase/auth.guard.js';
import { effectivePermissions } from '../common/permissions.js';
import { FileStorageService, type StoredFile } from './file-storage.service.js';
import { SupabaseStorageService } from './supabase-storage.service.js';
import { UploadsService } from './uploads.service.js';

/** Dossiers ouverts à l'envoi de photos. */
export const UPLOAD_FOLDERS = [
  // Logos des partenaires affichés sur la page publique (ajout admin).
  'partners',
  'shipments',
  'incidents',
  'deliveries',
  'containers',
  'customers',
  // Pièces jointes d'une demande de devis (liste de colisage, facture
  // fournisseur). Le visiteur n'a pas de compte : la photo est rangée sous
  // `draft/…` et rattachée par la référence DEV-… à l'enregistrement.
  'quotes',
  // Photo d'un article de la boutique (galerie du téléphone ou appareil photo).
  'shop',
] as const;

export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];

class UploadPhotoDto {
  @IsIn(UPLOAD_FOLDERS as unknown as string[])
  folder!: UploadFolder;

  /**
   * Colis, incident, conteneur ou client auquel la photo se rattache.
   *
   * Facultatif à l'envoi : au guichet, le colis n'a pas encore d'identifiant
   * quand l'agent photographie la marchandise. La photo est alors rangée sous
   * `draft/<identifiant de brouillon>` puis rattachée à l'enregistrement, et
   * le balayage des fichiers non référencés la supprime si le formulaire est
   * abandonné.
   */
  @ValidateIf((dto: UploadPhotoDto) => Boolean(dto.entityId))
  // Un dossier enregistré a un identifiant UUID ; un dossier en cours de
  // création n'existe pas encore et porte un identifiant de brouillon
  // (`draft-<uuid>`). Refuser le second rendait toute photo impossible depuis
  // les formulaires de création — le message « entityId must be a UUID »
  // s'affichait sous le bouton, en anglais, sans piste de correction.
  @Matches(/^(?:[0-9a-fA-F-]{36}|draft-[A-Za-z0-9-]{1,64})$/, {
    message:
      'Photo : identifiant de dossier invalide. Rechargez la page et réessayez.',
  })
  entityId?: string;

  /** Précision libre (ex. `colis`, `étiquette`, `avarie`). */
  @IsOptional()
  caption?: string;
}

/**
 * Fichier reçu (forme minimale de ce que fournit multer).
 *
 * On ne dépend pas du type global `Express.Multer.File` : la configuration
 * TypeScript du projet n'inclut pas les types Express globaux, et cette forme
 * suffit — `buffer`, `mimetype` et `originalname` sont les seuls champs lus.
 */
export type UploadedPhoto = {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
  size?: number;
};

/** Types acceptés : uniquement des images, vérifiées côté serveur. */
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
]);

/** Taille maximale : 6 Mo (photo de téléphone compressée). */
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

/**
 * Envoi de photos depuis le navigateur.
 *
 * C'est ce qui remplace le champ « Photo du colis (URL) » : l'agent choisit
 * une photo de son appareil ou de sa galerie, le fichier part ici, et c'est
 * **l'URL de notre stockage** qui est enregistrée dans le dossier.
 *
 * Le fichier est vérifié avant tout stockage : type réel (en-tête binaire,
 * pas seulement le nom), taille, et identifiant de dossier. Un fichier refusé
 * ne consomme aucune écriture.
 */
@Controller('files')
export class FilesController {
  private readonly logger = new Logger(FilesController.name);
  constructor(
    private readonly storage: FileStorageService,
    private readonly supabase: SupabaseStorageService,
    private readonly uploads: UploadsService,
  ) {}

  /**
   * Enregistre une photo, en essayant les stockages dans l'ordre.
   *
   * Firebase d'abord — c'est lui que les règles du dépôt décrivent. Mais le
   * projet de production n'a **aucun bucket** : Firebase Storage n'a jamais
   * été activé, et l'agent lisait « bucket introuvable » sans pouvoir rien y
   * faire. Supabase Storage, déjà souscrit, prend alors le relais. Si les deux
   * échouent, le message porte la cause du **premier** (Firebase), plus
   * parlante pour l'exploitant que « les deux ont échoué ».
   */
  private async storePhoto(input: {
    buffer: Buffer;
    contentType: string;
    folder: string;
    entityId: string;
    originalName?: string | null;
  }): Promise<StoredFile> {
    let firebaseError: unknown = null;
    try {
      return await this.storage.upload(input);
    } catch (error) {
      firebaseError = error;
    }

    if (this.supabase.configured) {
      try {
        const stored = await this.supabase.upload(input);
        this.logger.log(
          `Photo enregistrée sur Supabase Storage (Firebase indisponible : ${
            firebaseError instanceof Error ? firebaseError.message : String(firebaseError)
          })`,
        );
        return stored;
      } catch (error) {
        // Les deux ont échoué : on garde le message le plus utile.
        throw error;
      }
    }
    throw firebaseError;
  }

  /** Le stockage est-il branché ? (l'écran affiche alors le vrai bouton) */
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  @Post('status')
  status() {
    return {
      // `configured` reste vrai dès qu'**un** stockage fonctionne : c'est la
      // question que pose l'écran (« puis-je envoyer une photo ? »). Firebase
      // est essayé d'abord, Supabase prend le relais sinon.
      configured: this.storage.configured || this.supabase.configured,
      bucket: this.storage.bucketName ?? this.supabase.bucketName,
      maxBytes: MAX_PHOTO_BYTES,
      accepted: [...ALLOWED_TYPES],
    };
  }

  /**
   * Règle le bucket de stockage depuis l'écran d'administration.
   *
   * Le test précède l'enregistrement : un nom de bucket valide en forme mais
   * inexistant côté Firebase produirait des envois qui échouent sans raison
   * apparente. On dit donc immédiatement « ce bucket est introuvable ».
   */
  @Post('storage')
  @UseGuards(FirebaseAuthGuard, ManagerGuard('settings.manage'))
  async configureStorage(
    @Body() dto: { bucket?: string | null; verify?: boolean },
  ) {
    const name = (dto.bucket ?? '').trim();
    if (!name) {
      this.storage.setBucket(null);
      return {
        configured: this.storage.configured,
        bucket: this.storage.bucketName,
        message: 'Réglage retiré : le bucket de l’environnement est utilisé.',
      };
    }

    if (dto.verify !== false) {
      const exists = await this.storage.verifyBucket(name);
      if (!exists) {
        throw new BadRequestException(
          `Le bucket « ${name} » est introuvable : vérifiez son nom exact dans la console Firebase (onglet Storage), puis réessayez.`,
        );
      }
    }

    this.storage.setBucket(name);
    return {
      configured: this.storage.configured,
      bucket: this.storage.bucketName,
      message: 'Bucket enregistré : les photos partent maintenant vers lui.',
    };
  }

  /**
   * Envoi d'une photo.
   *
   * Deux publics, un seul point d'entrée :
   *  - le personnel (permission `shipments.status`) pour les colis, incidents,
   *    livraisons, conteneurs et clients ;
   *  - **tout compte connecté** pour le dossier `shop` : un vendeur n'est pas
   *    un membre du personnel, il n'a aucune permission de l'entreprise, et
   *    pourtant c'est lui qui photographie ses articles et son logo. Lui
   *    refuser l'envoi l'obligeait à passer par le stockage Firebase direct,
   *    avec un jeton qui expire et des erreurs silencieuses.
   *
   * Le contrôle reste strict sur le dossier : `shop` uniquement, et chaque
   * compte n'écrit que sous son propre identifiant.
   */
  @Post('photo')
  @UseGuards(FirebaseAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
    }),
  )
  async uploadPhoto(
    @UploadedFile() file: UploadedPhoto | undefined,
    @Body() dto: UploadPhotoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const shopFolder = dto.folder === 'shop';
    // Les droits du rôle comptent autant que ceux ajoutés à la main : lire
    // seulement `user.permissions` refusait l'envoi à toute l'équipe.
    const granted = effectivePermissions(
      request.user?.role as never,
      request.user?.permissions,
    );
    // Dossier des partenaires : réservé aux gestionnaires du site — un
    // fournisseur ou un client ne doit pas y déposer de logo.
    if (dto.folder === 'partners') {
      if (!granted.includes('settings.manage')) {
        throw new ForbiddenException(
          'Votre compte ne permet pas d’ajouter des partenaires.',
        );
      }
    } else if (!shopFolder && !granted.includes('shipments.status')) {
      throw new ForbiddenException(
        'Votre compte ne permet pas d’envoyer de photos dans ce dossier.',
      );
    }
    if (shopFolder && dto.entityId && dto.entityId !== request.user?.uid) {
      throw new ForbiddenException(
        'Chaque boutique range ses photos dans son propre dossier.',
      );
    }

    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'Aucun fichier reçu : choisissez une photo dans l’appareil ou la galerie.',
      );
    }

    // Le type annoncé par le navigateur est vérifié, puis **confirmé** par les
    // premiers octets du fichier : renommer un exécutable en `.jpg` ne passe pas.
    const declared = (file.mimetype ?? '').toLowerCase();
    const detected = detectImageType(file.buffer);

    if (!ALLOWED_TYPES.has(declared) || !detected) {
      throw new BadRequestException(
        'Format non accepté : envoyez une photo JPEG, PNG, WEBP ou HEIC.',
      );
    }
    if (detected !== declared && !(detected === 'image/jpeg' && declared === 'image/jpg')) {
      throw new BadRequestException(
        'Le contenu du fichier ne correspond pas à une image : envoi refusé.',
      );
    }

    const stored = await this.storePhoto({
      buffer: file.buffer,
      contentType: detected,
      folder: dto.folder,
      // Sans identifiant de dossier (création d'un colis), la photo est rangée
      // sous le brouillon : `draft` est un identifiant technique, pas un
      // chemin fourni par le client. Une photo de boutique va sous le compte
      // de son propriétaire.
      // Les partenaires restent sous le compte de leur auteur : le dossier
      // `draft` est balayé, un logo de la page publique ne doit pas l'être.
      entityId:
        shopFolder || dto.folder === 'partners'
          ? request.user!.uid
          : (dto.entityId ?? 'draft'),
      originalName: file.originalname ?? null,
    });

    // Trace de l'envoi : elle seule permet de retrouver une photo transmise
    // pour un brouillon, si le formulaire n'est jamais validé.
    const entityId = dto.entityId ?? 'draft';
    await this.uploads.record({
      stored,
      folder: dto.folder,
      entityId,
      caption: dto.caption ?? null,
      uid: request.user?.uid ?? null,
      email: request.user?.email ?? null,
    });

    return {
      ...stored,
      caption: dto.caption ?? null,
    };
  }

  /**
   * Derniers fichiers envoyés — le plus souvent « mes dernières photos ».
   *
   * Le filtre par auteur est le défaut pour un agent : chacun retrouve ses
   * propres envois sans voir ceux du voisin. La direction peut demander un
   * dossier précis (`folder`), par exemple toutes les photos d'un colis.
   */
  @Get('recent')
  @UseGuards(FirebaseAuthGuard, StaffOnlyGuard)
  async recent(
    @Req() request: AuthenticatedRequest,
    @Query('folder') folder?: string,
    @Query('entityId') entityId?: string,
    @Query('mine') mine?: string,
  ) {
    const items = await this.uploads.list({
      folder: folder || undefined,
      entityId: entityId || undefined,
      uid: mine === '0' ? undefined : request.user?.uid,
      limit: 24,
    });
    return { items };
  }

  /**
   * Pièce jointe d'une demande de devis.
   *
   * Route **publique** (le visiteur n'a pas de compte), mais verrouillée :
   *  - seules les images sont acceptées, type confirmé par les octets ;
   *  - quota serré par IP (voir le limiteur de débit) ;
   *  - le fichier part toujours sous `quotes/draft/…` : le client ne choisit
   *    ni le dossier ni la clé ;
   *  - l'URL n'est conservée que si le devis est réellement enregistré.
   */
  @Post('quote-attachment')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
    }),
  )
  async uploadQuoteAttachment(@UploadedFile() file: UploadedPhoto | undefined) {
    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'Aucun fichier reçu : choisissez une photo dans l’appareil ou la galerie.',
      );
    }
    const detected = detectImageType(file.buffer);
    const declared = (file.mimetype ?? '').toLowerCase();
    if (!detected || (declared && declared !== detected && declared !== 'image/jpg')) {
      throw new BadRequestException(
        'Format non accepté : envoyez une photo JPEG, PNG, WEBP ou HEIC.',
      );
    }
    const stored = await this.storePhoto({
      buffer: file.buffer,
      contentType: detected,
      folder: 'quotes',
      entityId: 'draft',
      originalName: file.originalname ?? null,
    });
    return { ...stored, caption: null };
  }
}

/**
 * Détecte le type réel à partir des octets d'en-tête.
 *
 * Les signatures sont volontairement minimales : on ne cherche pas à valider
 * toute la norme, seulement à empêcher qu'un fichier non-image passe pour une
 * photo parce que son extension ou son type MIME a été falsifié.
 */
export function detectImageType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG : FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG : 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP : "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  // HEIC/HEIF : boîte "ftyp" puis marque (heic, heix, mif1, msf1)
  if (buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12).toLowerCase();
    if (['heic', 'heix', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) {
      return 'image/heic';
    }
  }

  return null;
}
