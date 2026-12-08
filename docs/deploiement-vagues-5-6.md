# Mise en production — vagues 5 et 6 (2026-12-08)

## Ce qui est en ligne

Les trois projets Vercel de l'équipe `pharma-flow1` servent désormais `main`
(commit `5daa530`, PR #64 → #67 fusionnées, déploiements lancés à la main car
les déploiements automatiques au push sont désactivés sur les projets).

| Projet | Rôle | Déploiement de production | État |
| --- | --- | --- | --- |
| `muana_bitinda_logistique` | API NestJS (déploiement de test, sans domaine public) | `dpl_NvnQDsV4xXNPRNkKsZSmxHx1F2yu` | READY |
| `muana-bitinda-livraison-api` | API secondaire (`muana-bitinda-livraison-api.vercel.app`, celle qu'appelle le site) | `dpl_ArYkwBMErDvFfRpb6Uf6Zevhht7K` | READY, promu en production |
| `muana-bitinda-livraison-web` | Site Next.js (`muana-bitinda-livraison-web.vercel.app` **et** `muanabitindalogistique.vercel.app`) | `dpl_4hnYui4ePUkxMcoMgjRRF75G9xj8` | READY, promu en production |

Contenu mis en ligne :

- **vague 5** — WhatsApp Business (Meta Cloud API) : envoi automatique et
  manuel, centre de notifications, webhook HMAC, anti-doublon
  (`docs/vague5-whatsapp.md`) ;
- **vague 6** — photos de colis choisies depuis l'appareil photo ou la galerie
  (plus de champ URL), affichage dans la fiche colis, envoi serveur vers
  Firebase Storage (`docs/vague6-photos.md`).

## Ce qui a bloqué, et pourquoi c'est corrigé

1. **Le projet API ne se déployait plus depuis la vague 5.** Vercel Hobby
   n'autorise qu'un cron par jour ; le `*/10 * * * *` du module WhatsApp
   faisait échouer chaque déploiement (`Hobby accounts are limited to daily
   cron jobs`). La production est donc restée bloquée sur `3649e87` (vague 4)
   jusqu'à maintenant. Corrigé : cron `0 6 * * *`, file traitée à la demande
   le reste de la journée (bouton « Traiter la file », ou planificateur
   externe avec `x-cron-secret`).
2. **Le premier déploiement des photos ne pouvait pas fonctionner** : les URL
   signées Firebase expirent en 7 jours (photos mortes une semaine plus tard)
   et le nom du bucket n'était pas résolu. Corrigé : URL à jeton stable
   (`firebaseStorageDownloadTokens`) et recherche automatique du bucket
   (`FIREBASE_STORAGE_BUCKET`, `<projet>.firebasestorage.app`,
   `<projet>.appspot.com`).

## Vérifications faites

- unit API **175/175**, e2e API **82/82** ;
- `tsc --noEmit` API et web : 0 erreur ; `nest build` et `next build` : OK ;
- les trois déploiements sont `READY` et `PROMOTED` avec le bon commit.

## À vérifier par l'exploitant (une fois)

- **Bucket Firebase Storage** : si la console Firebase n'a jamais ouvert
  *Build → Storage*, aucun bucket n'existe encore. L'API répond alors
  `503` avec « Aucun bucket Firebase Storage n'existe pour ce projet ».
  Ouvrir *Build → Storage → Commencer*, puis réessayer.
- **Photo réelle** : sur un téléphone, `/admin/shipments/new` →
  *Prendre une photo* → aperçu → enregistrer → la fiche colis doit afficher la
  photo.
- **Cron WhatsApp** : définir `WHATSAPP_CRON_SECRET` sur le projet API pour
  autoriser les appels planifiés (`GET /api/whatsapp/cron`). Sans ce secret,
  la route refuse tout — c'est voulu.

## Notes techniques

- Les déploiements automatiques au push restent désactivés sur les trois
  projets (`gitProviderOptions.createDeployments = "disabled"`) : chaque mise
  en production passe par `create_deployment` avec `git_source` sur `main`.
- L'espace de travail de l'agent n'a pas d'accès réseau vers `*.vercel.app` :
  la disponibilité a été constatée par l'état `READY` / `PROMOTED` des
  déploiements et l'attribution des alias de production, pas par une requête
  HTTP directe.

## Le lien « muanabitindalogistique.vercel.app » (corrigé le 2026-12-08)

Ce nom pointait vers le **mauvais projet** : `muana_bitinda_logistique`, un
projet qui ne contient que l'API (aucune page web). Il renvoyait donc une page
vide ou « Protected Deployment », jamais le site.

Le nom a été **déplacé** vers le projet du site (`muana-bitinda-livraison-web`),
qui répond désormais sur les deux adresses :

- <https://muanabitindalogistique.vercel.app> *(l'adresse que vous utilisiez)*
- <https://muana-bitinda-livraison-web.vercel.app>

Le projet API reste joignable sur `muana-bitinda-livraison-api.vercel.app`, qui
est l'adresse utilisée par le site (`NEXT_PUBLIC_API_URL`).
