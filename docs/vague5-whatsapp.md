# Vague 5 — Notifications WhatsApp

> Module WhatsApp Business (Meta Cloud API) : envoi automatique à chaque étape,
> envoi manuel depuis les dossiers, centre de notifications et paramètres
> Super Administrateur.
>
> Règle cardinale, tenue de bout en bout : **un message n'est « envoyé » que si
> le fournisseur l'a accepté**, et « distribué / lu » n'arrive que par l'accusé
> de Meta (webhook signé). Le module n'annonce jamais un succès qu'il n'a pas
> observé.

---

## 1. Ce qui est livré

| Exigence | Où |
| --- | --- |
| Bouton 🟢 « Envoyer une notification WhatsApp » par dossier | `apps/web/src/app/admin/shipments/[id]/whatsapp-panel.tsx` |
| Aperçu depuis le dossier, sans ressaisie | `POST /api/whatsapp/preview` |
| Confirmation puis envoi | `POST /api/whatsapp/send` |
| 22 événements automatiques + gabarits | `apps/api/src/whatsapp/whatsapp.ts` |
| Réglages par événement (OUI/NON) | `PUT /api/whatsapp/settings` (`allowedEvents`) |
| Bouton « Réessayer l'envoi » | `POST /api/whatsapp/messages/:id/retry` |
| Intégration officielle Cloud API | `whatsapp-client.service.ts` (Graph v21.0) |
| Webhooks de statut signés | `whatsapp-webhook.controller.ts` |
| Consentement et préférences client | `whatsapp.service.ts` (`consentOf`, `setConsent*`), `customer.dto.ts` |
| Centre de notifications (9 colonnes, 8 statuts) | `GET /api/whatsapp/messages`, `/admin/whatsapp` |
| Paramètres Super Admin + statistiques | `GET|PUT /api/whatsapp/settings`, `GET /api/whatsapp/stats` |
| Trois canaux visibles par dossier, sans doublon | `GET /api/whatsapp/shipments/:id` |
| Déclencheur planifié | `POST /api/whatsapp/cron` + `apps/api/vercel.json` |
| 10 scénarios de test + 12 tests supplémentaires | `apps/api/test/whatsapp.e2e-spec.ts` (22 tests) |

---

## 2. Routes

| Méthode | Route | Accès |
| --- | --- | --- |
| `GET` | `/api/whatsapp/settings` | connecté (lecture), secrets en booléens |
| `PUT` | `/api/whatsapp/settings` | `settings.manage` |
| `GET` | `/api/whatsapp/templates` | `settings.manage` — modèles réellement approuvés chez Meta |
| `GET` | `/api/whatsapp/events` | connecté — catalogue et tonalité |
| `POST` | `/api/whatsapp/preview` | `shipments.read` — **aucun envoi** |
| `POST` | `/api/whatsapp/send` | `shipments.status` |
| `POST` | `/api/whatsapp/messages` | `shipments.status` — texte libre direct |
| `POST` | `/api/whatsapp/messages/:id/retry` | `shipments.status` |
| `POST` | `/api/whatsapp/run` | `settings.manage` |
| `GET` | `/api/whatsapp/messages` | connecté, filtré par périmètre d'agence |
| `GET` | `/api/whatsapp/messages/:id` | connecté, 404 hors périmètre |
| `GET` | `/api/whatsapp/shipments/:id` | `shipments.read` — messages + canaux |
| `GET` | `/api/whatsapp/stats` | `settings.manage` |
| `POST` | `/api/whatsapp/consent` | `customers.manage` |
| `GET/POST` | `/api/whatsapp/webhook` | public, **signature HMAC obligatoire** |
| `GET/POST` | `/api/whatsapp/cron` | secret partagé `WHATSAPP_CRON_SECRET` |

### Périmètre

`agencyScope()` : Super Admin et Admin voient tout le réseau ; les autres rôles
ne voient que leur agence, plus les messages sans agence (envois système). Un
message hors périmètre répond **404**, pas 403 : on ne confirme pas l'existence
d'une conversation d'un autre bureau.

---

## 3. Cycle de vie d'un message

```
PENDING → SENDING → ACCEPTED → DELIVERED → READ
                 ↘ RETRY (5 min, 15 min, 1 h, 3 h) → FAILED
                 ↘ FAILED (transport non configuré / refus définitif)
SKIPPED (volontaire : pas de numéro, consentement refusé, réglage fermé)
```

- `ACCEPTED` = Meta a renvoyé un `wamid`. Rien de plus.
- `DELIVERED` / `READ` = uniquement par webhook signé.
- Le statut **ne recule jamais** (un `delivered` après un `read` est ignoré).
- `SKIPPED` n'est pas relançable : relancer un message refusé pour consentement
  serait une violation. L'API répond 409 avec la cause.

### Anti-doublon

Clé d'idempotence :
- automatique : `shipmentId:event:whatsapp` ;
- manuel : `shipmentId:event:hash(texte)`.

Un même événement rejoué (double clic, retry réseau) renvoie la ligne existante
avec `duplicate: true` — jamais deux messages.

### Fenêtre de 24 h

Un **texte libre** n'est accepté par WhatsApp que si le client a écrit dans les
24 dernières heures. Le module :

1. enregistre chaque message entrant (`touchInbound`) ;
2. lit cette date dans la fiche client au moment de l'aperçu et de l'envoi ;
3. hors fenêtre, refuse un texte personnalisé avec une explication — il **ne
   substitue pas** un modèle, le client lirait autre chose que ce qui a été relu ;
4. sans texte personnalisé, part en modèle approuvé si `templateName` est
   configuré, sinon échoue explicitement (« Modèle non configuré »).

---

## 4. Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `WHATSAPP_TOKEN` | Jeton permanent (Meta > WhatsApp > API Setup) |
| `WHATSAPP_PHONE_NUMBER_ID` | Numéro expéditeur |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WABA (lister les modèles) |
| `WHATSAPP_APP_SECRET` | Signature HMAC des webhooks |
| `WHATSAPP_VERIFY_TOKEN` | Défi de vérification du webhook |
| `WHATSAPP_DEFAULT_COUNTRY_CODE` | Indicatif par défaut (242) |
| `WHATSAPP_API_VERSION` | Version Graph (v21.0) |
| `WHATSAPP_CRON_SECRET` | Secret du déclencheur planifié |
| `WHATSAPP_TEMPLATE_NAME` / langue | Modèle par défaut |
| `WHATSAPP_GRAPH_URL` | Racine Graph surchargée — **tests uniquement** |

Les secrets ne sont **jamais** renvoyés par l'API ni saisis dans un écran :
`GET /settings` renvoie `secrets: { tokenConfigured, appSecretConfigured, verifyTokenConfigured }`.

---

## 5. Exploitation

### Brancher le canal

1. Créer l'application Meta, récupérer jeton, `phone_number_id`, WABA.
2. Renseigner les variables dans Vercel (API), puis redéployer.
3. Créer et faire approuver un modèle utilitaire (`mb_notification`, langue `fr`).
4. Dans `/admin/whatsapp` : ouvrir le canal, cocher les événements, saisir le
   nom du modèle, choisir les agences autorisées si déploiement progressif.
5. Webhook Meta → `https://<api>/api/whatsapp/webhook`, jeton de vérification
   `WHATSAPP_VERIFY_TOKEN`, s'abonner à `messages`.
6. Vérifier avec `/admin/whatsapp` : un message de test doit passer
   `ACCEPTED`, puis `DELIVERED` après l'accusé.

### Cron

`apps/api/vercel.json` programme `POST /api/whatsapp/cron` toutes les 10 minutes.
Le cron Vercel appelle la route avec l'en-tête `x-cron-secret`. Sans
`WHATSAPP_CRON_SECRET` configuré, la route refuse tout (403).

---

## 6. Tests

`apps/api/test/whatsapp.e2e-spec.ts` — 22 tests, faux serveur Graph local
(`WHATSAPP_GRAPH_URL`) : l'API transmet réellement la requête, le test vérifie le
corps envoyé à Meta (modèle, variables, destinataire) sans dépendre du réseau.

1. Enregistrement du colis en Chine → message automatique (`ACCEPTED`)
2. Départ de Chine → message automatique
3. Arrivée au Congo → message automatique au bureau destinataire
4. Disponibilité au retrait → message avec bureau et ville
5. Livraison terminée → message `DELIVERED`
6. Envoi manuel : aperçu sans envoi, texte modifié, confirmation
7. Échec fournisseur → `RETRY`, puis nouvelle tentative réussie
8. Numéro invalide → jamais `ACCEPTED`
9. Consentement refusé (`STOP`) → `SKIPPED`, aucun appel réseau
10. Absence de doublons (événement rejoué, texte identique)

Plus : webhook `delivered`/`read`, webhook sans signature (403), défi de
vérification, jeton jamais exposé, refus d'un non-administrateur, canal fermé,
cron sans secret (403) puis avec secret.

Sortie actuelle : **22/22** pour ce fichier ; suite complète API
**168 tests unitaires** + **76 tests e2e**.

---

## 7. Limites assumées

- **Isolation applicative, pas RLS** : le cloisonnement des agences passe par
  les gardes et `agencyScope()`, pas par des règles au niveau du stockage.
- **Un seul fournisseur** (Meta Cloud API). Un agrégateur compatible Graph
  fonctionnerait via `WHATSAPP_GRAPH_URL`, mais n'est pas testé en production.
- **Comptes WhatsApp Business** : Meta limite le débit d'envoi selon le niveau
  du compte ; le module respecte les erreurs (`131026`, `131047`…) et explique
  la cause au guichet.
- **Textes non traduits** : les gabarits sont en français ; les autres langues de
  la plateforme (phase 12) demanderont une version par langue du modèle.

## Note d'exploitation — plan Hobby Vercel

Le plan Hobby de Vercel n'autorise **qu'un seul déclenchement de cron par
jour**. Un `*/10 * * * *` faisait échouer le déploiement du projet API
(`muana-bitinda-livraison-api`, erreur « Hobby accounts are limited to daily
cron jobs »), ce qui empêchait toute mise en production.

Réglage retenu : **`0 6 * * *`** (une fois par jour à 06:00 UTC) dans
`apps/api/vercel.json`. Pour le reste de la journée, la file se traite :

- automatiquement après chaque envoi réussi (les éléments prêts partent
  immédiatement) ;
- à la demande avec le bouton **Traiter la file** du centre de notifications
  (`POST /api/whatsapp/run`, réservé aux administrateurs) ;
- depuis un planificateur externe (cron-job.org, GitHub Actions…) appelant
  `GET /api/whatsapp/cron` avec l'en-tête `x-cron-secret`.

Passage au plan Pro : remettre `*/10 * * * *` pour un traitement toutes les
dix minutes.
