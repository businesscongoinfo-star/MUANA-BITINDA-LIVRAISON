import { publicTrackingUrl } from '../common/public-site.js';
import type { MailAttachment } from './mailer.service.js';
import { encodeQrPng } from './qr-png.js';

/**
 * Image QR intégrée au corps de l'e-mail (`cid:qr`).
 *
 * Gmail et Outlook bloquent les images distantes mais affichent une image
 * jointe : c'est le seul moyen fiable de faire scanner le colis depuis le
 * téléphone. Un échec d'encodage ne doit jamais empêcher l'envoi.
 */
export function qrAttachment(trackingNumber: string): MailAttachment | null {
  try {
    const link = publicTrackingUrl(trackingNumber);
    return {
      filename: `qr-${trackingNumber}.png`,
      content: encodeQrPng(link),
      contentType: 'image/png',
      cid: 'qr',
    };
  } catch {
    return null;
  }
}
