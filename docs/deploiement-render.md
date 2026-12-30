# Render — pas à pas (plan gratuit)

Objectif : remettre l'API et le site en ligne sur Render, sans rien changer
au code. Comptez **15 minutes**, dont 10 à copier des variables.

| Application | Root Directory | Nom du service | Health Check Path | Plan |
|---|---|---|---|---|
| API NestJS | `apps/api` | `muana-bitinda-api` | `/health` | Free |
| Site Next.js | `apps/web` | `muana-bitinda-web` | `/api/health` | Free |

> **Sondes de santé.** Le site expose maintenant une sonde légère
> (`/api/health`, réponse `{"ok":true,"service":"web"}`) qui n'appelle ni la
> base ni l'API : laisser la sonde sur `/` faisait passer une API lente pour un
> service mort, et Render redémarrait le site en boucle (502 intermittents).
> Côté API, `/` **et** `/health` répondent `200` depuis le correctif : une
> racine en 404 faisait tourner le service indéfiniment sur « Application
> loading ».
>
> **Délai des appels API.** Tous les appels du site vers l'API sont désormais
> bornés (8 s par défaut, réglable par `API_TIMEOUT_MS`, max 30 s). Sans cela,
> une API éteinte suspendait le rendu jusqu'au 502 de Render. Si la sonde de
> l'API dort (plan gratuit : 15 min d'inactivité), la page répond quand même
> avec ses contenus de repli.

> Plan gratuit : le service s'endort après 15 min sans visiteur, la
> première visite suivante prend ~30 s, puis tout redevient normal. Aucune
> carte bancaire n'est demandée.

---

## Étape 0 — Récupérer les valeurs depuis Vercel (2 min)

Render ne lit pas les variables de Vercel.

1. **vercel.com** → projet **`muana-bitinda-livraison-api`** → *Settings* →
   *Environment Variables* → bouton **Download .env** (`… .env.local`).
2. Ouvrir le fichier téléchargé dans un éditeur de texte : il contient
   toutes les valeurs, une par ligne.
3. Faire de même pour le projet web (`muana-bitinda-livraison-web`) : on y
   prendra `NEXT_PUBLIC_FIREBASE_API_KEY`, `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`.

Garder ce fichier ouvert : c'est la seule source à copier.

---

## Étape 1 — Créer l'API (5 min)

1. **render.com** → *Get Started* → **Sign in with GitHub**
   (compte `businesscongoinfo-star`), puis autoriser Render à voir le dépôt
   `MUANA-BITINDA-LIVRAISON` (option *Only select repositories*).
2. Bouton **New +** → **Web Service** → choisir le dépôt
   `MUANA-BITINDA-LIVRAISON` → **Connect**.
3. Remplir exactement :

| Champ | Valeur |
|---|---|
| Name | `muana-bitinda-api` |
| Language / Runtime | `Node` |
| Branch | `arena/e7ea82b9-muana-bitinda-livraison` (ou `main` plus tard) |
| Root Directory | `apps/api` |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start:prod` |
| Health Check Path | `/health` |
| Instance Type | `Free` |
| Region | `Frankfurt (EU Central)` |

4. Descendre à **Environment Variables** → *Add Environment Variable*, une
   ligne par entrée ci-dessous. **Seules ces 6 sont obligatoires** :

| Clé | Valeur à copier |
|---|---|
| `FIREBASE_PROJECT_ID` | ligne `FIREBASE_PROJECT_ID=` du `.env` |
| `FIREBASE_CLIENT_EMAIL` | ligne `FIREBASE_CLIENT_EMAIL=` |
| `FIREBASE_PRIVATE_KEY` | ligne `FIREBASE_PRIVATE_KEY=` — **la valeur entière**, avec les `\n` et les guillemets s'il y en a |
| `FIREBASE_STORAGE_BUCKET` | ligne `FIREBASE_STORAGE_BUCKET=` |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | fichier `.env` du **projet web** |
| `CORS_ORIGINS` | `https://muana-bitinda-web.onrender.com` (provisoire, à ajuster à l'étape 3) |

5. *Create Web Service*. Le build prend 3–5 min. À la fin, noter l'adresse
   affichée en haut : `https://muana-bitinda-api.onrender.com`.

**Contrôle** : ouvrir `https://muana-bitinda-api.onrender.com/health` —
on doit lire `{"ok":true,"database":"firestore",...}`.
Si `"database":"demo"` : une variable Firebase est vide ou la clé privée a
été tronquée (recommencer en recopiant la valeur entière).

---

## Étape 2 — Créer le site (5 min)

**New +** → **Web Service** → même dépôt → puis :

| Champ | Valeur |
|---|---|
| Name | `muana-bitinda-web` |
| Runtime | `Node` |
| Branch | identique à l'API |
| Root Directory | `apps/web` |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start` |
| Health Check Path | `/api/health` |
| Instance Type | `Free` |
| Region | `Frankfurt (EU Central)` |

Variables (4 obligatoires) :

| Clé | Valeur |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://muana-bitinda-api.onrender.com/api` |
| `NEXT_PUBLIC_SITE_URL` | `https://muana-bitinda-web.onrender.com` |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | fichier `.env` du projet web |
| `API_PROXY_TARGET` | `https://muana-bitinda-api.onrender.com` (sans `/api`) |

Facultatif, pour les photos d'articles : `SUPABASE_URL` et
`SUPABASE_SERVICE_ROLE_KEY` (valeurs du projet API Vercel).

> `NEXT_PUBLIC_*` est gravé **au moment du build**. Toute correction
> ultérieure de ces valeurs impose *Manual Deploy* → *Clear build cache*.

---

## Étape 3 — Autoriser le domaine dans Firebase (1 min) ⚠️

Sans cette étape, **personne ne peut se connecter** (client, agent,
fournisseur) : Firebase refuse le domaine inconnu.

1. **console.firebase.google.com** → projet `muana-bitinda-livraison`.
2. *Authentication* → onglet *Settings* → **Authorized domains** →
   *Add domain* → `muana-bitinda-web.onrender.com`.

Puis vérifier les deux réglages croisés :

- Render, service **API** → *Environment* → `CORS_ORIGINS` =
  `https://muana-bitinda-web.onrender.com` → *Save* (redéploiement
  automatique).
- Render, service **API** → `PUBLIC_SITE_URL` =
  `https://muana-bitinda-web.onrender.com` (facultatif, sert aux liens
  envoyés par e-mail/SMS).

---

## Étape 4 — Vérifier (2 min)

```
/health                                  → {"ok":true,"database":"firestore"}
/api/shop/marketplace                    → JSON avec "vendors"
/boutique                                → vitrine
/acces-boutique  puis /fournisseur       → connexion boutique
/compte/espace                           → historique + rattachement commande
/fournisseur/messages                    → messagerie
```

Puis, sur téléphone : ouvrir `/boutique` et se connecter (le domaine
Firebase est maintenant autorisé).

---

## Ce qui reste à faire plus tard (facultatif)

- **E-mails** : dans **Administration → E-mails**, choisir Brevo ou Resend, coller
  la clé et l'adresse d'expéditeur validée. Sans clé, les messages attendent
  48 h dans le journal, puis partent dès qu'elle est enregistrée. Le SMTP
  (Gmail compris) ne fonctionne pas sur le plan gratuit de Render.
- **SMS / WhatsApp** : variables `TWILIO_*` / `WHATSAPP_*`.
- **Cron WhatsApp** (facultatif) : Render → *New +* → *Cron Job*,
  commande `curl -fsS -H "x-cron-secret: $WHATSAPP_CRON_SECRET" https://muana-bitinda-api.onrender.com/api/whatsapp/cron`,
  planification `*/30 * * * *`.
- **Domaine propre** : Render → *Settings* → *Custom Domain*, puis reporter
  l'adresse dans `NEXT_PUBLIC_SITE_URL` et `CORS_ORIGINS` et redéployer.

## En cas de problème

| Symptôme | Cause | Correction |
|---|---|---|
| Service bloqué sur « Application loading » | sonde de santé sur une route en 404 | API : `/health` (ou `/`) ; site : `/api/health` |
| Pages en 502 par intermittence | sonde sur `/` = page qui attend l'API | site : Health Check Path `/api/health` |
| Build échoue sur `nest: not found` | `npm ci` sans les devDependencies | Build Command doit contenir `--include=dev` |
| `/health` répond 502 au début | service en cours de démarrage | attendre 1 min, la première fois ~40 s |
| `"database":"demo"` | clé Firebase absente/tronquée | recopier `FIREBASE_PRIVATE_KEY` en entier |
| Connexion impossible (« domaine non autorisé ») | étape 3 oubliée | ajouter le domaine Render dans Firebase |
| Pages vides, données absentes | `NEXT_PUBLIC_API_URL` faux ou site pas rebuild après changement | corriger la variable puis *Manual Deploy* + *Clear build cache* |
| Erreur CORS dans la console | `CORS_ORIGINS` ne contient pas l'adresse du site | corriger la variable de l'API |

## Paiements MonéRails (encaissement et décaissement)

Variables du service **API** :

- `MONERAIL_KEY` : `mr_test_…` pour les essais, `mr_live_…` pour l'argent réel. Les
  décaissements exigent une clé créée par un membre Owner, Finance ou Approver.
- `MONERAIL_WEBHOOK_SECRET` : le `whsec_…` affiché une seule fois à la création du webhook.

Webhook à créer dans MonéRails (Developers › Webhooks, préréglage « Payments ») :
`https://<adresse de l'API>/api/payments/monerails/webhook`. Les modes test et réel ont
chacun leur webhook et leur secret.

En mode test, seuls les numéros `242 00000001` (réussi), `242 00000002` (reste en attente) et `242 00000003`
(échoué) sont acceptés pour le Congo.
