# MUANA-BITINDA-LIVRAISON

Monorepo de la plateforme de logistique / livraison **NATAPHIL**.

## Structure

```
apps/
  api/   NestJS 12 (ESM) + Firestore (firebase-admin) — API REST
  web/   Next.js 16 (App Router) + React 19 + Tailwind 4 — interface web
```

## Démarrage

### API (`apps/api`)

```bash
cd apps/api
cp .env.example .env      # puis renseigner FIREBASE_SERVICE_ACCOUNT et les clés Observe
npm install
npm run start:dev         # http://localhost:3001
```

Scripts utiles : `npm run build`, `npm test` (Vitest), `npm run test:e2e`, `npm run lint` (oxlint).

### Web (`apps/web`)

```bash
cd apps/web
npm install
npm run dev               # http://localhost:3000
```

## Base de données — Cloud Firestore

Le stockage est **Cloud Firestore** (projet Firebase `muana-bitinda-livraison`),
accédé depuis l'API via `firebase-admin` et une clé de compte de service.

| Collection          | Contenu                                                           |
| ------------------- | ----------------------------------------------------------------- |
| `agencies`          | agences (code, pays, ville)                                       |
| `users`             | équipe : rôle, pays de travail, permissions                       |
| `customers`         | expéditeurs et destinataires                                      |
| `shipments`         | expéditions + journal `events` (statut, lieu, note, auteur, date) |
| `tracking_counters` | compteur annuel des numéros `MB-AAAA-NNNNNN`                      |
| `meta`              | marqueurs techniques (dont `seed`)                                |

### Brancher Firebase sur Vercel (2 minutes)

1. Console Firebase → **Paramètres du projet** → **Comptes de service** →
   **Générer une nouvelle clé privée** : un fichier JSON est téléchargé.
2. Renseigner dans Vercel → projet `muana-bitinda-livraison-api` →
   _Settings_ → _Environment Variables_, pour _Production_, _Preview_ et
   _Development_ — **au choix**, la plus simple d'abord :
   - trois variables séparées, recopiées du fichier :
     `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
     (les `\n` littéraux de la clé privée sont acceptés tels quels) ;
   - ou `FIREBASE_SERVICE_ACCOUNT` = le JSON complet, réduit sur **une seule
     ligne** :
     ```bash
     node -e "console.log(JSON.stringify(require('./cle.json')))"
     ```
3. _(optionnel)_ `MB_SEED_IF_EMPTY=1` pour amorcer le jeu de démonstration au
   premier démarrage (idempotent : marqueur `meta/seed`).
4. **Redeploy**. Le build (`apps/api/scripts/prepare-db.mjs`) vérifie que la
   clé est lisible et échoue explicitement si elle est mal formée.

L'API bascule alors automatiquement du mode démonstration à Firestore : les
créations (colis, clients, agences, membres) deviennent persistantes et les
réponses ne contiennent plus `"demo": true`.

### En local

```bash
cd apps/api
cp .env.example .env          # FIREBASE_SERVICE_ACCOUNT (une ligne) ou les trois variables FIREBASE_*
npm run start:dev
```

Sans clé, l'API continue de servir le jeu de démonstration en mémoire : tout
l'interface reste utilisable, mais les écritures repartent à zéro au
redémarrage.

### Données de démonstration

Les mêmes données servent à deux choses : le mode démonstration en mémoire, et
l'amorçage de Firestore. Pour repartir de données réelles, supprimer les
documents des collections (`agencies`, `users`, `customers`, `shipments`) et le
document `meta/seed` depuis la console Firebase — le seed ne se relancera pas
tant que `meta/seed` est absent **et** `MB_SEED_IF_EMPTY=1`.

> Aucune migration n'est nécessaire : Firestore n'impose pas de schéma. Les
> index éventuels se créent depuis la console, à la demande (l'API filtre en
> mémoire pour éviter d'en imposer).

## Authentification — Firebase Authentication (e-mail / mot de passe)

Le projet Firebase `muana-bitinda-livraison` porte à la fois Firestore et
l'authentification. Seuls les comptes **e-mail / mot de passe** sont acceptés
(pas de Google, pas de SMS) : chaque agent reçoit une adresse professionnelle.

```
Navigateur ──signIn (Firebase JS SDK)──► Firebase Auth
    │                                        │ idToken (1 h, rafraîchi)
    ├─ cookie mb_session (lu par Next.js)     │
    └─ Authorization: Bearer <idToken> ──► API NestJS ──verifyIdToken──► Firebase Auth
                                              │
                                              └── rôle + permissions (Firestore `users`)
```

- **API** : toutes les routes exigent `Authorization: Bearer <idToken>` sauf
  `GET /api/shipments/track/:numero` et les routes `/api/public/*` (site
  vitrine). Le jeton est vérifié par le SDK Admin (`checkRevoked: true`).
- **Premier compte** : le premier utilisateur qui se connecte devient
  `ADMIN` (fiche créée automatiquement dans `users`, rattachée par `uid`).
  Les suivants arrivent en `AGENT` et sont promus depuis `/admin/team`.
- **Comptes désactivés** : `isActive: false` sur la fiche → **403** à chaque
  appel, quel que soit le rôle.
- **Web** : `/login` (connexion, création de compte, mot de passe oublié) ;
  `src/proxy.ts` protège `/admin/:path*` (cookie absent ou expiré → `/login`).
  Les pages serveur lisent le cookie via `readSession()` et transmettent le
  jeton à l'API ; les Server Actions font de même.

### Activer le fournisseur e-mail / mot de passe

Deux façons, au choix — la seconde est plus rapide :

```bash
# 1. via firebase.json (déjà présent) puis :
npx -y firebase-tools@latest deploy --only auth
npx -y firebase-tools@latest deploy --only firestore:rules   # firestore.rules
```

2. Console Firebase → **Authentication** → _Sign-in method_ → activer
   **E-mail/Password**.

> Domaines autorisés : `localhost`, `muana-bitinda-livraison.firebaseapp.com`,
> `muana-bitinda-livraison.web.app`. Les domaines Vercel
> (`muana-bitinda-livraison-web.vercel.app` et les aperçus) doivent être ajoutés
> dans **Authentication → Settings → Authorized domains** — sans protocole ni
> port. Sans cela : erreur `auth/unauthorized-domain`.

### Règles Firestore

`firestore.rules` est volontairement **fermé** : l'API (SDK Admin) est le seul
écrivain et le seul lecteur. Seule exception, un membre connecté peut lire _sa
propre_ fiche (`users/{id}` où `uid == request.auth.uid`) ; aucune écriture
directe n'est permise.

## Notifications client (e-mail + SMS) et reçu

À l'enregistrement d'un colis, le **propriétaire du colis** reçoit un e-mail avec
son numéro de suivi, le trajet, le montant, un lien de suivi et **son reçu en
pièce jointe (PDF)**. Chaque changement de statut envoie ensuite une mise à jour
courte au destinataire.

| Canal  | Transport                                                       | Variables                                                       |
| ------ | --------------------------------------------------------------- | --------------------------------------------------------------- |
| E-mail | Brevo ou Resend, saisis dans **Administration → E-mails**       | aucune (prioritaire sur les variables)                          |
| E-mail | API Brevo                                                       | `BREVO_API_KEY`, `MAIL_FROM`                                    |
| E-mail | API Resend                                                      | `RESEND_API_KEY`, `MAIL_FROM` ou `RESEND_FROM`                   |
| E-mail | SMTP (bloqué par le plan gratuit de Render)                     | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` |
| SMS    | Twilio                                                          | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`    |

- **Journal et relances** : chaque e-mail (commandes, boutiques, retraits, comptes,
  support, colis) est inscrit dans la collection `mails` et visible dans
  **Administration → E-mails**. Un envoi refusé repart après 5 min, 15 min, 1 h,
  4 h puis 12 h, dans la limite de 48 h. Les mots de passe et codes ne sont jamais
  enregistrés : ils ne sont donc pas relancés.
- Si un fournisseur refuse, le suivant configuré est essayé.
- **E-mail activé par défaut**, **SMS désactivé** (`NOTIFY_SMS=1` pour l'activer :
  chaque SMS est facturé). `NOTIFY_EMAIL=0` coupe les e-mails.
- Sans fournisseur, les e-mails attendent dans le journal et les SMS sont simulés
  (`[sms:dry-run]`) : l'application reste utilisable.
- L'envoi est **non bloquant** : une panne SMTP/SMS ne fait jamais échouer
  l'enregistrement du colis.
- Chaque tentative est tracée dans la collection Firestore `notifications`
  (statut `sent` / `skipped` / `failed`, fournisseur, erreur).
- La fiche expédition affiche **Notifications client** : dernier envoi, adresse
  et téléphone utilisés, **adresse réellement notifiée** (`notifyEmail`),
  raison du dernier échec et boutons « Renvoyer par e-mail » / « Envoyer un SMS ».

### Vérifier l'envoi avec Resend (2 minutes)

1. Créer une clé sur [resend.com/api-keys](https://resend.com/api-keys)
   (permission *Sending*), puis l'enregistrer dans **Administration → E-mails**.
2. Même écran, **Vérifier l'envoi** : la cause d'un refus s'affiche en clair.
3. En bac à sable, l'expéditeur est `onboarding@resend.dev` et **seule
   l'adresse du compte Resend reçoit** les messages. Pour servir de vrais
   clients : Resend → *Domains* → ajouter le domaine, publier les
   enregistrements DNS (SPF, DKIM), puis définir `MAIL_FROM` =
   `NATAPHIL GLOBAL LOGISTICS <contact@votre-domaine>` et redéployer.

`RESEND_FROM` est un repli équivalent à `MAIL_FROM`, utile si les deux
transports coexistent. `MAIL_FROM` accepte la forme `Nom <adresse>` ; l'API en
extrait l'adresse avant l'envoi.

Équivalent en ligne de commande, sans passer par l'interface :

```bash
curl -X POST https://api.resend.com/emails \
  -H "Authorization: Bearer $RESEND_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"from":"onboarding@resend.dev","to":"vous@exemple.com","subject":"Test","html":"<p>Test</p>"}'
```

### Expéditeur, destinataire et propriétaire

À la création, les **deux parties** sont enregistrées avec leurs références
complètes — nom, téléphone, e-mail, adresse, ville :

- `senderId` / `recipientId` : fiche client existante **ou**
- `sender` / `recipient` : coordonnées saisies au guichet. L'API retrouve alors
  la fiche par les 9 derniers chiffres du téléphone, sinon **crée** la fiche.
  Une fiche existante n'est **complétée que sur ses champs vides** : rien n'est
  écrasé.
- `ownerEmail` : e-mail du **propriétaire du colis** (facultatif), saisi dans le
  formulaire web (« e-mail du client »).
- **Qui reçoit le message automatique** : `ownerEmail`, sinon l'e-mail de
  l'**expéditeur**, sinon celui du **destinataire**. Au guichet, l'e-mail du
  client est donc collecté à chaque enregistrement : en mode « fiche
  existante », le champ est pré-rempli avec l'adresse du dossier et une
  modification est enregistrée sur la fiche (champs vides uniquement).
- Le colis conserve une **copie figée** des contacts (`sender`, `recipient`) :
  les notifications et le reçu restent corrects même si la fiche évolue ensuite.

### Reçu

Le reçu existe sous trois formes, à partir des mêmes données :

1. **PDF joint à l'e-mail** (`trackingNumber-recu.pdf`) — généré par l'API sans
   dépendance (`src/notifications/receipt-pdf.ts`) ;
2. **page imprimable** : `/client/recu/<id>?tel=…` (bouton « Imprimer ») ;
3. **téléchargement PDF** : `/client/recu/<id>/pdf?tel=…`, servi par l'API via
   `GET /api/public/receipt/:id/pdf?phone=…` — protégé par le téléphone du
   client (expéditeur ou destinataire), comme le reçu JSON.

Endpoints associés : `GET /api/notifications/status`,
`GET /api/notifications/shipments/:id`, `POST /api/notifications/shipments/:id`
(`{ "channel": "email" | "sms" | "both" }`).

## Multi-pays et équipe

- **Pays** : chaque agence et chaque expédition porte un pays (ISO 3166-1
  alpha-2). Les colis peuvent partir et arriver hors du réseau grâce aux villes
  libres (`originCity` / `destinationCity`) ; les agences restent optionnelles.
- **Catalogue** : `packages/shared/src/countries.ts` — 249 pays (nom français,
  nom anglais, indicatif), partagé par l'API et l'interface. Filtres
  `destinationCountry` / `originCountry` sur `GET /api/shipments`, `country`
  sur les agences.
- **Équipe** (`/api/users`) : rôles `ADMIN`, `MANAGER`, `AGENT`, `COURIER`,
  **pays de travail** (tableau vide = tous les pays), **permissions
  supplémentaires** accordées par un administrateur (héritage du rôle +
  extras), activation/suspension. Répartition et couverture géographique :
  `GET /api/users/overview`.
- Amorçage (`apps/api/src/firebase/firestore.seed.ts`) : le compte admin garde tous les droits.

## Identité visuelle

Logo officiel : emblème rond **NATAPHIL GLOBAL LOGISTICS (NTP)** — anneau vert
portant le nom, sigle NTP blanc, vague jaune et bleue. Le vert `#016239` et le
jaune `#f2b70c` du logo sont les couleurs de l'interface
(`apps/web/src/app/globals.css`).

| Fichier                                              | Usage                                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `apps/web/public/brand/logo.png`                     | Emblème complet détouré (fond transparent), 512 px                                      |
| `apps/web/public/brand/marque.svg`                   | Monogramme (NTP + vague sur disque vert) — net à toutes les tailles, utilisé sous 64 px |
| `apps/web/public/brand/logo-plaque.jpg`              | Version sur fond crème, 1024 px (partage social `og:image`)                             |
| `apps/web/src/app/icon.png`, `favicon.ico`           | Icône d'application / favicon                                                           |
| `apps/web/public/brand/icon-192.png`, `icon-512.png` | Icônes PWA (`manifest.webmanifest`)                                                     |
| `apps/web/public/brand/icon-maskable-512.png`        | Icône « maskable » Android (cercle réduit à 72 %)                                       |

Les composants `Logo` et `LogoLockup` (`apps/web/src/components/logo.tsx`)
choisissent automatiquement le monogramme ou le logo complet selon la taille.

## Coordonnées des bureaux

Les numéros publics ne sont pas des constantes : ils vivent dans Réglages →
**Bureaux et numéros de contact** et sont stockés dans Firestore (`meta/site`,
liste `contacts`). Il n'y a **pas de plafond** : ajoutez une ligne par bureau
(Brazzaville, Pointe-Noire, Guangzhou, Istanbul…), avec pour chacun un nom, un
téléphone, un WhatsApp facultatif (à défaut, le téléphone fait foi), une ville et
des horaires facultatifs.

- `contacts[0]` est le numéro principal : en-tête du site, bouton WhatsApp
  flottant, pied de page, JSON-LD (`contactPoint`) et reçus.
- Les autres lignes s'affichent en pied de page, dans la section Contact de
  l'accueil et sur `/aide`.
- Les champs historiques `phone` / `whatsapp` restent exposés par `GET /api/site`
  et valent `contacts[0]` ; un document Firestore antérieur (avec `phoneSouth`)
  est converti à la lecture, sans migration manuelle.

## Interface web

| Page                           | Rôle                                                                             |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `/`                            | Accueil : suivi rapide + indicateurs + accès aux deux espaces                    |
| `/suivi?numero=MB-2026-000003` | Suivi public d'un colis (progression + historique)                               |
| `/client`                      | **Espace client** : rechercher ses colis par téléphone, historique               |
| `/client/recu/:id`             | **Reçu imprimable** d'une expédition                                             |
| `/client/recu/:id/pdf`         | Téléchargement du même reçu en PDF (protégé par le téléphone)                    |
| `/login`                       | **Connexion** e-mail / mot de passe (création de compte, mot de passe oublié)    |
| `/admin`                       | **Tableau de bord** : indicateurs, répartition par statut, dernières expéditions |
| `/admin/shipments`             | Liste filtrable, recherche, pagination                                           |
| `/admin/shipments/new`         | Création d'expédition (parties, trajet, colis, paiement, reçu)                   |
| `/admin/shipments/:id`         | Fiche expédition : changement de statut, historique, clients                     |
| `/admin/customers` (+ `/:id`)  | Fichier clients, fiche client avec ses expéditions                               |
| `/admin/team` (+ `/:id`)       | **Équipe** : rôles, pays de travail, permissions, colis affectés                 |
| `/admin/agencies`              | Réseau d'agences, volumes départ / arrivée, création                             |
| `/admin/settings`              | **Réglages** : profil, photo, mot de passe, état des notifications               |

> **Mode démonstration** : si `FIREBASE_SERVICE_ACCOUNT` n'est pas définie, l'API sert un
> jeu d'exemple en mémoire et accepte les écritures (création d'expédition,
> changements de statut, clients, agences). Un bandeau orange le signale sur
> les pages d'administration et de suivi, et disparaît dès que la clé est en
> place. Les données sont remises à zéro au redémarrage de la fonction.
> Numéros de téléphone de démonstration : `+243 810 000 020` à `… 023`.

## Endpoints principaux

| Méthode | Route                          | Description                                    |
| ------- | ------------------------------ | ---------------------------------------------- |
| `POST`  | `/api/agencies`                | Créer une agence                               |
| `POST`  | `/api/customers`               | Créer un client                                |
| `POST`  | `/api/shipments`               | Créer une expédition (numéro `MB-AAAA-000123`) |
| `PATCH` | `/api/shipments/:id/status`    | Changer le statut (transitions contrôlées)     |
| `GET`   | `/api/shipments/track/:numéro` | Suivi public d'un colis                        |
| `GET`   | `/api/shipments/stats`         | Indicateurs du tableau de bord                 |
| `GET`   | `/api/shipments/couriers`      | Livreurs disponibles                           |
| `GET`   | `/api/shipments?customerId=…`  | Expéditions d'un client (envoyées ou reçues)   |
| `GET`   | `/api/public/receipt/:id/pdf`  | Reçu PDF (téléphone du client requis)          |
| `GET`   | `/api/auth/me`                 | Profil du compte connecté (nom, photo, rôle)   |
| `PATCH` | `/api/auth/me`                 | Modifier nom, téléphone, photo de profil       |
| `PATCH` | `/api/auth/me/password`        | Changer son mot de passe (ancien exigé)        |
| `GET`   | `/api/auth/settings`           | État des intégrations (e-mail, SMS, base)      |

Documentation complète : [`docs/api.md`](docs/api.md).

## Déploiement

Deux projets Vercel sont reliés au dépôt (branche `main` en production) :

| Projet                        | Racine     | Framework         | URL                                            |
| ----------------------------- | ---------- | ----------------- | ---------------------------------------------- |
| `muana-bitinda-livraison-web` | `apps/web` | Next.js           | https://muana-bitinda-livraison-web.vercel.app |
| `muana-bitinda-livraison-api` | `apps/api` | Node (serverless) | https://muana-bitinda-livraison-api.vercel.app |

L'API est exposée via `apps/api/api/index.js` (handler Vercel) qui délègue à
`src/serverless.ts`, où l'instance Nest est mise en cache entre les invocations.

### Variables d'environnement à définir dans Vercel

Sur le projet **api** :

- `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` —
  clé de compte de service, champ par champ (recommandé) ; ou
  `FIREBASE_SERVICE_ACCOUNT` — le même JSON complet sur **une seule ligne**
- `PUBLIC_SITE_URL` — URL publique du site (liens des e-mails/SMS)
- `BREVO_API_KEY` ou `RESEND_API_KEY` — e-mails (inutile si la clé est saisie dans l'administration) ; `MAIL_FROM` ou
  `RESEND_FROM` pour l'expéditeur (par défaut `onboarding@resend.dev`, bac à
  sable) ; `SMTP_*` reste possible en repli
- `NOTIFY_EMAIL` (`1` par défaut) et `NOTIFY_SMS` (`1` pour activer les SMS)
- `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_SMS_FROM` — SMS
- `MB_SEED_IF_EMPTY` — `1` pour amorcer le jeu de démonstration (optionnel)
- `CORS_ORIGINS` — ex. `https://muana-bitinda-livraison-web.vercel.app`
- `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` (optionnel)

Sur le projet **web** :

- `NEXT_PUBLIC_API_URL` — ex. `https://muana-bitinda-livraison-api.vercel.app/api`
- `NEXT_PUBLIC_FIREBASE_API_KEY` — **indispensable** à la connexion (valeur
  publique, console Firebase → Paramètres du projet → Vos applications →
  configuration SDK). Les autres valeurs ont des défauts dans
  `apps/web/src/lib/firebase.ts` (`apps/web/.env.example` les documente).

Après avoir renseigné la clé de compte de service, **redéployer** : aucune
migration n'est nécessaire, Firestore n'impose pas de schéma. Tant que la clé
manque, l'API répond en mode démonstration et les pages d'administration
affichent un encadré « Serveur non configuré » avec la marche à suivre, au lieu
d'une erreur serveur.

### Préparer la clé depuis le fichier JSON

Le fichier `serviceAccountKey.json` téléchargé depuis la console Firebase ne
doit **jamais** être ajouté au dépôt (`.gitignore` exclut déjà
`*service-account*.json` et `firebase-key*.json`). Un utilitaire affiche les
valeurs exactes à recopier dans Vercel et teste la clé :

```bash
cd apps/api
node scripts/firebase-key.mjs ~/Téléchargements/serviceAccountKey.json
```

Il affiche `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`,
`FIREBASE_PRIVATE_KEY` (sur une ligne, `\n` conservés) et, en variante, la
valeur compacte de `FIREBASE_SERVICE_ACCOUNT`. Il se connecte ensuite à
Firestore pour confirmer que la clé fonctionne et indique si les collections
de l'application contiennent déjà des données.

Pour contrôler une configuration déjà en place (variables du shell ou
`apps/api/.env`) :

```bash
node scripts/firebase-key.mjs --verifier
```

> Le SDK Admin utilise le rôle **propriétaire** du compte de service : il
> contourne les règles de sécurité Firestore. Aucun accès direct à la base
> n'est fait depuis le navigateur — tout passe par l'API, qui vérifie le jeton
> Firebase. Pour publier les règles fournies :
> `node scripts/firebase-key.mjs --firestore-rules`

### Contenu initial créé automatiquement

Au démarrage, si la base est vide, l'API crée le **réseau d'agences** :

| Code  | Ville        | Identifiant stable        |
| ----- | ------------ | ------------------------- |
| `BZV` | Brazzaville  | `11111111-…-111111111111` |
| `PNR` | Pointe-Noire | `22222222-…-222222222222` |

Idempotent : une agence déjà présente n'est jamais modifiée, vous pouvez donc
corriger son adresse depuis l'administration. Désactiver avec
`MB_SEED_AGENCIES=0` ; personnaliser avec `AGENCY_BZV_ADDRESS`,
`AGENCY_BZV_PHONE`, `AGENCY_PNR_ADDRESS`, `AGENCY_PNR_PHONE`.

Le reste du contenu (clients, expéditions, équipe) se crée depuis
l'administration, compte administrateur en main.

### Créer le premier compte administrateur

Normalement, la page **Créer un compte** du site suffit : la première
connexion crée la fiche équipe ADMIN. Si l'inscription est refusée par la
console Firebase (fournisseur désactivé, mot de passe trop court…), un
amorçage par jeton évite tout blocage.

1. Dans Vercel (projet api), définir `BOOTSTRAP_TOKEN` (une chaîne aléatoire
   longue), `BOOTSTRAP_EMAIL`, `BOOTSTRAP_PASSWORD` et, si besoin,
   `BOOTSTRAP_NAME`. Redéployer.
2. `GET /api/auth/bootstrap` confirme que l'amorçage est disponible.
3. Créer le compte :
   ```bash
   curl -X POST https://muana-bitinda-livraison-api.vercel.app/api/auth/bootstrap \
     -H "x-bootstrap-token: <votre jeton>"
   ```
   La réponse indique l'adresse et le rôle créés. L'opération est idempotente :
   relancée, elle ne modifie ni le mot de passe ni le rôle.
4. **Supprimer `BOOTSTRAP_TOKEN`** dans Vercel et redéployer : la route redevient
   inutilisable (503).

### Vérifier que la clé est bien prise en compte

Une seule adresse, publique et sans secret :

```bash
curl https://muana-bitinda-livraison-api.vercel.app/api/status
```

- `{"configured":true,"database":"firestore",…}` (HTTP 200) : la clé est lue,
  les données sont persistées.
- `{"configured":false,"database":"demo",…}` (HTTP 503) : la clé est absente
  ou illisible, la réponse indique quoi renseigner. L'API continue de
  fonctionner sur le jeu de démonstration en attendant.

### Dépannage : `500 FUNCTION_INVOCATION_FAILED` sur toutes les routes

Un incident de ce type a eu lieu après le passage à l'authentification Firebase.
Deux réflexes :

1. `GET /api/health` (fonction autonome, sans NestJS) : si elle répond
   `{"ok":true}`, la plateforme Vercel est saine et le problème vient du bundle.
2. Si `/api/health` répond mais pas les autres routes, relire le message rendu par
   `apps/api/api/index.js` : il renvoie l'erreur de démarrage (`BOOTSTRAP_FAILED`,
   message + pile courte) au lieu d'un 500 opaque.

**Cause rencontrée** : le runtime serverless de Vercel refuse `require()` d'un
module ESM. `firebase-admin/auth` dépend de `jwks-rsa`, qui charge `jose` (ESM)
avec `require()` → `ERR_REQUIRE_ESM` avant même le routage. La vérification des
jetons se fait donc **directement avec `jose`** dans
`apps/api/src/firebase/auth.service.ts` (`createRemoteJWKSet` sur le JWKS de
`securetoken@system.gserviceaccount.com`, RS256, `issuer` + `audience` du projet).
Corollaire : **ne pas réintroduire `firebase-admin/auth`** (ni un paquet qui
`require()` un module ESM) ; pour vérifier localement, utiliser
`node --no-experimental-require-module`, qui reproduit la contrainte de Vercel.

## Notes

- `apps/api/.env` contient des secrets et n'est **pas** versionné ; utiliser `.env.example` comme modèle.
- L'API écoute sur `3001` et le web sur `3000` (CORS déjà configuré pour cette combinaison).
