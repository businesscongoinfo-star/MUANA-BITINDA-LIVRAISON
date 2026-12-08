# Audit technique — module « communication automatique entre entrepôts et bureaux internationaux »

Date : 08 décembre 2026 · Branche `arena/e7ea82b9-muana-bitinda-livraison`
Base examinée : `main` = `bba8d40` (vagues 1 à 3 déployées).

---

## 1. Ce qui existe déjà et qu'il ne faut pas refaire

| Brique demandée | État réel dans le code | Verdict |
| --- | --- | --- |
| Base centralisée | Firestore unique (projet `muana-bitinda-livraison`), `COLLECTIONS` dans `firebase/firestore.helpers.ts` | ✅ existe |
| `countries`, `cities` | `network` (pays, villes, zones) + `packages/shared/src/countries.ts` | ✅ existe |
| `branches`, `warehouses` | collection `agencies` avec `type` (`AGENCY`, `WAREHOUSE`, `HQ`, `OFFICE`, `PICKUP_POINT`, `TRANSIT_HUB`) | ✅ existe |
| `profiles` | collection `users` (19 rôles, permissions, agence, pays) | ✅ existe |
| `customers` | collection `customers` (+ `uid`, `selfRegistered` depuis la vague 3) | ✅ existe |
| `shipments` | collection `shipments` : pays/villes/agences origine-destination, statuts, `events[]` | ✅ existe |
| `shipment_events` | tableau `events[]` **append-only** dans le colis : statut, lieu, note, auteur, date | ✅ existe |
| Notifications client e-mail + SMS | `notifications/` : SMTP/Resend, Twilio, gabarits FR, reçu PDF, QR | ✅ existe |
| Cloisonnement par pays/agence | `scopeShipments` / `scopeCustomers` / `inAgencyScope` (vague 2) | ✅ existe |
| Comptes clients | vague 3 : `/client/*`, demandes de livraison, suivi vérifié | ✅ existe |

**Conséquence :** aucune table à recréer, aucune migration destructive. Le module
est un **ajout** au-dessus de l'existant (instruction finale respectée).

## 2. Écarts réels entre la demande et l'existant

| Point demandé | Situation actuelle | Gravité |
| --- | --- | --- |
| Visible automatiquement par le bureau de destination | Un colis n'apparaît pour une agence que si `destinationAgencyId` **ou** `originAgencyId` correspond, ou si l'agent l'a créé. Un colis Chine → Congo enregistré sans `destinationAgencyId` (facultatif au formulaire) **n'apparaît nulle part** au Congo. | 🔴 bloquant |
| « Expéditions entrantes » + 9 rubriques | Pas d'écran dédié ; la liste unique filtre par statut. | 🔴 |
| Traçabilité des transferts multi-étapes (Chine → Dubaï → Nigeria → Congo) | Aucun modèle d'étape ; `events[]` n'a pas de bureau. | 🔴 |
| Distinguer « dossier transmis » et « colis physiquement reçu » | Absent : un statut `IN_TRANSIT` sans preuve de réception. | 🔴 |
| Notifications internes au bureau destinataire, compteur de nouveautés | Inexistantes. | 🔴 |
| File d'attente + tentatives + anti-doublon + statuts fournisseur | Envoi direct `void …` après création ; pas de file, pas de retry, pas d'`idempotencyKey`, pas de statut « delivered ». | 🔴 |
| Notification aux 8 étapes demandées | 2 événements seulement : `shipment_created`, `status_changed`. | 🟠 |
| Rubriques « incidents / réclamations » | Aucun modèle d'incident. | 🟠 |
| Conteneurs et groupage | Aucun modèle (le mot n'existe que dans les permissions). | 🟠 |
| Photo du colis, volume, fournisseur, n° client | Pas de photo ni de volume ; `supplier`/`clientRef` absents. | 🟠 |
| Bureau obligatoire au formulaire | `destinationAgencyId` et `destinationCountry` facultatifs. | 🟠 |
| RLS « strictes » | Firestore, pas Postgres : l'accès est appliqué **côté API** (garde + `scope*`), la clé de service n'est jamais exposée au navigateur. Équivalent fonctionnel. | ⚪ à expliquer |
| QR code / scan réception | QR généré (`qr.ts`) mais pas de route de réception par scan. | 🟠 |

## 3. Décisions d'architecture (sans casser l'existant)

1. **Un seul dossier par colis, visibilité multiple.** On garde `shipments` comme
   source unique et on ajoute un champ `officeIds: string[]` (bureaux autorisés à
   voir le dossier). Le calcul reste côté API, dans `scopeShipments`, donc
   impossible à contourner depuis le navigateur.
2. **Itinéraire et étapes.** `itinerary: string[]` (bureaux successifs) +
   collection `shipment_stops` (une étape = bureau, ordre, arrivée prévue/réelle,
   statut `ANNOUNCED|READY|DEPARTED|RECEIVED|TRANSFERRED|CLOSED`). Un dossier
   transmis crée l'étape `ANNOUNCED` ; seule la confirmation physique la passe à
   `RECEIVED`.
3. **Événements enrichis.** On ajoute `agencyId` et `actorName` aux événements
   existants (rétro-compatible : les anciens restent lisibles). Aucune
   modification ou suppression d'événement n'est exposée par l'API.
4. **Notifications fiables.** Nouvelle collection `notification_queue` :
   - `idempotencyKey` = `colis + événement + canal` → aucun doublon ;
   - `attempts`, `nextAttemptAt`, `lastError`, statuts
     `PENDING|SENDING|SENT|DELIVERED|FAILED|RETRY`;
   - worker déclenché côté serveur (création, changement de statut, et route
     `POST /api/notifications/queue/run` protégée, utilisable par un cron Vercel).
5. **Notifications internes.** `office_inbox` : un événement par bureau
   concerné, `readAt` pour le compteur « nouvelles expéditions ».
6. **Conteneurs.** `containers` + `containerId` sur les colis : un conteneur
   regroupe des colis de plusieurs clients ; le client ne voit que **ses** colis
   (filtre `uid`), le bureau voit le manifeste.
7. **Incidents.** `incidents` (type, gravité, statut, colis, bureau) — alimente
   la rubrique « Incidents et réclamations ».
8. **Consentement.** `customer.notificationPrefs` (`email`, `sms`,
   `consentAt`, `source`) respecté avant tout envoi ; un refus est enregistré
   dans la file comme `SKIPPED` (jamais « envoyé »).

## 4. Plan d'exécution (dans cet ordre)

| Étape | Contenu | Test associé |
| --- | --- | --- |
| 1 | Modèle : `officeIds`, `itinerary`, `stops`, `containers`, `incidents`, `notification_queue`, `office_inbox` (helpers + types) | unitaires modèle |
| 2 | `ShipmentsService.create` : bureau de destination **obligatoire**, calcul `officeIds`, étape `ANNOUNCED`, inbox bureau destinataire | A, B, C |
| 3 | `scopeShipments` : un bureau voit tout dossier de `officeIds` (même sans agence de départ/arrivée) | E |
| 4 | Réception physique : `POST /shipments/:id/receive` (scan/QR, photos, écart de poids, dommage, disponibilité, affectation livreur, retrait) | D |
| 5 | Transfers multi-étapes : `POST /shipments/:id/transfers` (départ, réception intermédiaire, réexpédition) | D + historique |
| 6 | File de notifications : enqueue idempotent, worker, retries, statuts fournisseur, consentement | F |
| 7 | Gabarits : 8 événements demandés + paiement/retard/incident | F |
| 8 | Incidents + conteneurs (API + manifeste) | — |
| 9 | Écrans : « Expéditions entrantes » + 9 rubriques avec filtres, dossier colis enrichi, page conteneurs, incidents, file de notifications | rendu |
| 10 | Doc + PR + merge + déploiement | — |

## 5. Ce qui ne sera pas fait (et pourquoi)

- **PostgreSQL / Supabase / RLS** : la plateforme tourne sur Firestore depuis la
  vague 1 (Vercel + Firebase). Migrer maintenant casserait les trois vagues
  déployées. L'isolation équivalente est assurée par les gardes et les fonctions
  de périmètre **côté serveur** ; les règles Firestore interdisent tout accès
  direct depuis le navigateur (aucun SDK client n'est exposé).
- **Stockage de photos** : nécessite un bucket (Firebase Storage). L'API
  acceptera des **URL** de photos (champ déjà prévu) ; l'upload direct est
  reporté à la vague « documents » pour ne pas livrer une fonctionnalité
  factice.
- **SMS dans tous les pays** : Twilio reste le transport ; l'ajout d'un second
  fournisseur (Orange, Airtel) est une décision commerciale, pas technique.

---

*Cet audit précède l'implémentation : chaque point 🔴/🟠 listé ci-dessus est
traité dans les étapes 1 à 9 et vérifié par les tests A à F demandés.*
