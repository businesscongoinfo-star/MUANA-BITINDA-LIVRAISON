# Vague 4 — Communication automatique entre entrepôts et bureaux internationaux

Branche : `arena/e7ea82b9-muana-bitinda-livraison` · Base : `main` = `bba8d40`
(vagues 1 à 3 déployées). Aucune table existante supprimée, aucune migration
destructive : le module est un **ajout** au-dessus du socle Firestore.

---

## 1. Le principe : un dossier, plusieurs bureaux

Un colis est enregistré **une seule fois**. À la validation :

1. un numéro de suivi unique est généré (`MB-AAAA-NNNNNN`) ;
2. les **bureaux concernés** sont calculés (`officeIds`) : départ, étapes de
   transit, arrivée ;
3. chaque bureau reçoit une **étape d'itinéraire** (`shipment_stops`) à l'état
   `ANNOUNCED` et un message interne (`office_inbox`) ;
4. le bureau de destination voit le dossier dans son tableau de bord **sans
   double saisie** ;
5. le client reçoit son message (e-mail et/ou SMS) via la **file d'envoi**, qui
   respecte son consentement.

**Le bureau de destination est obligatoire.** Sans lui, le dossier n'apparaît
chez personne et le client n'a aucun interlocuteur local : la saisie est
refusée avec un message explicite (API `400`, formulaire bloquant).

**« Transmis » n'est pas « reçu ».** Une transmission (création, transfert)
crée une étape `ANNOUNCED`. Seule une **réception physique** confirmée par le
bureau d'arrivée passe l'étape à `RECEIVED`, avec pesée, état, photos, auteur
et horodatage. C'est la garantie demandée au point 10 du cahier des charges.

## 2. Ce qui a été ajouté

### Modèle (Firestore)

| Collection / champ | Rôle |
| --- | --- |
| `shipments.officeIds[]` | bureaux autorisés à voir le dossier (filtre appliqué côté API) |
| `shipments.itinerary[]` | bureaux de transit, dans l'ordre |
| `shipments.{transportMode, serviceLevel, supplier, clientRef, volumeM3, photoUrl}` | informations demandées au point 2 |
| `shipments.events[]` enrichi (`event`, `agencyId`, `actorName`, `attachments`) | chronologie unique, append-only |
| `shipment_stops` | une étape par bureau : `ANNOUNCED → DEPARTED → RECEIVED/TRANSFERRED → CLOSED` |
| `notification_queue` | file d'envoi : idempotence, tentatives, statuts fournisseur |
| `office_inbox` | messages internes entre bureaux + compteur de nouveautés |
| `containers` | conteneurs et groupages (ports, connaissement, manifeste) |
| `incidents` | incidents et réclamations (type, gravité, statut, résolution) |

### API

| Route | Usage |
| --- | --- |
| `GET /api/offices/board` | 9 rubriques + compteurs + filtres (pays, ville, bureau, transport, dates, ETA, recherche) |
| `GET /api/offices/inbox` · `POST /api/offices/inbox/read` | messages internes, compteur, accusé de lecture |
| `POST /api/shipments/:id/receive` | réception physique (scan, pesée, état, photos, livreur) |
| `POST /api/shipments/:id/depart` | départ physique du bureau courant |
| `POST /api/shipments/:id/transfer` | transmission au bureau suivant (arrivée à confirmer) |
| `POST /api/shipments/:id/available` | colis disponible au retrait |
| `POST /api/shipments/:id/pickup` | retrait au guichet, clôture du dossier |
| `GET /api/shipments/:id/timeline` | chronologie unique (événements + étapes) |
| `POST /api/incidents` · `GET` · `PATCH /:id` | incidents et réclamations |
| `GET /api/containers` · `POST` · `PATCH /:id` · `POST /:id/shipments` · `GET /:id/manifest` | conteneurs et groupage |
| `GET /api/notifications/queue` | supervision de la file (statuts, tentatives, erreurs) |
| `POST /api/notifications/queue/run` | worker serveur (cron Vercel) |
| `POST /api/notifications/queue/:id/retry` | relance manuelle |
| `POST /api/notifications/queue/test` | vérification de bout en bout |

### Notifications client

16 gabarits : réception à l'entrepôt, préparation, départ, arrivée dans le
pays, réception au bureau, prêt au retrait, en livraison, livré, paiement reçu,
solde dû, frais supplémentaires, retard, incident, document manquant,
destination modifiée, livraison échouée.

Règles de la file :

- **idempotence** : `idempotencyKey = colis + événement + canal` — valider deux
  fois le même formulaire ne double pas le message ;
- **consentement** : un client qui a refusé un canal est inscrit en `SKIPPED`
  avec la raison, jamais en « envoyé » ;
- **tentatives** : 5 essais espacés (5 min, 15 min, 1 h, 4 h), dernier message
  d'erreur conservé ;
- **statuts fournisseur** : `PENDING`, `SENDING`, `SENT`, `DELIVERED`,
  `FAILED`, `RETRY`, `SKIPPED` — « envoyé » n'est écrit que si le fournisseur a
  accepté le message ;
- **exécution serveur** : le worker tourne dans l'API (création, réception,
  transfert) et par le cron `POST /notifications/queue/run` — jamais dans le
  navigateur.

### Écrans

- **Expéditions entrantes** (`/admin/incoming`) : 9 rubriques avec compteurs,
  filtres multi-critères, réception physique, disponibilité, retrait,
  transmission au bureau suivant, messages internes ;
- **Fiche colis** : itinéraire (« transmis » vs « reçu physiquement ») et
  messages client avec motif d'échec ;
- **Conteneurs** (`/admin/containers`), **Incidents** (`/admin/incidents`),
  **Envois** (`/admin/notifications`) ;
- **Saisie colis** : bureau de destination obligatoire, bureaux de transit,
  mode de transport, service, fournisseur, référence client, volume, photo.

## 3. Cloisonnement (RLS équivalente)

Firestore n'a pas de RLS Postgres : l'isolation est appliquée **côté API**,
avant toute sérialisation, et le SDK client n'est jamais exposé au navigateur.

- `scopeShipments` borne chaque rôle (pays, agence, livreur, saisies propres) ;
- un bureau ne voit que les dossiers dont son `agencyId` figure dans
  `officeIds` (ou départ/arrivée/étape) ;
- le tableau de bord d'un bureau filtre sur `visibleToOffice` : une recherche
  par numéro de suivi ne révèle pas un colis d'un autre bureau ;
- hors périmètre : **404**, jamais 403 (on ne confirme pas l'existence) ;
- le manifeste d'un conteneur ne montre au client que **ses** colis.

## 4. Tests obligatoires A → F

Fichier : `apps/api/test/interoffice.e2e-spec.ts` (13 tests, application
complète, jetons vérifiés par le vrai garde).

| Test | Vérification |
| --- | --- |
| **A** Chine → Congo | création unique, `officeIds` = [Guangzhou, Pointe-Noire], dossier dans « expéditions entrantes » du bureau d'arrivée ; refus sans bureau de destination |
| **B** Nigeria → Pointe-Noire | absent du tableau de bord d'une agence non concernée (Kinshasa), présent à Pointe-Noire |
| **C** Congo → Chine | sens inverse accepté ; itinéraire multi-étapes Congo → Dubaï → Chine (3 bureaux) |
| **D** réception physique | étape `ANNOUNCED` avant réception, `RECEIVED` après, écart de poids calculé (+1,5 kg), double réception refusée (409), réception hors bureau refusée |
| **E** confidentialité | fiche d'un autre bureau → 404, absente de la liste, historique non réécrivable par `PATCH` |
| **F** notifications | file idempotente, aucune ligne « envoyé » sans transport, consentement refusé respecté |

État de la suite : **154 tests unitaires** (22 fichiers) + **54 tests e2e**
(`roles` 40, `interoffice` 13, `app` 1), `nest build` OK, `tsc`/`eslint` web OK.

## 5. Ce qui n'est pas fait (et pourquoi)

- **PostgreSQL / Supabase / RLS natives** : la plateforme tourne sur Firestore
  depuis la vague 1 (Vercel + Firebase) ; migrer maintenant casserait trois
  vagues déployées. L'isolation équivalente est assurée côté API (§3).
- **Upload de photos** : l'API accepte des **URL** (photo du colis, photos de
  réception, pièces jointes d'incident). Un bucket Firebase Storage est
  nécessaire pour l'envoi direct ; reporter évite de livrer un bouton factice.
- **SMS multi-fournisseurs** : Twilio reste le transport ; un second
  fournisseur (Orange, Airtel) est une décision commerciale.
- **PWA / hors-ligne** : la réception fonctionne en ligne ; le mode hors-ligne
  appartient à la vague 7 (PWA).

## 6. Statut production

| Élément | État |
| --- | --- |
| PR #62 fusionnée dans `main` | ✅ `ae2a2d5` |
| API `muana-bitinda-livraison-api.vercel.app` | ✅ déployée (`/api/status` → `commit` = `ae2a2d5`) |
| Site `muana-bitinda-livraison-web.vercel.app` | ✅ déployé (routes `/admin/incoming`, `/admin/containers`, `/admin/incidents`, `/admin/notifications`) |
| Base | Firestore, `database: "firestore"`, `configured: true` |

Vérifications faites après déploiement : `GET /api/status` renvoie le bon
commit ; `GET /api/offices/board` renvoie 401 sans session (protégé) ;
`/login` et la page publique répondent 200.

## 7. Exploitation

1. Créer les bureaux de destination et les hubs de transit dans **Agences** ;
2. rattacher un responsable à chaque bureau (il voit alors ses dossiers) ;
3. vérifier `GET /api/notifications/status` (e-mail/SMS configurés) ;
4. programmer un cron Vercel `POST /api/notifications/queue/run` (toutes les
   10 minutes) pour rattraper les échecs fournisseur ;
5. suivre la file depuis **Envois** : tout message non envoyé affiche sa raison.
