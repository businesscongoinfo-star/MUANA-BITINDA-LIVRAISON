# Vague 2 — Cloisonnement des données

Statut : **déployé en production** (API `dpl_1oNGpY5wr3UnPFTF7dFWj4T5RTis`,
web `dpl_8hQFHXyz1ZmhDvK1EJHZbVd6tsto`, commit `3c7b722`), testé.

## Le principe

Le périmètre vient **toujours de la fiche du membre en base**, chargée par le
garde d'authentification, jamais d'un paramètre envoyé par le navigateur. Trois
notions, dans cet ordre de priorité :

1. **pays administré** (`users.country`, réservé aux administrateurs pays) ;
2. **pays assignés** (`users.countries`) ;
3. **agence de rattachement** (`users.agencyId`).

## Expéditions (`scopeShipments`)

| Rôle | Périmètre |
| --- | --- |
| `SUPER_ADMIN`, `ADMIN` | tout |
| `COUNTRY_ADMIN` | son pays, en envoi **ou** en réception |
| `MANAGER`, `LOGISTICS_MANAGER`, `IMPORT_EXPORT_MANAGER`, `WAREHOUSE_MANAGER`, `DELIVERY_MANAGER`, `FINANCE_MANAGER`, `SALES_MANAGER` | son agence si rattaché, sinon ses pays |
| `AGENT`, `TRACKING_AGENT`, `CUSTOMER_SERVICE`, `STOCK_KEEPER` | les colis de son agence + ceux qu'il a saisis |
| `COURIER`, `DRIVER` | uniquement les colis qui lui sont affectés |

## Clients (`scopeCustomers`)

Une fiche client n'a pas de pays : un particulier peut envoyer au Congo et
recevoir au Cameroun. Le rattachement se fait donc par **l'activité** : le
client est visible s'il a au moins un colis dans le périmètre de l'appelant.

- Direction : toutes les fiches.
- Service client / agent de suivi : toutes les fiches (ils répondent au
  téléphone, sans notion d'agence).
- Autres rôles : uniquement les clients liés à leurs pays ou leur agence.
- Le filtrage est appliqué **avant** la pagination, donc les compteurs affichés
  correspondent exactement aux fiches visibles.

## Agences / sites (`inAgencyScope`)

| Rôle | Périmètre |
| --- | --- |
| Direction, agents, suivi, service client, stock, livreurs | toutes les agences (un agent doit pouvoir choisir l'agence de départ d'un colis) |
| `MANAGER` et responsables rattachés | leur seule agence |
| `COUNTRY_ADMIN` | les agences de son pays |
| Sans rattachement ni pays | aucune agence |

## Tests

`apps/api/src/common/scoping.spec.ts` — 15 tests couvrant les 19 rôles :
direction, admin pays (avec et sans pays renseigné), responsable rattaché,
six responsables métier, livreur/chauffeur, agent sans agence, et les trois
fonctions de périmètre.

Total après cette vague : **119 tests unitaires**, **34 tests e2e HTTP**,
`tsc` 0 erreur.

## Effet attendu en production

- Un agent de Brazzaville ne voit plus les clients de Kinshasa.
- Un administrateur pays ne voit plus les colis hors de son pays.
- Un responsable d'agence ne voit plus les coordonnées des autres dépôts.
- La direction générale ne perd aucun accès.
