# Carte du réseau

La carte de l'accueil et de la page **Destinations** montre nos agences sur une
vraie géographie. Ce document dit d'où viennent les formes, d'où viennent les
épingles, et ce que la carte s'interdit d'afficher.

## Ce qui est dessiné

| Élément | Source | Mise à jour |
| --- | --- | --- |
| Fonds de pays | Natural Earth 1:110m (domaine public), via `world-atlas` | `npm run map:generate` (dans `apps/web`) |
| Épingles | `/api/public/offices` — les agences réellement ouvertes | à chaque visite, depuis l'administration |
| Noms de villes | table `CITY_COORDINATES` de `apps/web/src/lib/network-map-data.ts` | à la main, quand une ville nouvelle ouvre |
| Planisphère de situation | même Natural Earth, fenêtre monde | `npm run map:generate` |

Aucune tuile distante, aucune clé d'API : le fond est un fichier TypeScript
généré (`apps/web/src/data/world-map.ts`), rendu en SVG côté serveur. La carte
s'affiche même si un service tiers tombe, et elle coûte zéro appel réseau.

## Trois règles

1. **Une épingle = une agence publiée.** La carte ne dessine rien d'autre. Une
   destination « sur étude » n'apparaît pas : elle n'a pas de bureau.
2. **Pas de coordonnée inventée.** Une ville absente de `CITY_COORDINATES` n'est
   pas placée au hasard : elle est écrite sous la carte (« Aussi desservi, hors
   du cadre : … »). Mieux vaut une phrase incomplète qu'une épingle fausse.
3. **Pas de couloir dessiné.** Relier Lagos à Brazzaville d'un trait courbe
   suggérerait un vol direct ou une route dédiée, alors que l'acheminement
   dépend de chaque expédition. Seules les positions sont représentées.

## Cadre et lisibilité

- **Fenêtre fixe** : Afrique entière, Europe, Proche-Orient
  (`west: -22, east: 62, south: -37, north: 60`). La carte ne zoome pas sur les
  épingles : un cadre qui se resserre à chaque agence rend les cartes
  incomparables d'une visite à l'autre, et coupe le continent quand le réseau
  est concentré sur un seul pays.
- **Trois niveaux de lecture** : décor (monde, presque noir), voisinage (vert
  sombre), pays desservis (vert clair). Sans cette hiérarchie, tout se
  ressemble et la carte ne dit rien.
- **Libellés rangés** : les villes d'un même pays se chevauchent vite
  (Brazzaville, Kinshasa, Pointe-Noire). Chaque libellé est testé contre les
  épingles et libellés déjà posés ; en cas de collision, la fonction essaie la
  droite, la gauche, le dessus, le dessous, puis des positions plus éloignées.
- **Agences d'une même ville** : écartées en cercle autour du point, sinon la
  seconde disparaîtrait sous la première sans que personne ne le remarque.

## Ajouter une ville

1. Ouvrir l'agence dans **Administration → Agences** (pays, ville, nom).
2. Vérifier que la ville existe dans `CITY_COORDINATES` (clé sans accents, en
   minuscules, ponctuation remplacée par une espace : `"pointe noire"`).
3. Si elle manque : ajouter ses coordonnées, ou laisser la carte la lister sous
   le dessin en attendant — elle ne sera jamais placée de travers.

Une ville hors du cadre régional (Chine, Europe de l'Est…) est listée sous la
carte avec la mention « Aussi desservi, hors du cadre ».

## Régénérer le fond

```bash
cd apps/web
npm run map:generate
```

Le script réécrit `src/data/world-map.ts` (≈ 175 Ko : 112 pays régionaux et
176 au planisphère). Le fichier est **généré** : ne pas l'éditer à la main.

## Écart corrigé au passage (API)

La page Destinations ne listait que les pays présents dans le référentiel
`countries`. Une agence ouverte dans un pays absent de ce référentiel — le
Nigeria en production, par exemple — disparaissait de la vitrine alors que son
bureau était publié. Désormais :

- les **pays** publiés sont ceux qui ont un site actif, plus le référentiel ;
- les **villes** publiées incluent celles des sites actifs ;
- un pays sans ville ouverte n'est pas publié (ce n'est pas une destination) ;
- le nom du pays vient du référentiel, sinon d'une table ISO
  (`apps/api/src/catalog/country-names.ts`) — avant, le Nigeria pouvait
  s'afficher « NG ».
