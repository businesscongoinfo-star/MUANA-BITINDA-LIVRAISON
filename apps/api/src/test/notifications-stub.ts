import type { FirestoreService } from '../firebase/firestore.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import { SmsService } from '../notifications/sms.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SiteService } from '../site/site.service.js';
import { IntegrationsService } from '../site/integrations.service.js';

/**
 * Notifications factices pour les tests.
 *
 * Aucun transport n'est configuré dans les tests : les services se contentent
 * de journaliser. Cette fabrique évite de répéter la construction dans chaque
 * `spec` tout en gardant exactement le code de production.
 */
export function notificationsFor(
  firestore: FirestoreService,
): NotificationsService {
  const mailer = new MailerService(firestore);
  // `IntegrationsService` lit `meta/integrations` : sans base en test, il
  // retombe sur l'environnement (aucun `TWILIO_*` → dry-run, comme avant).
  const sms = new SmsService(new IntegrationsService(firestore));
  // Aucun réglage `meta/site` en test : `SiteService` retombe sur les
  // valeurs par défaut (adresse de support et téléphone publiés).
  return new NotificationsService(mailer, sms, firestore, new SiteService(firestore));
}
