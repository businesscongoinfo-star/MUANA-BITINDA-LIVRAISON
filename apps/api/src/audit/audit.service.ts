import { Injectable } from '@nestjs/common';
import { FirestoreService } from '../firebase/firestore.service.js';
import { COLLECTIONS, toPlain } from '../firebase/firestore.helpers.js';
import { readAll } from '../firebase/firestore.utils.js';
import { isDemoMode } from '../common/demo-data.js';
import { demoAudit } from '../agencies/agencies.service.js';

/**
 * Historique des actions sensibles.
 *
 * Collection `audit` : une ligne par correction (prix, poids, statut, fiche
 * client). Elle répond à « qui a modifié ce colis, et quand ? » — question qui
 * revient dès qu'un montant change après le départ.
 *
 * Les écritures sont *best-effort* (voir `appendAudit`) : l'historique ne doit
 * jamais empêcher une opération métier d'aboutir. On expose donc la lecture,
 * avec une pagination simple et un filtre par texte.
 */

export type AuditEntry = {
  id: string;
  action: string;
  target: string | null;
  fields: string[];
  /** Précision libre, affichée sous la cible (ex. sort d'un historique). */
  detail?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  createdAt: string | null;
};

const ACTION_LABELS: Record<string, string> = {
  'shipment.update': 'Correction d’expédition',
  'shipment.status': 'Changement de statut',
  'shipment.deliver': 'Colis remis',
  'customer.update': 'Modification de fiche client',
  'user.create': 'Création de membre',
  'user.update': 'Modification de membre',
  'user.2fa.enable': 'Double authentification activée',
  'user.2fa.disable': 'Double authentification désactivée',
  'user.2fa.reset': 'Double authentification réinitialisée',
  'customer.delete': 'Compte client supprimé par son titulaire',
  'site.update': 'Mise à jour des informations du site',
  'agency.delete': 'Suppression d’une agence',
  'payout.send': 'Décaissement envoyé',
  'payout.settle': 'Virement enregistré',
  'fx.update': 'Taux et frais modifiés',
  'payout.refuse': 'Décaissement refusé',
  'site.logo': 'Logo de la plateforme changé',
  'site.features': 'Partie du site ouverte ou fermée',
  'gateway.update': 'Passerelle réglée',
  'newsletter.send': 'Newsletter envoyée',
  'vendor.update': 'Boutique modifiée',
  'vendor.delete': 'Boutique supprimée',
  'customer.remove': 'Fiche client supprimée',
  'user.delete': 'Membre supprimé',
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

@Injectable()
export class AuditService {
  constructor(private readonly firestore: FirestoreService) {}

  /** Dernières entrées, la plus récente d'abord. */
  async list(options: { limit?: number; search?: string } = {}): Promise<{
    entries: AuditEntry[];
    total: number;
    demo: boolean;
  }> {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
    const needle = (options.search ?? '').trim().toLowerCase();

    /*
     * En mode démonstration, les écritures ne sont pas conservées au-delà du
     * redémarrage, mais elles ont bien eu lieu : une suppression d'agence
     * laisse une trace en mémoire (`demoAudit`). La renvoyer permet de vérifier
     * sur l'écran, et pas seulement en test, que « supprimer » s'accompagne
     * toujours d'un historique.
     */
    if (isDemoMode() || !this.firestore.ready) {
      const rows = demoAudit().map((row) => toPlain<Record<string, unknown>>(row));
      const filtered = needle
        ? rows.filter((row) =>
            `${String(row.action ?? '')} ${String(row.target ?? '')} ${
              String(row.actorName ?? '')
            } ${String(row.detail ?? '')}`
              .toLowerCase()
              .includes(needle),
          )
        : rows;
      return {
        entries: filtered.slice(0, limit) as unknown as AuditEntry[],
        total: filtered.length,
        demo: true,
      };
    }

    let rows: Record<string, unknown>[] = [];
    try {
      rows = await readAll<Record<string, unknown>>(
        this.firestore.client,
        COLLECTIONS.audit,
      );
    } catch {
      return { entries: [], total: 0, demo: false };
    }

    const entries: AuditEntry[] = toPlain<AuditEntry[]>(
      rows.map((row) => ({
        id: String(row.id ?? ''),
        action: String(row.action ?? ''),
        target: (row.target as string | null) ?? null,
        fields: Array.isArray(row.fields) ? (row.fields as string[]) : [],
        detail: (row.detail as string | null) ?? null,
        actorId: (row.actorId as string | null) ?? null,
        actorName: (row.actorName as string | null) ?? null,
        actorRole: (row.actorRole as string | null) ?? null,
        createdAt: row.createdAt ?? null,
      })),
    );

    const filtered = needle
      ? entries.filter((entry) =>
          [
            entry.target ?? '',
            entry.actorName ?? '',
            entry.action,
            auditActionLabel(entry.action),
            ...entry.fields,
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle),
        )
      : entries;

    filtered.sort(
      (a, b) =>
        new Date(b.createdAt ?? 0).getTime() -
        new Date(a.createdAt ?? 0).getTime(),
    );

    return {
      entries: filtered.slice(0, limit),
      total: filtered.length,
      demo: false,
    };
  }
}
