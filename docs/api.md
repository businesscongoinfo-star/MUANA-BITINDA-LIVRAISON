# API NATAPHIL GLOBAL LOGISTICS

Base : `http://localhost:3001/api` (port réglable via `PORT`).

Toutes les routes sont préfixées par `/api`. Les erreurs suivent le format NestJS
(`{ statusCode, message, error }`). La validation est stricte : les champs inconnus
sont rejetés (400).

## Authentification

Firebase Authentication (e-mail / mot de passe). Chaque requête protégée porte :

```
Authorization: Bearer <idToken Firebase>
```

| Situation | Réponse |
|---|---|
| En-tête absent | **401** `Authentification requise…` |
| Jeton invalide / expiré / révoqué | **401** `Session expirée ou jeton invalide.` |
| Jeton valide mais fiche `isActive: false` | **403** `Ce compte a été désactivé.` |
| Jeton valide sans rôle de gestion sur une action réservée | **403** `Action réservée aux administrateurs et gestionnaires.` |
| Firebase non configuré côté serveur (`FIREBASE_SERVICE_ACCOUNT`) | **503** |

**Rôles** — `ADMIN` et `MANAGER` peuvent tout modifier ; un membre avec la
permission explicite correspondante peut aussi agir (`users.manage`,
`shipments.create`, `shipments.status`, `shipments.update`,
`customers.manage`, `agencies.manage`).

| Route | Accès |
|---|---|
| `GET /auth/me` | session |
| `GET /shipments/track/:numero` | **public** |
| `GET/POST/PATCH/DELETE /shipments*` | session ; création / mise à jour / statut → gestion ou permission |
| `/customers`, `/users`, `/agencies` | session ; écritures → gestion ou permission |
| `/public/*` | **public** (réponses réduites) |

### Profil — `GET /api/auth/me`

```json
{
  "uid": "firebase-uid",
  "email": "agent@muana-bitinda.com",
  "fullName": "Sarah Ilunga",
  "role": "AGENT",
  "countries": ["CD"],
  "permissions": ["shipments.status"],
  "effectivePermissions": ["shipments.create", "shipments.status", "customers.manage"],
  "isActive": true,
  "memberId": "uuid-de-la-fiche",
  "availablePermissions": ["shipments.create", "…"]
}
```

La fiche `users` est créée au premier appel authentifié (rattachement par
e-mail si un administrateur l'avait déjà créée ; sinon le **premier compte du
projet devient ADMIN**).

## Notifications client — `/api/notifications`

| Méthode | Route | Accès | Description |
|---|---|---|---|
| `GET` | `/notifications/status` | session | Transports configurés (e-mail, SMS) et valeurs par défaut |
| `GET` | `/notifications/shipments/:id` | session | Journal des messages d'une expédition |
| `POST` | `/notifications/shipments/:id` | gestion / `shipments.status` | Renvoi manuel : `{ "channel": "email" \| "sms" \| "both" }` |

Réponse d'un envoi :

```json
{
  "email": { "channel": "email", "status": "sent", "provider": "smtp" },
  "sms": { "channel": "sms", "status": "skipped", "provider": "aucun" }
}
```

`status` : `sent` (parti), `skipped` (aucun transport configuré — message
journalisé), `failed` (refus du fournisseur, `error` détaillé).

À la création d'un colis, `notifyClient` (booléen, **vrai par défaut**) décide si
le destinataire est prévenu. Les changements de statut notifient toujours, selon
les canaux activés (`NOTIFY_EMAIL`, `NOTIFY_SMS`). Une erreur d'envoi n'échoue
jamais la requête métier.

## Espace public — `/api/public`

| Méthode | Route | Description |
|---|---|---|
| `GET` | `/public/stats` | Compteurs d'accueil (`total`, `active`, `delivered`, `customers`, `agencies`) |
| `GET` | `/public/agencies?pageSize=` | Réseau d'agences (nom, ville, adresse, téléphone) |
| `GET` | `/public/client?phone=` | Client + ses expéditions, retrouvés par téléphone |
| `GET` | `/public/receipt/:id?phone=` | Reçu d'une expédition, si le téléphone est celui de l'expéditeur ou du destinataire (sinon 404) |

---

## Agences — `/api/agencies`

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/agencies` | Créer une agence |
| `GET` | `/agencies?city=&page=&pageSize=` | Lister (paginé) |
| `GET` | `/agencies/:id` | Détail + membres + compteurs d'expéditions |
| `PATCH` | `/agencies/:id` | Mettre à jour |
| `DELETE` | `/agencies/:id` | **Supprimer** la fiche (409 si des colis la citent ; les membres sont détachés). Pour fermer : `PATCH { isActive: false }` |

```json
POST /api/agencies
{ "code": "KIN", "name": "Agence Kinshasa", "city": "Kinshasa", "phone": "+243810000001" }
```

`code` est unique → 409 si réutilisé.

---

## Clients — `/api/customers`

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/customers` | Créer un client |
| `GET` | `/customers?search=&type=&page=&pageSize=` | Lister / rechercher |
| `GET` | `/customers/:id` | Détail + 10 dernières expéditions envoyées/reçues |
| `PATCH` | `/customers/:id` | Mettre à jour |
| `DELETE` | `/customers/:id` | **Supprimer** la fiche (409 si la personne est expéditrice ou destinataire). Pour suspendre : `PATCH { isActive: false }` |

```json
POST /api/customers
{
  "fullName": "Sarah Ilunga",
  "phone": "+243810000021",
  "city": "Lubumbashi",
  "type": "INDIVIDUAL"
}
```

`type` : `INDIVIDUAL` (défaut) | `COMPANY`.
`search` porte sur le nom, le téléphone et l'email.

---

## Expéditions — `/api/shipments`

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/shipments` | Créer une expédition (génère le numéro de suivi) |
| `GET` | `/shipments` | Lister avec filtres |
| `GET` | `/shipments/:id` | Détail complet + historique des événements |
| `GET` | `/shipments/track/:trackingNumber` | **Suivi public** (sans prix ni données sensibles) |
| `PATCH` | `/shipments/:id` | Modifier les informations |
| `PATCH` | `/shipments/:id/status` | Changer le statut (transitions contrôlées) |

### Filtres de liste

`status`, `priority`, `senderId`, `recipientId`, `courierId`, `agencyId`
(origine ou destination), `search` (numéro de suivi / description),
`order` (`asc` | `desc`), `page`, `pageSize` (max 100).

Réponse paginée :

```json
{
  "data": [ /* ... */ ],
  "meta": { "total": 42, "page": 1, "pageSize": 20, "totalPages": 3 }
}
```

### Création

```json
POST /api/shipments
{
  "senderId": "uuid",
  "recipientId": "uuid",
  "originAgencyId": "uuid",
  "destinationAgencyId": "uuid",
  "courierId": "uuid",
  "priority": "EXPRESS",
  "description": "2 cartons de pièces détachées",
  "quantity": 2,
  "weightKg": 12.5,
  "price": 85,
  "currency": "USD"
}
```

Numéro de suivi généré : `MB-<année>-<séquence 6 chiffres>`, ex. `MB-2026-000001`.
Un premier événement `PENDING` est créé automatiquement.

### Changement de statut

```json
PATCH /api/shipments/:id/status
{ "status": "IN_TRANSIT", "location": "Kinshasa", "note": "Départ du hub" }
```

Transitions autorisées :

```
PENDING          → CONFIRMED, CANCELLED
CONFIRMED        → PICKED_UP, CANCELLED
PICKED_UP        → IN_TRANSIT, RETURNED, CANCELLED
IN_TRANSIT       → OUT_FOR_DELIVERY, RETURNED
OUT_FOR_DELIVERY → DELIVERED, RETURNED
DELIVERED        → RETURNED
RETURNED         → (terminal)
CANCELLED        → (terminal)
```

- Transition invalide → `400`
- Statut identique au statut courant → `409`
- `pickedUpAt`, `deliveredAt`, `cancelledAt` sont renseignés automatiquement
- Chaque changement crée un `TrackingEvent`

#### Avancement automatique (72 heures)

`AutoStatusService` passe une fois par heure et avance d'un cran tout colis sans
le moindre mouvement depuis **trois jours** :

```
PENDING → CONFIRMED → PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY   ⏸ stop
```

**La chaîne s'arrête avant les statuts finaux.** `DELIVERED`, `RETURNED` et
`CANCELLED` ne sont jamais posés par la machine : ce sont des **confirmations**
(elles closent le dossier, déplacent les compteurs du tableau de bord — livraisons,
taux, encaissements — et informent le client). Elles requièrent l'action d'une
personne autorisée, depuis l'écran du colis ou de l'espace bureau
(`Réceptionner`, `Retrait au guichet`, ou `PATCH /shipments/:id/status`).

Un colis qui dort en cours de livraison reste donc visible dans les rubriques
« à livrer » jusqu'à confirmation humaine.

- Garde serveur : `updateStatus(..., { automated: true })` sur un statut final →
  `403`.
- Désactiver la boucle : `AUTO_STATUS=off` (la boucle ne démarre déjà pas hors
  production, sauf `AUTO_STATUS=1`).

### Suivi public

`GET /api/shipments/track/MB-2026-000001` — retourne le statut, les agences
d'origine/destination, le destinataire (nom + ville) et la chronologie.
**Aucun prix, aucune donnée de l'expéditeur.**

---

## Enums

| Enum | Valeurs |
|---|---|
| `Role` | `ADMIN`, `MANAGER`, `AGENT`, `COURIER` |
| `CustomerType` | `INDIVIDUAL`, `COMPANY` |
| `ShipmentStatus` | `PENDING`, `CONFIRMED`, `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `RETURNED`, `CANCELLED` |
| `ShipmentPriority` | `STANDARD`, `EXPRESS`, `SAME_DAY` |
| `PaymentStatus` | `UNPAID`, `PARTIALLY_PAID`, `PAID`, `REFUNDED` |
| `PaymentMethod` | `CASH`, `MOBILE_MONEY`, `BANK_TRANSFER`, `CARD` |
| `Currency` | `USD`, `CDF` |

---

## Modèle de données

```
Agency ──┬── User (personnel, rôle)
         └── Shipment (origine / destination)

Customer ──┬── Shipment (expéditeur)
           └── Shipment (destinataire)

Shipment ──┬── TrackingEvent (chronologie, cascade)
           ├── User (livreur assigné)
           └── TrackingCounter (séquence annuelle)
```

Collections Firestore : `agencies`, `users`, `customers`, `shipments`,
`tracking_counters`, `meta`. La chronologie d'une expédition est un tableau
`events` **dans** son document (statut, lieu, note, auteur, date).

---

## Tableau de bord — `/api/shipments/stats`

```json
GET /api/shipments/stats
{
  "total": 5, "active": 4, "delivered": 1, "cancelled": 0,
  "revenue": 190, "customers": 4, "agencies": 2,
  "byStatus": { "PENDING": 1, "CONFIRMED": 1, "PICKED_UP": 0, "IN_TRANSIT": 1,
                "OUT_FOR_DELIVERY": 1, "DELIVERED": 1, "RETURNED": 0, "CANCELLED": 0 }
}
```

`revenue` exclut les expéditions annulées (`null` si aucune).

## Livreurs — `/api/shipments/couriers`

Liste les utilisateurs `role = COURIER` actifs, pour l'affectation d'une
expédition (`courierId`).

## Filtres de liste

`GET /api/shipments` accepte en plus : `priority`, `senderId`, `recipientId`,
`courierId`, `agencyId`, `customerId` (expéditeur **ou** destinataire),
`search` (numéro, contenu, nom d'expéditeur/destinataire), `order`, `page`,
`pageSize` (max 100).

## Mode démonstration

Sans `FIREBASE_SERVICE_ACCOUNT`, toutes les routes répondent sur un jeu
d'exemple en mémoire (`"demo": true` dans le corps) et acceptent les écritures :
création d'expédition, transitions de statut, clients, agences, membres. Les
données sont réinitialisées à froid de la fonction serverless.

Avec la clé de compte de service, les mêmes routes lisent et écrivent dans
Firestore : les écritures sont persistantes et `"demo"` disparaît des
réponses.

---

## Équipe — `/api/users`

| Méthode | Route | Description |
|---|---|---|
| `POST` | `/users` | Créer un membre (email, rôle, pays, permissions) |
| `GET` | `/users?role=&country=&agencyId=&search=&page=&pageSize=` | Lister l'équipe |
| `GET` | `/users/overview` | Effectif par rôle et couverture par pays |
| `GET` | `/users/:id` | Fiche membre |
| `PATCH` | `/users/:id` | Modifier rôle, agences, pays, permissions, activation |
| `DELETE` | `/users/:id` | **Supprimer** la fiche (409 si des colis citent la personne). Pour suspendre : `PATCH { isActive: false }` |

```json
POST /api/users
{
  "email": "agent.goma@muanabitinda.cd",
  "fullName": "Agent Goma",
  "role": "AGENT",
  "countries": ["CD", "RW", "UG"],
  "permissions": ["agencies.manage"]
}
```

- `countries` : tableau ISO 3166-1 alpha-2. **Vide = accès à tous les pays.**
- `permissions` : parmi `shipments.create`, `shipments.status`,
  `shipments.update`, `customers.manage`, `agencies.manage`, `users.manage`.
  Ce sont des **droits supplémentaires** : le rôle en apporte déjà (voir
  `packages/shared/src/roles.ts`). Une valeur inconnue → 400.
- Email unique → 409.

## Multi-pays

- `Shipment` : `originCountry`, `destinationCountry` (défaut `CD`),
  `originCity`, `destinationCity` (villes libres, l'agence pouvant manquer).
- `Agency` : `country` (défaut `CD`), filtre `?country=`.
- `GET /api/shipments?destinationCountry=FR` filtre les arrivées en France ;
  `originCountry` fait de même au départ.
- `GET /api/shipments/stats` renvoie `byCountry` (pays d'arrivée).
- `GET /api/shipments/track/:numéro` expose les pays et villes.

<!-- deploiement: f8e33d7 -->
