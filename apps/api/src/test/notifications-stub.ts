import type { FirestoreService } from '../firebase/firestore.service.js';
import { MailerService } from '../notifications/mailer.service.js';
import { SmsService } from '../notifications/sms.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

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
  const sms = new SmsService();
  return new NotificationsService(mailer, sms, firestore);
}
