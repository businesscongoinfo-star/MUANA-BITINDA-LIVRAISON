# Vague 3 — Comptes clients et demandes de livraison

Statut : **déployé en production** (commit `4b6c750` — API
`dpl_8n9F8uTML9pEB9Ms1j4vVtP47Loa`, web `dpl_DVejEQwJyfveZCXM4SGHEZEg7bo3`),
testé.

## Le problème résolu

L'ancien « espace client » n'était pas un espace : c'était une recherche
`GET /api/public/client?phone=…` qui renvoyait, à partir d'un numéro de
téléphone seul, le nom, la ville, l'historique et les prix de **tous** les
colis d'une personne. Un numéro congolais compte 9 chiffres : l'annuaire
complet des clients se reconstituait en quelques minutes. Le reçu et le suivi
public renvoyaient eux aussi le nom du destinataire.

Trois changements, en profondeur :

1. **Un compte, pas un numéro** — un client s'inscrit en ligne
   (`POST /api/public/register`), se connecte (Firebase e-mail / mot de passe)
   et ne voit que **ses** dossiers.
2. **Le suivi public est vérifié** — numéro de suivi **et** 4 derniers chiffres
   du téléphone laissé au dépôt. La réponse ne contient plus ni nom, ni e-mail,
   ni prix.
3. **Une demande n'est pas un colis** — le client décrit, l'agence chiffre.

## Contrat d'API

### Inscription et session client

| Route | Garde | Rôle |
| --- | --- | --- |
| `POST /api/public/register` | publique | crée la fiche client (`fullName`, `phone`, `email`, `password` ≥ 8, `city?`, `country?`, `type?`) |
| `GET /api/client/me` | session client | fiche du client connecté |
| `PATCH /api/client/me` | session client | corrige nom, téléphone, ville, pays, profil |
| `GET /api/client/shipments` | session client | ses colis (100 max) |
| `GET /api/client/requests` | session client | ses demandes |
| `POST /api/client/requests` | session client | dépose une demande |
| `PATCH /api/client/requests/:id/cancel` | session client | annule une demande non traitée |

Codes : `409` si l'e-mail ou le téléphone est déjà lié à un **compte**,
`400` si l'e-mail ou le mot de passe manque, `404` (et non `403`) si la demande
appartient à quelqu'un d'autre — pour ne pas confirmer son existence.

### File d'agence

| Route | Garde | Rôle |
| --- | --- | --- |
| `GET /api/delivery-requests?status&search&country` | `customers.manage` | file des demandes, avec la fiche client |
| `PATCH /api/delivery-requests/:id` | `customers.manage` | statut, devis (`quotedPrice` + `quotedCurrency`), réponse |

Un devis ≤ 0 est refusé (`400`), et un devis sans devise aussi : XAF et XOF ne
sont pas interchangeables.

### Suivi public vérifié

`GET /api/public/client?tracking=…&phone=…`

- `400` si le numéro de suivi fait moins de 6 caractères ou le téléphone moins
  de 4 chiffres ;
- `404` si la combinaison ne correspond à aucun colis ;
- `200` sinon, avec `{ shipment }` : statut, trajet, dates, événements,
  `recipient: { city, phoneEnding }`, `sender: { city, phoneEnding }`,
  `contactEnding`. **Ni nom, ni e-mail, ni prix.**

## Faille fermée dans le garde d'authentification

`FirebaseAuthGuard` provisionnait une fiche équipe pour **tout** jeton Firebase
valide. Un client qui s'inscrivait en ligne devenait donc membre du personnel
— et `ADMIN` si c'était le premier compte réel de la base. Désormais :

- si une fiche client porte l'`uid`, le garde refuse (`403`) au lieu de créer
  une fiche équipe ;
- l'espace client utilise un garde dédié (`ClientAuthGuard`) : jeton vérifié,
  aucun rôle exigé, aucune fiche équipe créée.

## Modèle de données

- `customers` : `+ uid`, `+ selfRegistered`
- `delivery_requests` : `customerId`, `uid`, `status`
  (`PENDING|REVIEWING|QUOTED|ACCEPTED|REJECTED|COMPLETED`), contenu, collecte,
  `quotedPrice`, `quotedCurrency`, `reply`, `shipmentId`

Une fiche créée au guichet (sans `uid`) est rattachée au compte à la première
connexion si l'e-mail ou le téléphone correspond : le client retrouve les colis
déjà enregistrés à son nom. Un compte Firebase sans fiche client (créé à la
main dans la console) obtient une fiche minimale à la première connexion, qu'il
complète depuis son espace.

## Interface

| Page | Contenu |
| --- | --- |
| `/compte` | connexion / inscription client (nom, téléphone, e-mail, mot de passe, ville, profil) |
| `/compte/espace` | tableau de bord : colis, demandes + devis, formulaire de demande, coordonnées |
| `/client` | suivi sans compte (numéro de suivi + 4 derniers chiffres) |
| `/admin/delivery-requests` | file d'agence, filtre par statut et recherche, formulaire de devis |

Le téléchargement du reçu en PDF passe par un `POST` : le téléphone circule
dans le corps de la requête, plus dans l'URL (historique, journaux, `Referer`).

## Tests

- `apps/api/src/client-accounts/client-accounts.service.spec.ts` — 19 tests :
  inscription (doublons e-mail / téléphone, rattachement d'une fiche guichet),
  isolation des demandes par `uid`, devis (refus de 0, devise obligatoire),
  fiche créée à la première connexion, garde client.
- `apps/api/test/roles.e2e-spec.ts` — +5 tests : succès du suivi vérifié sans
  fuite de données, absence de l'annuaire par téléphone, espace client en 401
  sans session, file réservée (403 livreur), validation du DTO d'inscription.

Total après cette vague : **139 tests unitaires (21 fichiers)**,
**41 tests e2e HTTP**, `tsc --noEmit` et `eslint` propres côté web.

## Vérifications en production (08 déc. 2026)

| Contrôle | Résultat |
| --- | --- |
| `GET /health` (hors préfixe) | `{ok:true, commit:"4b6c750…"}` |
| `GET /api/status` | `database:"firestore", configured:true` |
| `GET /api/public/latest` | plus de `fullName`, `recipient.phoneEnding` = `7909` |
| `GET /api/public/client?tracking=…&phone=7909` | 200, sans nom ni prix |
| `…&phone=0000` | 404 (aucune fuite) |
| `https://…-web.vercel.app/compte` | formulaire connexion / inscription |
| `/client?tracking=…&tel=…` | suivi affiché, aucune identité révélée |

## Reste à faire (vagues suivantes)

- Sortie en production des données de démonstration (`MB_SEED_IF_EMPTY`).
- `readAll` filtre encore en mémoire : à passer en requêtes Firestore quand le
  volume le justifiera.
- Pas de stockage de fichiers (photos de colis, pièces jointes aux demandes).
- PWA : manifest présent, service worker et hors-ligne à faire (vague 6).
