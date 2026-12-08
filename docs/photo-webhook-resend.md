# Photo depuis les formulaires, accusés Resend, espace de travail

État au 9 décembre 2026, après la PR #83 (`main` = `97fbb2b`).

## 1. « Quand j'ajoute une image, ça fait n'importe quoi »

Symptôme exact, tel qu'il s'affichait sous le champ : **`entityId must be a UUID`**.

### Cause

Les deux formulaires qui photographient avant d'enregistrer sont :

- `/admin/shipments/new` — le colis n'a pas encore d'identifiant ;
- `/admin/incidents` — l'incident non plus.

`PhotoField` envoie donc `entityId = draft-<uuid>`. Or la route
`POST /api/files/photo` validait ce champ avec `@IsUUID()` : la requête
partait, l'API répondait **400**, et le message brut de `class-validator`
(arrivé en anglais) s'affichait sous le bouton. Aucune photo n'était
stockée, donc aucune photo dans le dossier.

### Correctif

`apps/api/src/files/files.controller.ts` — le champ accepte deux formes, et
deux seulement :

- un UUID (dossier existant) ;
- `draft-<1 à 64 caractères alphanumériques ou tirets>` (dossier en cours de
  création).

Tout le reste est refusé, notamment `draft-../../secret` : le stockage
nettoie déjà le segment, la validation ferme la porte en amont. Le message
d'erreur est en français.

Les incidents **affichent** maintenant la photo jointe (vignette dans la
liste) : elle était enregistrée dans `photoUrls` mais jamais rendue.

### Tests

`apps/api/test/files.e2e-spec.ts` : un identifiant de brouillon est accepté
(201, ou 503 si le stockage n'est pas configuré — jamais 400), un identifiant
fabriqué reste refusé.

## 2. Webhook Resend

Resend savait déjà envoyer ; il ne savait pas **raconter** ce que devenait un
message. Et le webhook configuré dans le tableau de bord pointait vers
`https://muana-bitinda-livraison-web.vercel.app` — le site Next.js, où cette
route n'existe pas.

### La route

`POST /api/notifications/resend/webhook` (`apps/api/src/notifications/`).

- **Signature Svix obligatoire** : `svix-id`, `svix-timestamp`,
  `svix-signature` et `RESEND_WEBHOOK_SECRET` (`whsec_…`). Sans secret
  configuré, la route refuse en production ; la signature est comparée en
  temps constant.
- **Anti-rejeu** : un événement de plus de cinq minutes est rejeté.
- **Quota** dédié de 120 requêtes par minute (les rafales d'accusés après un
  envoi groupé passent, un pilonnage non).
- **Corrélation** : chaque trace du journal `notifications` conserve désormais
  `providerMessageId` (l'identifiant `re_…` renvoyé par Resend). Sans lui,
  aucun accusé n'était rattachable — c'était la pièce manquante.
- **Effet** : `email.delivered` / `opened` / `clicked` passent la trace en
  `delivered` ; `bounced` / `complained` en `failed`, avec une raison en
  français. Un rebond n'est jamais masqué par un « ouvert » arrivé plus tard.
- Un événement sans trace correspondante est **acquitté sans effet** : sinon
  Resend réessaie en boucle.

### À faire dans les consoles (hors code)

1. Vercel → projet **api** → variables : `RESEND_WEBHOOK_SECRET` =
   `whsec_…` fourni par Resend. *(ajouté le 9/12/2026, en attente du
   redéploiement)*
2. Resend → Webhooks → modifier l'URL :
   `https://muana-bitinda-livraison-api.vercel.app/api/notifications/resend/webhook`
3. Redéployer l'API pour que le secret soit lu.

## 3. Espace de travail

Trois choses faisaient ressembler l'administration à la page vitrine :

1. **Une liste plate de dix-huit entrées** dans la barre latérale. Elle est
   groupée : Pilotage, Opérations, Clients et demandes, Communication, Réseau
   et équipe, Site public, Administration. Une section vide pour le rôle
   courant ne s'affiche pas.
2. **Les onglets du site dans l'en-tête** (Services, Destinations, À propos,
   Devis). Dans l'administration, ils sont retirés : « Site public » et le
   contact restent.
3. **Le pied de page marketing** sous chaque formulaire. En mode compact
   (`<SiteFooter compact />`), il tient sur une bande : mentions, téléphone,
   e-mail.

L'écran **Incidents** sert de référence de densité :

- trois compteurs (ouverts, gravité élevée, total) ;
- une bande de couleur en marge pour la gravité (faible / moyenne / élevée) ;
- filtres en pastilles, état actif lisible ;
- cartes alignées, photo en vignette, description sur trois lignes ;
- sur téléphone, la vignette « sans photo » disparaît pour laisser la largeur
  au texte.

Captures vérifiées en 1280 px et 390 px : aucun débordement horizontal.

## Vérifications

| Contrôle | Résultat |
| --- | --- |
| `tsc` API et site | 0 erreur |
| `eslint` site | 0 erreur |
| Unitaires API | 202/202 |
| e2e API | 144/144 |
| `next build` | OK |
