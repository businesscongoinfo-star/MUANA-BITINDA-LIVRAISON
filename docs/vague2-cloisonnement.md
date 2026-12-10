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
| `AGENT`, `TRACKING_AGENT`, `CUSTOMER_SERVICE`, `STOCK_KEEPER` | **son service** : les colis dont son agence est le départ, l'arrivée ou une étape de transit + ceux qu'il a saisis |
| `COURIER`, `DRIVER` | uniquement les colis qui lui sont affectés |

### Le service de l'agent

Un agent appartient à un seul service : **son agence de rattachement**
(`users.agencyId`, écran « Équipe »). Un colis enregistré par l'agence de Chine
est donc visible :

- par les agents rattachés à l'agence de Chine — y compris ceux qui ne l'ont
  pas saisi ;
- par le bureau de destination, qui doit le réceptionner et le remettre au
  client ;
- par les bureaux de transit de son itinéraire.

Il reste invisible à tous les autres services. Deux garde-fous en découlent :

1. **Rattachement automatique.** Un colis saisi par un agent rattaché prend son
   agence comme bureau de départ, même si le champ n'est pas rempli. Avant, un
   colis enregistré sans bureau de départ n'était visible que de son auteur.
2. **Site de tête.** Un agent rattaché au siège ou à un bureau international
   (`SiteType` = `HEADQUARTERS` ou `OFFICE`, ex. « Bureau Shanghai ») voit tout
   ce qui touche ses **pays de travail** (`users.countries`), sans sortir
   d'eux. Un guichet ordinaire (`AGENCY`) reste borné à son agence.

Le type de site est lu en base, par l'agence de la fiche : il ne peut pas être
élargi depuis le navigateur.

Les écrans transverses suivent la même règle : liste des incidents, file des
notifications, sélecteur d'agence de départ et liste des livreurs sont bornés
au service de l'appelant.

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
