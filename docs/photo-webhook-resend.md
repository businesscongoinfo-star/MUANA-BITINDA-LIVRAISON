# Photo (« entityId must be a UUID »), webhook Resend, espace de travail

État au 9 décembre 2026. `main` = `f036379`.

## 1. « Quand j'ajoute une image, ça fait n'importe quoi »

Message affiché sous le champ, mot pour mot : **`entityId must be a UUID`**.

### Cause

Les deux formulaires qui photographient **avant** d'enregistrer :

- `/admin/shipments/new` — le colis n'a pas encore d'identifiant ;
- `/admin/incidents` — l'incident non plus.

`PhotoField` envoie donc `entityId = draft-<uuid>`. La route
`POST /api/files/photo` validait ce champ avec `@IsUUID()` : l'API répondait
**400**, le message brut de `class-validator` (en anglais) s'affichait sous le
bouton, et **aucune photo n'était stockée**.

### Correctif

Le champ accepte exactement deux formes :

- un UUID (dossier existant) ;
- `draft-<1 à 64 caractères alphanumériques ou tirets>` (dossier en cours de
  création).

`draft-../../secret` reste refusé (deux barrières : la validation, puis le
nettoyage du segment dans le stockage). Message d'erreur en français.

Les incidents **affichent** la photo jointe : elle était enregistrée dans
`photoUrls` mais jamais rendue dans la liste.

### Tests

`apps/api/test/files.e2e-spec.ts` : brouillon accepté (201, ou 503 si le
stockage n'est pas configuré — jamais 400) ; identifiant fabriqué refusé.

**En production ?** Oui : l'API déployée pendant cette session tourne sur
`f036379` (`/health` le confirme). Le correctif photo est donc actif même si le
site n'a pas encore été redéployé.

## 2. Webhook Resend

Deux problèmes distincts, pas un :

1. le webhook configuré pointait vers
   `https://muana-bitinda-livraison-web.vercel.app` — le site Next.js, où la
   route n'existe pas ;
2. même bien reçu, un accusé n'aurait rien pu mettre à jour : l'identifiant
   `re_…` renvoyé par Resend **n'était pas conservé** sur la trace d'envoi.

### La route

`POST /api/notifications/resend/webhook`.

- **Signature Svix obligatoire** : `svix-id`, `svix-timestamp`,
  `svix-signature` et `RESEND_WEBHOOK_SECRET` (`whsec_…`), comparaison en temps
  constant. Sans secret configuré, refus en production.
- **Anti-rejeu** : événement de plus de cinq minutes rejeté.
- **Quota** dédié : 120 requêtes par minute.
- **Corrélation** : chaque trace conserve `providerMessageId`, le seul lien
  possible entre un e-mail parti et son accusé.
- **Effet** : `delivered` / `opened` / `clicked` → `delivered` ; `bounced` /
  `complained` → `failed` avec une raison en français. Un rebond n'est jamais
  masqué par un « ouvert » plus tardif.
- Un événement sans trace correspondante est acquitté sans effet (sinon Resend
  réessaie en boucle).

### État des réglages

| Réglage | État |
| --- | --- |
| `RESEND_WEBHOOK_SECRET` sur Vercel (projet api) | **posé** (`FMOilLEzRWvGBb1v`, chiffré, production + preview) |
| API redéployée avec ce secret | **oui** — `dpl_2P7XTpbVpMst3RzxrRXM38jPxUis`, READY/PROMOTED, alias `muana-bitinda-livraison-api.vercel.app` |
| URL du webhook côté Resend | **corrigée** par l'utilisateur : `https://muana-bitinda-livraison-api.vercel.app/api/notifications/resend/webhook` |

Il reste à provoquer un envoi réel (Réglages → « Tester l'envoi ») puis à
ouvrir Resend → Webhooks : les événements doivent apparaître.

## 3. Espace de travail

Ce qui faisait ressembler l'administration à la vitrine :

1. **une liste plate de dix-huit entrées** → groupée en Pilotage, Opérations,
   Clients et demandes, Communication, Réseau et équipe, Site public,
   Administration (une section vide pour le rôle courant ne s'affiche pas) ;
2. **les onglets du site dans l'en-tête** (Services, Destinations, À propos,
   Devis) → retirés dans l'administration ; « Site public » et le contact
   restent ;
3. **le pied de page marketing** sous chaque formulaire → bande compacte
   (`<SiteFooter compact />`).

L'écran **Incidents** sert de référence de densité : trois compteurs, bande de
gravité en marge, filtres en pastilles, vignette de photo, cartes lisibles sur
téléphone (390 px vérifié, sans débordement).

## Vérifications

| Contrôle | Résultat |
| --- | --- |
| `tsc` API et site | 0 erreur |
| `eslint` site | 0 erreur |
| Unitaires API | 202/202 |
| e2e API | 144/144 |
| `next build` | OK |
| `/health` production | `f036379`, region `iad1` |
