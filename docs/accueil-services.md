# Accueil — expliquer les services, et tenir la barre de navigation

Statut : **déployé en production** (commit `4dfd9ba`, web
`dpl_E5bp6e1XCfytLQMgorNBCQYLwEwt`).

## La section « Chaque service, en détail »

Elle répond aux trois questions qu'un client pose au téléphone, pour chacun des
sept métiers :

1. **ce qui est couvert** — les prestations réelles, pas des slogans ;
2. **les délais habituels** — avec la nuance qui compte (aérien 5–10 jours,
   maritime 45–70 jours) ;
3. **ce qu'il faut fournir pour démarrer** — pour que la demande soit complète
   du premier coup.

Le bouton « Démarrer » **qualifie le devis** : mode de transport et objet
arrivent pré-remplis dans le formulaire (`src/components/service-quote-link.tsx`
émet un événement, `quote-form.tsx` l'écoute). Aucun paramètre d'URL n'est
utilisé, pour que l'ancre `#devis` reste propre et partageable.

Les textes vivent dans `serviceGuide` des trois dictionnaires (`fr`, `en`,
`pt`). L'ordre, les ancres et les icônes sont dans `SERVICE_GUIDE`
(`page.tsx`) : une traduction ne peut pas réordonner la page ni changer l'icône
d'un métier.

## La barre de navigation (défaut corrigé)

Symptôme en production : de **1280 à 1600 px**, « Services » passait sous le
logo et « Contact » recouvrait le numéro de téléphone.

Cause : les paliers comparaient des **références d'objets**. Or `navItems()`
reconstruit ses entrées à chaque appel, donc `compact.includes(item)` était
toujours faux et tous les libellés s'affichaient au même palier. La visibilité
se décide maintenant par **clé de section** (`navVisibility`).

Paliers, mesurés dans le navigateur :

| Largeur | Entrées de la barre |
| --- | --- |
| < 1024 px | menu déroulant |
| 1024–1279 px | Services, Destinations, Aide |
| 1280–1535 px | + Livraison, À propos |
| ≥ 1536 px | idem (la barre complète ne tient pas : voir plus bas) |

« Import-export » et « Contact » ne passent jamais dans la barre : le conteneur
plafonne à 1280 px, et sept libellés demandent 546 px alors que 393 px sont
disponibles. Ils restent dans le menu et le pied de page. « Appeler » n'apparaît
qu'à partir de 1280 px : sous ce palier, le bouton prenait la place de deux
entrées.

Vérifié : 0 débordement et 0 chevauchement à 320, 375, 414, 768, 1024, 1180,
1280, 1440, 1600 et 1700 px.
