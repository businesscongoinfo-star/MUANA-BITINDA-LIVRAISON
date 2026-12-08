# Refonte de l'accueil — audit et sauvegarde (étape 1)

> Préalable à toute modification, comme demandé : **rien n'est supprimé**.
> La page actuelle et l'en-tête/pied de page sont conservés tels quels dans
> `docs/sauvegardes/` (copie du code source, commit `2bb6205`).

## 1. Sauvegarde

| Fichier d'origine | Copie de sauvegarde |
| --- | --- |
| `apps/web/src/app/page.tsx` (933 lignes) | `docs/sauvegardes/accueil-avant-refonte.tsx` |
| `apps/web/src/components/site-chrome.tsx` (269 lignes) | `docs/sauvegardes/site-chrome-avant-refonte.tsx` |

Historique git : la version complète reste aussi accessible à tout moment via
`git show 2bb6205:apps/web/src/app/page.tsx`. Aucun retour en arrière n'est
donc perdu.

## 2. Ce que la page actuelle fait réellement

| Section | Source des données | Statut |
| --- | --- | --- |
| Héros + recherche de suivi | formulaire vers `/suivi` (réel) | fonctionnel |
| 4 chiffres (expéditions, en cours, livrés, clients) | `GET /api/public/stats` | réel, masqué si API muette |
| Aperçu de la dernière expédition + chronologie | `GET /api/public/latest` | réel |
| Destinations + modes | `lib/destinations.ts` (constante de code) | réel mais **non administrable** |
| Parcours en 4 étapes | texte statique | vitrine |
| Deux espaces (client / administration) | liens `/client`, `/login` | fonctionnel |
| Réseau d'agences | `GET /api/public/agencies` | réel, 4 agences max |
| Bloc marque + appel à l'action | `GET /api/site` (téléphone) | réel |

Ce qui **n'existe pas** aujourd'hui sur l'accueil : devis, FAQ publique,
avis clients, bloc entreprises, conteneurs/groupage, contact WhatsApp flottant,
`sitemap.xml`, `robots.txt`, données structurées.

## 3. Écarts avec la demande, et ce que je propose

### 3.1 Devis = formulaire qui écrit vraiment en base

Aujourd'hui, rien ne reçoit une demande de devis. Créer un formulaire qui ne
transmet rien serait exactement ce que vous interdisez.

Je propose donc un module **`quotes`** côté API :

- `POST /api/quotes` (public, avec anti-abus) : enregistre la demande dans
  Firestore, génère une référence `DEV-2026-000001`, envoie un accusé de
  réception au client **et** prévient l'équipe ;
- `GET /api/quotes` et `PATCH /api/quotes/:id` (administrateurs) : la demande
  apparaît dans un écran du tableau de bord avec un statut
  (nouveau → en cours → devis envoyé → gagné/perdu) ;
- les photos/documents passent par le module `files` **déjà écrit** pour les
  colis, adapté aux demandes de devis.

Pour la modération anti-spam : deux garde-fous simples (champ piège + limite de
fréquence par adresse e-mail), pas de CAPTCHA tiers.

### 3.2 Destinations administrables

Aujourd'hui les destinations sont une constante TypeScript : ajouter une ville
demande un redéploiement. Le module **`network`** (pays / villes / sites) existe
déjà et est administrable, mais réservé aux sessions connectées.

Je propose `GET /api/public/destinations` : une projection publique de
`network`, qui n'expose que les pays **actifs**, les villes **actives** et les
sites **actifs** qui ont une ville. Les 12 destinations actuelles deviennent
donc des données, éditables depuis le tableau de bord. Tant que le réseau est
vide, le site continue d'afficher la liste de code existante (repli).

### 3.3 Ce que je ne peux pas faire sans vous

| Demande | Blocage | Ce que je fais |
| --- | --- | --- |
| « Avis clients » | aucun avis n'existe en base | section **masquée** tant qu'il n'y a pas de données réelles ; le jour où vous saisissez un avis, il s'affiche |
| « Logos des partenaires » | je n'ai pas les fichiers ni les autorisations | emplacement prévu, alimenté par des logos que vous déposez |
| « Carte du monde moderne » | une carte interactive (Mapbox/Google) exige une clé et un budget | carte **schématique** en SVG (aucune clé, aucun coût, très rapide) + destinations réelles |
| « Statistiques » | interdiction d'inventer | uniquement les 4 chiffres réels déjà servis par l'API |
| « Créer un compte entreprise » | l'inscription client existe déjà (`/compte`) | bouton vers l'inscription réelle, pas un nouveau formulaire fictif |

### 3.4 Identité visuelle

La charte actuelle est vert/ambre (`--brand: #0f766e`). La demande précise
**vert foncé, vert clair, jaune/doré, rouge en accent, blanc**. Je propose de
faire évoluer les jetons de couleur CSS (le vert foncé du logo officiel), sans
toucher aux écrans d'administration, pour éviter une régression visuelle dans
la partie opérationnelle.

## 4. Plan d'exécution (par étapes, chacune testée)

1. **Socle de données** : `quotes` (API + tests), `GET /api/public/destinations`,
   `sitemap.xml`, `robots.txt`, données structurées. — *pas encore d'interface*.
2. **Habillage** : jetons de couleur, en-tête/pied de page internationaux,
   bouton WhatsApp flottant.
3. **Accueil** : héros international, module de suivi agrandi, trois divisions,
   destinations, 4 étapes, conteneurs/groupage, entreprises, avantages,
   agences, devis (branché sur l'API), FAQ, contact.
4. **Administration** : écran « Demandes de devis », édition de la FAQ, gestion
   des destinations via le module réseau existant.
5. **Vérifications** : `tsc`, tests unitaires et e2e, `next build`, puis
   déploiement.

Étape en cours : **1**.


---

## Étape 1 terminée — socle de données (2026-12-05)

Tout ce qui suit est **écrit, compilé et testé**. Aucune page publique n'est
encore modifiée : l'étape 3 branchera ces routes sur l'accueil.

### Devis (`apps/api/src/quotes/`)

| Élément | Détail |
| --- | --- |
| `POST /api/quotes` | public, sans compte, quota 5 / 15 min / IP |
| `GET /api/quotes` | liste commerciale, `support.manage` |
| `GET /api/quotes/stats` | compteurs par statut |
| `PATCH /api/quotes/:id` | statut, affectation, montant, note interne |
| Référence | `DEV-2026-000001`, comptée sur l'année en cours |
| Anti-spam | champ piège `company` + quota par IP (pas de CAPTCHA tiers) |
| E-mails | accusé de réception au client (avec la référence) + alerte à `supportEmail` |
| Pièces jointes | dossier `quotes` ajouté à `POST /api/files/photo` |
| Statuts | NEW → IN_PROGRESS → QUOTED → WON / LOST / CANCELLED |

Règles tenues : une demande est écrite **avant** l'e-mail ; un échec d'e-mail
n'annule pas la demande et l'écran affiche « enregistrée, e-mail non parti »
(`email: "failed"`) ; une demande avec champ piège rempli n'est pas écrite mais
la réponse reste identique (pas de recette pour un robot).

### Destinations et FAQ (`apps/api/src/catalog/`)

| Route | Accès |
| --- | --- |
| `GET /api/public/destinations` | public — projection du réseau (pays actifs → villes actives → sites actifs) |
| `GET /api/public/offices` | public — coordonnées des bureaux, sites fermés exclus |
| `GET /api/public/faq` | public — questions actives, triées |
| `GET/POST/PATCH/DELETE /api/catalog/faq` | `settings.manage` |

Une ville n'est marquée `served` que si un site **actif** y est ouvert : le site
ne peut donc pas annoncer un couloir non exploité. La projection ne contient
que `code`, `name`, `type` pour chaque site (test dédié).

Retirer une question la désactive (`isActive: false`), elle n'est pas détruite.
Les 9 questions de référence ne sont **pas** écrites en base automatiquement :
elles sont servies tant que la base est vide, l'administrateur peut les
remplacer.

### Magasin uniforme (`apps/api/src/common/document-store.ts`, `json-store.ts`)

Firestore quand il est configuré, magasin mémoire sinon (mode démonstration) :
un dépôt de devis ou une question FAQ doit aboutir même sans base, sans quoi le
formulaire serait factice. `FirestoreService.ready` — et non la variable
d'environnement — détermine le chemin.

### Web

| Fichier | Contenu |
| --- | --- |
| `apps/web/src/lib/api.ts` | `getPublicDestinations`, `getPublicOffices`, `getPublicFaq`, `createQuote`, `listQuotes`, `updateQuote` + types |
| `apps/web/src/app/sitemap.ts` | 6 pages publiques, priorités |
| `apps/web/src/app/robots.ts` | `robots.txt` : `/admin`, `/client`, `/compte`, `/suivi`, `/api` exclus |

Vérifié sur un serveur local : `GET /sitemap.xml` et `GET /robots.txt` répondent
avec le domaine de production.

### Mesures

- `tsc` API et web : 0 erreur
- `nest build` : OK
- tests unitaires API : **194 / 194** (26 fichiers ; +19 pour devis et catalogue)
- tests e2e API : **97 / 97** (6 fichiers ; +15 pour devis, destinations, FAQ)
- `next build` : OK, 60 routes dont `robots.txt` et `sitemap.xml`

### Reste avant de toucher l'accueil

1. **Étape 2** — jetons de couleur (vert foncé, vert clair, doré, rouge accent)
   dans `globals.css`, en-tête à 8 entrées, pied de page complet, bouton
   WhatsApp flottant alimenté par les Réglages.
2. **Étape 3** — accueil : hero, module de suivi, 3 divisions, destinations
   réelles, 4 étapes, conteneurs, entreprises, 4 avantages, agences, devis,
   FAQ. Les avis et logos partenaires restent **masqués** tant qu'aucune donnée
   réelle n'existe.
3. **Étape 4** — écran admin « Demandes de devis » (`/admin/quotes`) et édition
   de la FAQ.
4. **Étape 5** — vérifications puis déploiement.

Toujours en attente côté exploitation : `FIREBASE_STORAGE_BUCKET` (pièces
jointes de devis et photos), `WHATSAPP_CRON_SECRET`, identifiants Meta.


---

## Étapes 2 à 4 — vitrine, chrome et administration (2026-12-05)

### Identité visuelle (étape 2)

`apps/web/src/app/globals.css` porte les jetons de la charte :

| Jeton | Valeur | Usage |
| --- | --- | --- |
| `--brand` | `#14532d` (vert foncé) | en-tête, pied de page, boutons principaux |
| `--brand-light` | `#22a06b` (vert clair) | états actifs, coches, progression du suivi |
| `--accent` | `#d9a520` (doré) | appels à l'action secondaires, filets |
| `--accent-red` | `#c0392b` (rouge) | touches graphiques, messages d'erreur uniquement |

Classes utilitaires ajoutées : `.band-forest` (bandeau vert foncé des sections
institutionnelles), `.rule-gold`, `.timeline-rail`. Les animations existantes
(`rise`, `float-slow`, `dash-flow`) sont conservées et restent désactivées sous
`prefers-reduced-motion`.

### Chrome du site

- **En-tête** : logo officiel + 8 entrées (Accueil, Nos services, Import-Export,
  Livraison, Nos destinations, À propos, Contact) puis « Suivre un colis »,
  « Demander un devis » et le menu de compte. Les sections de l'accueil sont
  atteintes par ancre (`/#services`), pas par des pages vides.
- **Pied de page** : 4 colonnes (présentation et réseaux officiels, services,
  informations, mentions légales) + coordonnées et agences réelles.
- **WhatsApp flottant** : numéro lu dans les Réglages (`whatsapp`) ; sans numéro,
  le bouton n'est pas rendu (aucune conversation vide).

### Accueil (étape 3)

`apps/web/src/app/page.tsx` réécrit, 1 100 lignes environ :

héros (« Votre partenaire logistique, de l'Afrique au reste du monde ») ·
module de suivi réel · 7 services · import-export · livraison locale · 4 étapes ·
destinations issues du réseau avec carte SVG des couloirs **ouverts** ·
4 engagements · espace entreprises · formulaire de devis · contact et agences ·
FAQ administrable · à propos · bandeau de conversion.

Décisions tenues :

- **aucun chiffre inventé** : les anciens compteurs (« 12 pays desservis »,
  « 4 expéditions suivies ») et le faux aperçu de suivi de démonstration ont
  disparu ; les seules données numériques viennent de l'API ;
- **aucun avis ni logo partenaire** : aucune donnée réelle n'existe, donc aucune
  section n'est affichée ;
- **carte** : SVG schématique des couloirs ouverts, pas de tuiles distantes ni de
  clé cartographique ;
- **suivi** : le champ de l'accueil conduit à `/suivi`, qui exige les 4 derniers
  chiffres du téléphone — la page d'accueil (indexable) n'affiche donc aucune
  donnée de client.

### Formulaires réellement connectés

| Formulaire | Route | Vérifié |
| --- | --- | --- |
| Devis | `POST /api/quotes` | `DEV-2026-000001` renvoyée par l'API locale, e-mails en file (dry-run) |
| Suivi | `/suivi` → `GET /api/public/client` | inchangé |
| Pièces jointes du devis | `POST /api/files/quote-attachment` | route publique, type vérifié sur les octets (JPEG/PNG/WEBP/HEIC), 6 Mo, 6 envois / 10 min / IP, rangement imposé sous `quotes/draft/…` |
| FAQ (édition) | `POST/PATCH/DELETE /api/catalog/faq` | protégé par `settings.manage` |

`QuoteForm` n'affiche une confirmation **qu'après** la référence renvoyée par le
serveur ; en cas d'échec il montre le message de l'API et conserve la saisie.

### Administration (étape 4)

- `/admin/quotes` : file des demandes, compteurs par statut, statut, montant et
  devise, responsable, note interne (jamais renvoyée au client).
- `/admin/faq` : ajout, modification, retrait (désactivation) et republication ;
  la page d'aide et l'accueil lisent la même source.
- Entrées ajoutées au menu latéral (« Devis », « FAQ du site »).

### Pages existantes préservées

`/suivi`, `/client`, `/compte`, `/login`, `/admin`, `/aide`, `/conditions`,
`/confidentialite`, `/expeditions` conservent leurs routes, leurs appels et
leurs permissions. Seules évolutions :

- `/destinations` lit désormais le réseau (repli sur la liste de référence si
  l'API ne répond pas) et conserve les délais indicatifs ;
- `/aide` lit la FAQ administrable, avec les 8 questions de référence en repli ;
- `/conditions` reçoit les ancres `#livraison` et `#remboursement` utilisées par
  le pied de page.

### SEO (étape 5 partielle)

`metadata` global refondu (titre, description et mots-clés : livraison au Congo,
Brazzaville, Pointe-Noire, importation Chine/Turquie, Dubaï, fret, conteneurs…),
`alternates.canonical`, Open Graph et Twitter conservés. Données structurées
`MovingCompany` (nom, téléphone, adresse, horaires, pays desservis réels) sur
l'accueil — **sans** note ni avis. `sitemap.xml` et `robots.txt` déjà en place.

### Mesures

- `tsc` API et web : 0 erreur ; `nest build` : OK ; `next build` : 41 routes ;
- tests unitaires API : **194 / 194** ; e2e API : **97 / 97** ;
- `POST /api/quotes` réel testé en local (référence `DEV-2026-000001`) ;
- `/admin/quotes` sans session redirige vers `/login?next=%2Fadmin%2Fquotes` ;
- accueil local : 200, sections `services`, `import-export`, `livraison`,
  `destinations`, `entreprises`, `devis`, `contact`, `apropos` présentes.

### Reste à faire (étape 5)

- Déploiement API + web (fait après fusion) et vérification des URL publiques ;
- sélecteur de langue : **non livré** (aucune traduction existante ; un
  sélecteur factice a été écarté) ;
- gestion des images et bannières depuis l'administration : non livrée ;
- bucket Firebase Storage : **à créer** dans la console Firebase (Build →
  Storage → Commencer). Tant qu'il n'existe pas, l'API répond proprement
  « l'envoi de fichiers n'est pas encore activé » et le formulaire reste
  utilisable sans pièce jointe ; aucune donnée n'est perdue ;
- carte géographique des agences : les agences sont listées avec adresse,
  horaires et contacts (aucune coordonnée GPS n'existe dans le réseau, une
  carte réelle demanderait de les saisir).


### Dernières vérifications (2026-12-05)

- FAQ portée à **11 questions** (ajout de « Quels sont les moyens de paiement
  disponibles ? » et de la question sur les retards), toujours administrable ;
- `/destinations` : le titre, la description SEO et le chapô ne nomment plus
  de pays en dur, ils reprennent le réseau publié (« 1 pays desservi » en
  démonstration, accord singulier/pluriel géré) ;
- `/conditions` : sections « Délais et politique de livraison » (`#livraison`)
  et « Politique de remboursement » (`#remboursement`) pour les liens du pied
  de page ;
- accueil : la mention « aucune certification ni garantie n'est affichée »
  (négation maladroite) est remplacée par la formulation des quatre
  engagements ;
- `next build` web : 41 routes ; `tsc` API et web : 0 erreur ;
  `vitest` : **194/194** ; e2e : **99/99** ; `next build` + `nest build` OK ;
- smoke tests HTTP locaux : `/`, `/aide`, `/destinations`, `/suivi`, `/login`,
  `/conditions`, `/confidentialite` → 200 ; `/admin`, `/admin/quotes`,
  `/admin/faq`, `/expeditions` → 307 vers `/login` ; 404 personnalisée.


### État du déploiement

La refonte est **fusionnée dans `main`** (PR #70, commit `ed284af`) mais pas
encore publiée : la création d'un déploiement de production a été refusée par
Vercel (`402 Payment Required — api-deployments-free-per-day`, quota de 100
déploiements par jour atteint sur le plan Hobby). La production reste donc sur
`024e57d` (étape 1).

Pour publier dès que le quota est réinitialisé (24 h) :

1. tableau de bord Vercel → projet `muana-bitinda-livraison-web` →
   *Redeploy* sur `main` (`ed284af`) ; idem pour
   `muana-bitinda-livraison-api` (aucun changement d'API n'était requis, mais
   la route `POST /api/files/quote-attachment` doit être déployée avec le web) ;
2. ou depuis ce dépôt : `vercel --prod` dans `apps/api` puis `apps/web`.

Après publication, vérifier `muanabitindalogistique.vercel.app` : accueil,
`/destinations`, `/aide`, `/suivi`, `/conditions#remboursement`, et un dépôt de
devis réel depuis le formulaire.


---

## Liens durables : quelle adresse ouvrir (2026-12-05)

### Le problème

Trois familles d'adresses coexistent sur Vercel :

| Adresse | Nature | Durabilité |
| --- | --- | --- |
| `muanabitindalogistique.vercel.app` | **alias de production** du projet | **permanent** : il survit à tous les redéploiements |
| `muana-bitinda-livraison-web.vercel.app` | alias automatique du projet | permanent (mais nom technique) |
| `…-k3j9x2-pharma-flow1.vercel.app` | URL **de déploiement**, générée à chaque build | **éphémère** : change à chaque publication |
| `…-git-arena-…-pharma-flow1.vercel.app` | aperçu de branche | éphémère, et protégé par SSO |

L'erreur à éviter n'est donc pas l'expiration de l'alias du projet (il
n'expire pas) mais l'usage d'une **URL de déploiement** : elle meurt à la
publication suivante, ce qui casse aussi les liens déjà envoyés par e-mail ou
WhatsApp.

### Ce qui a été fait

- `apps/web/src/lib/site-url.ts` : **source unique** de l'origine publique
  (métadonnées, canonique, `sitemap.xml`, `robots.txt`, données structurées),
  avec `isEphemeralDeploymentUrl()` qui reconnaît et signale les URL de
  déploiement ;
- `apps/api/src/common/public-site.ts` : même rôle côté API, plus
  `publicTrackingUrl()` pour les liens de suivi des e-mails, SMS, QR codes et
  messages WhatsApp. Avant, **deux adresses différentes** coexistaient selon
  le fichier (`…-web.vercel.app` et `muanabitinda.site`) : un message pouvait
  renvoyer vers un domaine qui n'était pas celui du site ;
- valeur par défaut = **alias de production**, jamais une URL de déploiement ;
- `PUBLIC_SITE_URL` (API) et `NEXT_PUBLIC_SITE_URL` (web) restent les seules
  variables à définir pour basculer sur un domaine propre, sans toucher au
  code ; elles sont documentées dans les deux `.env.example`.

> **Attention** : `muanabitinda.site` n'est **pas** ce site. C'est une autre
> vitrine statique (chiffres « 5000 clients », « 65 motards », partenaires)
> hébergée séparément. Elle n'est donc jamais utilisée comme origine ici.

### Vérifié

- `sitemap.xml` et `robots.txt` servis en local renvoient bien l'alias de
  production sur les six pages publiques ;
- balise canonique de l'accueil : `https://muanabitindalogistique.vercel.app` ;
- tests unitaires `public-site.spec.ts` (4) : alias stable, lien de suivi
  encodé, aucune URL de déploiement, barre oblique finale retirée ;
- API : `198/198` unitaires, `99/99` e2e ; web : `tsc` 0 erreur,
  `next build` 41 routes.

### Pour un lien encore plus durable

Un sous-domaine propre (`www.` ou `app.`) reste la meilleure réponse : c'est
le seul type d'adresse qui ne dépend ni du fournisseur ni du nom du projet.
Il suffit ensuite de définir `PUBLIC_SITE_URL` et `NEXT_PUBLIC_SITE_URL` sur
cette adresse, sans redéploiement de code.
