import { describe, expect, it } from 'vitest';
import {
  bucketCandidates,
  buildDownloadUrl,
} from './file-storage.service.js';
import { detectImageType, MAX_PHOTO_BYTES, UPLOAD_FOLDERS } from './files.controller.js';

/**
 * Contrôle du contenu avant stockage.
 *
 * La photo vient du navigateur : rien n'empêche quelqu'un de renommer un
 * fichier en `.jpg` ou de forcer le type MIME de la requête. Ces tests
 * vérifient que le serveur regarde **les octets**, pas l'étiquette.
 */

/** En-têtes réels des formats acceptés (suffisants pour la détection). */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 ', 'ascii'),
]);
const HEIC = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypheic', 'ascii'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
]);

describe('détection du type réel des photos', () => {
  it('reconnaît les formats que le guichet utilise', () => {
    expect(detectImageType(JPEG)).toBe('image/jpeg');
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(WEBP)).toBe('image/webp');
    expect(detectImageType(HEIC)).toBe('image/heic');
  });

  it('refuse un fichier qui n’est pas une image, quel que soit son nom', () => {
    // Contenu d'un script ou d'un PDF renommé « photo.jpg ».
    const script = Buffer.from('#!/bin/sh\nrm -rf /\n', 'utf8');
    const pdf = Buffer.from('%PDF-1.7\n%âãÏÓ\n', 'utf8');
    expect(detectImageType(script)).toBeNull();
    expect(detectImageType(pdf)).toBeNull();
  });

  it('refuse un fichier vide ou tronqué', () => {
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
    expect(detectImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});

describe('règles d’envoi', () => {
  it('borne la taille à 6 Mo', () => {
    // Une photo de téléphone compressée tient largement dedans ; au-delà, le
    // guichet a mieux à faire que d'attendre un envoi de 40 Mo en 3G.
    expect(MAX_PHOTO_BYTES).toBe(6 * 1024 * 1024);
  });

  it('n’accepte que les dossiers prévus', () => {
    expect([...UPLOAD_FOLDERS]).toEqual([
      // Logos des partenaires de la page publique (ajout admin).
      'partners',
      'shipments',
      'incidents',
      'deliveries',
      'containers',
      'customers',
      // Pièces jointes d'une demande de devis (document public).
      'quotes',
      // Photos d'un article publié depuis l'administration de la boutique.
      'shop',
    ]);
  });
});

describe('adresse publique des photos', () => {
  it('encode le chemin et garde le jeton', () => {
    const url = buildDownloadUrl(
      'muana-bitinda-livraison.firebasestorage.app',
      'shipments/abc/1699999999-x1y2.jpg',
      'jeton-123',
    );
    expect(url).toBe(
      'https://firebasestorage.googleapis.com/v0/b/muana-bitinda-livraison.firebasestorage.app/o/shipments%2Fabc%2F1699999999-x1y2.jpg?alt=media&token=jeton-123',
    );
    // Pas d'URL signée : rien ne périme au bout de sept jours.
    expect(url).not.toContain('X-Goog-');
  });

  it('essaie le nom explicite, puis les deux noms par défaut de Firebase', () => {
    // Un projet récent : le bucket « firebasestorage.app » existe.
    expect(bucketCandidates(undefined, 'muana-bitinda-livraison')).toEqual([
      'muana-bitinda-livraison.firebasestorage.app',
      'muana-bitinda-livraison.appspot.com',
    ]);
    // Un bucket nommé à la main passe en premier.
    expect(bucketCandidates('photos-colis', 'projet')).toEqual([
      'photos-colis',
      'projet.firebasestorage.app',
      'projet.appspot.com',
    ]);
    // Rien de configuré : aucun candidat, l'API répondra 503.
    expect(bucketCandidates(undefined, undefined)).toEqual([]);
  });
});
