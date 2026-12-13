# Déploiement sur Render

Vercel a bloqué l'équipe (fair use, jusqu'au 12/01/2027). Ce document
décrit la bascule vers **Render**, sans rien modifier dans le code : les
deux applications y tournent telles quelles.

| Application | Dossier | Service Render | Plan |
|---|---|---|---|
| API NestJS | `apps/api` | `muana-bitinda-api` | free |
| Site Next.js | `apps/web` | `muana-bitinda-web` | free |

Les Blueprints sont versionnés : `apps/api/render.yaml` et
`apps/web/render.yaml`. Aucune valeur secrète n'y figure (`sync: false`).

---

## 1. Charger les variables d'environnement sur Render

Render ne lit pas les variables de Vercel. Le plus simple : exporter les
valeurs depuis Vercel, puis les coller dans Render.

Dans **Vercel → Settings → Environment Variables**, cliquer sur
« Download .env » pour chaque projet, puis reporter :

**API (42 variables listées dans `apps/api/render.yaml`)**

| Variable | Où la trouver |
|---|---|
| `FIREBASE_PROJECT_ID` | projet API Vercel (`muana-bitinda-livraison`) |
| `FIREBASE_CLIENT_EMAIL` | idem |
| `FIREBASE_PRIVATE_KEY` | idem — coller la valeur **entière**, avec les `\n` |
| `FIREBASE_STORAGE_BUCKET` | idem |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | projet web Vercel |
| `RESEND_API_KEY`, `RESEND_ACCOUNT_EMAIL`, `RESEND_FROM`, `MAIL_FROM` | projet API Vercel |
| `CORS_ORIGINS` | à mettre à jour **après** le premier déploiement du site |
| `PUBLIC_SITE_URL` | à mettre à jour **après** le premier déploiement du site |

**Site web (13 variables listées dans `apps/web/render.yaml`)**

| Variable | Valeur |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://muana-bitinda-api.onrender.com/api` (adresse réelle du service API) |
| `NEXT_PUBLIC_SITE_URL` | adresse publique du site Render |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | projet web Vercel |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | projet API Vercel (photos d'articles) |
| `API_PROXY_TARGET` | même origine que l'API (`https://muana-bitinda-api.onrender.com`) |

> `NEXT_PUBLIC_*` est figé **au moment du build** : après tout changement,
> relancer un déploiement (Render → Manual Deploy), sinon l'ancienne valeur
> reste gravée dans le bundle navigateur.

---

## 2. Créer les services

1. Compte sur **render.com**, connecté avec GitHub (`businesscongoinfo-star`).
2. **New → Blueprint**, choisir `MUANA-BITINDA-LIVRAISON`.
3. Render lit `render.yaml` **à la racine du dépôt**. Comme les deux
   Blueprints vivent dans `apps/api/` et `apps/web/`, créer les services
   à la main est en pratique plus simple :
   - **New → Web Service** → dépôt, branche `main`, **Root Directory**
     `apps/api`, Build `npm ci --include=dev && npm run build`,
     Start `npm run start:prod`, Health Check `/health`, Node 22.
   - Idem pour `apps/web` : Build `npm ci --include=dev && npm run build`,
     Start `npm run start`, Health Check `/`.
4. Saisir les variables de l'étape 1 dans chaque service.
5. Déployer l'**API d'abord** (le site a besoin de son adresse).

> Coût : deux services gratuits suffisent techniquement, mais ils
> s'endorment après 15 min d'inactivité (première visite ~30 s) et le disque
> est éphémère. Le plan `starter` (7 $/service/mois) supprime la veille.

---

## 3. Vérifier

```bash
curl https://muana-bitinda-api.onrender.com/health
# {"ok":true,"database":"firestore","uptime":...}

curl https://muana-bitinda-api.onrender.com/api/shop/marketplace
curl -I https://muana-bitinda-web.onrender.com/boutique
```

Puis, dans le navigateur : `/boutique`, `/acces-boutique`,
`/compte/espace` (historique + rattachement d'une commande),
`/fournisseur/messages`.

`"database":"demo"` dans `/health` signifie que les variables Firebase
manquent ou sont illisibles : l'API répond mais ne lit aucune donnée
réelle.

---

## 4. Après la bascule

- Mettre à jour `CORS_ORIGINS` (API) et `PUBLIC_SITE_URL` avec l'adresse
  Render, puis redéployer l'API (ces valeurs sont lues à l'exécution).
- Redéployer le site après tout changement de `NEXT_PUBLIC_*`.
- Le cron WhatsApp de `apps/api/vercel.json` n'existe pas sur Render :
  utiliser un **Cron Job** Render (`*/30 * * * *`, commande
  `curl -fsS -H "x-cron-secret: $WHATSAPP_CRON_SECRET"
  https://muana-bitinda-api.onrender.com/api/whatsapp/cron`).
- Firebase Authentication exige d'autoriser le nouveau domaine :
  Console Firebase → Authentication → Settings → **Authorized domains**
  → ajouter `muana-bitinda-web.onrender.com`.
- Quand Vercel sera débloqué (ou en Pro), garder Render comme secours :
  les deux peuvent coexister, seul l'DNS/les liens décident du site actif.
