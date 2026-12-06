import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { FirestoreService } from './firestore.service.js';
import { COLLECTIONS } from './firestore.helpers.js';

/**
 * Réseau d'agences initial.
 *
 * Firestore impose des documents nommés pour les agences : les identifiants
 * sont fixés ici pour être **stables** d'un déploiement à l'autre, et pour
 * correspondre à ceux du code (liste des villes, tarifs).
 *
 * Les valeurs sont ajustables sans redéploiement : `AGENCY_KIN_ADDRESS`,
 * `AGENCY_KIN_PHONE`, `AGENCY_PNR_ADDRESS`, `AGENCY_PNR_PHONE`. Pour ajouter
 * une ville, le faire depuis l'administration (Écran Agences → Ajouter).
 */
const AGENCIES = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'BZV',
    name: 'Agence Brazzaville',
    city: 'Brazzaville',
    country: 'CG',
    addressEnv: 'AGENCY_BZV_ADDRESS',
    address: 'Avenue de la Paix, Centre-ville',
    phoneEnv: 'AGENCY_BZV_PHONE',
    phone: '+242 06 000 00 01',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'PNR',
    name: 'Agence Pointe-Noire',
    city: 'Pointe-Noire',
    country: 'CG',
    addressEnv: 'AGENCY_PNR_ADDRESS',
    address: 'Avenue Charles de Gaulle, Centre-ville',
    phoneEnv: 'AGENCY_PNR_PHONE',
    phone: '+242 06 000 00 02',
  },
] as const;

/**
 * Création du réseau d'agences au démarrage.
 *
 * Idempotent : une agence existante n'est jamais modifiée (l'exploitant peut
 * donc corriger une adresse depuis l'administration sans être écrasé).
 * Désactivable avec `MB_SEED_AGENCIES=0`. Les écritures de démonstration
 * (`MB_SEED_IF_EMPTY=1`) ne sont pas concernées.
 */
@Injectable()
export class DatasetBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger('DatasetBootstrap');

  constructor(private readonly firestore: FirestoreService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.firestore.ready) return;
    if (process.env.MB_SEED_AGENCIES === '0') return;

    try {
      const db = this.firestore.client;
      let created = 0;

      for (const agency of AGENCIES) {
        const ref = db.collection(COLLECTIONS.agencies).doc(agency.id);
        const existing = await ref.get();
        if (existing.exists) continue;

        const now = new Date();
        await ref.set({
          id: agency.id,
          code: agency.code,
          name: agency.name,
          city: agency.city,
          country: agency.country,
          address: process.env[agency.addressEnv] ?? agency.address,
          phone: process.env[agency.phoneEnv] ?? agency.phone,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          searchKey:
            `${agency.code} ${agency.name} ${agency.city}`.toLowerCase(),
        });
        created += 1;
      }

      if (created > 0) {
        this.logger.log(
          `${created} agence(s) créée(s) : ${AGENCIES.map((a) => a.code).join(', ')}.`,
        );
      }
    } catch (error) {
      // Ne bloque jamais le démarrage de l'API.
      this.logger.error(
        `Création du réseau impossible : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
