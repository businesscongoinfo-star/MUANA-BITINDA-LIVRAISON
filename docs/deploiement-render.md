# Déploiement sur Render

Vercel a bloqué l'équipe (fair use, jusqu'au 12/01/2027). Ce document décrit
la bascule vers **Render** : le code n'a pas besoin d'être modifié, seul
l'hébergement change.

| Application | Dossier | Service Render | Plan |
|---|---|---|---|
| API NestJS | `apps/api` | `muana-bitinda-api` | free |
| Site Next.js | `apps/web` | `muana-bitinda-web` | free |

Le Blueprint est `render.yaml`, **à la racine du dépôt** (Render ne lit un
Blueprint que là). Il décrit les deux services et l'inventaire des variables ;
aucune valeur secrète n'y figure (`sync: false` = à saisir dans le dashboard).

---

## 1. Créer les deux services (2 minutes)

1. **render.com** → se connecter **avec GitHub** (`businesscongoinfo-star`).
2. **New → Blueprint** → choisir `MUANA-BITINDA-LIVRAISON`.
3. Render affiche les deux services et la liste des variables à saisir.
   Ne rien inventer : les remplir avec l'étape 2, puis **Apply**.
4. Déployer **l'API d'abord** : le site a besoin de son adresse.

> Si le Blueprint est ignoré (Render demande parfois un dépôt « Blueprint »
> à la première connexion), créer les services à la main : **New → Web
> Service**, dépôt, branche `main`, **Root Directory** `apps/api`, Build
> `npm ci --include=dev && npm run build`, Start `npm run start:prod`,
> Health Check `/health`, Node 22. Idem pour `apps/web` (Start
> `npm run start`, Health Check `/`).

> Coût : les plans gratuits suffisent, mais un service gratuit s'endort
> après 15 min d'inactivité (première visite ~30 s). Le plan `starter`
> (7 $/service/mois) supprime la veille.

---

## 2. Remplir les variables

Render ne lit pas les variables de Vercel. Récupérer les valeurs :
**Vercel → projet → Settings → Environment Variables → Download .env**.

### API — 42 variables (`render.yaml`, service `muana-bitinda-api`)

| Groupe | Variables | Remarque |
|---|---|---|
| Firebase (obligatoire) | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` | sans elles, l'API démarre en mode démonstration |
| Firebase client | `NEXT_PUBLIC_FIREBASE_API_KEY` | vérification des jetons des comptes clients |
| E-mail | `RESEND_API_KEY`, `RESEND_ACCOUNT_EMAIL`, `RESEND_FROM`, `RESEND_WEBHOOK_SECRET`, `MAIL_FROM`, `MAIL_BRAND`, `SMTP_*`, `SUPPORT_EMAIL` | facultatif : sans clé, les messages sont seulement journalisés |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM` | facultatif, chaque SMS est facturé |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_CRON_SECRET` | facultatif |
| Contacts | `CONTACT_EMAIL`, `CONTACT_PHONE`, `CONTACT_ADDRESS` | affichés sur le site |
| Amorçage | `BOOTSTRAP_TOKEN`, `BOOTSTRAP_EMAIL`, `BOOTSTRAP_PASSWORD`, `BOOTSTRAP_NAME` | à supprimer après création de l'admin |
| À ajuster | `CORS_ORIGINS`, `PUBLIC_SITE_URL` | mettre l'adresse Render du site **après** son premier déploiement |

`FIREBASE_PRIVATE_KEY` : coller la valeur **entière** de Vercel, guillemets
compris s'ils y sont. Les `\n` littéraux sont restaurés par le code.

### Site — 13 variables (`render.yaml`, service `muana-bitinda-web`)

| Variable | Valeur |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://muana-bitinda-api.onrender.com/api` (adresse réelle du service API) |
| `NEXT_PUBLIC_SITE_URL` | adresse publique du site Render |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | projet web Vercel |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `muana-bitinda-livraison.firebaseapp.com` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | projet API Vercel (photos d'articles) |
| `API_PROXY_TARGET` | `https://muana-bitinda-api.onrender.com` (sans `/api`) |

> ⚠️ Les variables `NEXT_PUBLIC_*` sont **figées au moment du build**.
> Après tout changement : Render → **Manual Deploy** → *Clear build cache*,
> sinon l'ancienne valeur reste dans le bundle navigateur.

---

## 3. Vérifier

```bash
curl https://muana-bitinda-api.onrender.com/health
# {"ok":true,"database":"firestore","uptime":...}

curl https://muana-bitinda-api.onrender.com/api/shop/marketplace
curl -I https://muana-bitinda-web.onrender.com/boutique
```

`"database":"demo"` dans `/health` = variables Firebase manquantes ou
illisibles : l'API répond mais ne lit aucune donnée réelle.

Puis dans le navigateur : `/boutique`, `/acces-boutique`,
`/compte/espace` (historique + rattachement d'une commande),
`/fournisseur/messages`.

---

## 4. Ne pas oublier après la bascule

- **Firebase Authentication → Settings → Authorized domains** : ajouter
  `muana-bitinda-web.onrender.com`. Sans ça, la connexion échoue pour tout
  le monde (le domaine Render n'est pas reconnu).
- **CORS** : mettre à jour `CORS_ORIGINS` de l'API avec l'adresse Render du
  site, puis redéployer l'API (valeur lue à l'exécution).
- **Cron WhatsApp** : le `crons` de `apps/api/vercel.json` n'existe pas sur
  Render. Créer un **Cron Job** (`*/30 * * * *`) :
  `curl -fsS -H "x-cron-secret: $WHATSAPP_CRON_SECRET" https://muana-bitinda-api.onrender.com/api/whatsapp/cron`
- **Domaine propre** : Render → Settings → Custom Domain, puis reporter
  l'adresse dans `NEXT_PUBLIC_SITE_URL` et `CORS_ORIGINS` et redéployer.
- Quand Vercel sera débloqué (Pro ou fin du fair use), les deux peuvent
  coexister : seul le DNS et les liens envoyés aux clients décident du site
  actif.
