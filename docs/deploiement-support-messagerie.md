# Mise en production — support client, messagerie d'équipe (2026-12-08)

## Mise en ligne effective — 2026-12-08 (soir)

Le quota s'est libéré ; **API et site sont déployés et promus en production**
sur `main` = `77f7342` (PR #79 et #80 fusionnées).

| Projet | Déploiement | État |
| --- | --- | --- |
| `muana-bitinda-livraison-api` | `dpl_7JiY769mTHDdKqNzKsqNVKCiN5Si` | READY, alias `muana-bitinda-livraison-api.vercel.app` |
| `muana-bitinda-livraison-web` | `dpl_Cd3axNFRSLTLBNCA4yhBXE6h9eJK` | READY, alias `muanabitindalogistique.vercel.app` |

Vérifications faites après promotion :

- `GET https://muana-bitinda-livraison-api.vercel.app/health` → `{ok:true, commit:"77f7342"}` ;
- `GET …/api/public/support/contact` → bureaux, téléphones, horaires (route neuve,
  donc le module support public est bien chargé en production) ;
- `/login` → « Votre espace client », création de compte, « Accès équipe »,
  assistant et « Ouvrir un ticket sans attendre » ;
- `/aide` → assistant en tête de page, bureaux, FAQ ;
- `/suivi` → bouton flottant « Discuter ».

Reste à surveiller : envoi d'un ticket réel depuis le navigateur (l'accusé part
par e-mail via Resend) et réponse depuis `/admin/support` → « Tickets sans
compte ».

> **Complément 2026-12-08 19 h 25 UTC.** Dernier essai après la fusion :
> `create_deployment` en `production` **et** en preview renvoient encore
> `402 api-deployments-free-per-day`. À noter pour la vérification navigateur :
> le push sur la branche de travail a produit un déploiement **preview** déjà
> `READY` à `ac8369a` (`muana-bitinda-livraison-api-git-arena-e7ea8-fab278-pharma-flow1.vercel.app`,
> `dpl_3iZCgdhJPS4QxPFYpi5fe8u8fkfx`) qui contient bien les routes publiques ;
> en revanche, aucun preview du **site** n'existe pour ce commit (quota).
> L'alias de production `muanabitindalogistique.vercel.app` reste sur
> `f549b7b`.

> **État au 2026-12-08 19 h 20 UTC — fusionné, pas encore déployé.** La PR #79
> est fusionnée dans `main` (`2a9ca23`). Les deux tentatives de déploiement
> (`web` et `api`, cible `production`, dépôt `main`) sont refusées par Vercel :
> `402 api-deployments-free-per-day`. Le quota se réinitialise 24 h après le
> premier déploiement de la journée (≈ 2026-12-09 19 h UTC). Aucun contournement
> n'existe depuis l'API ; il suffira alors de déployer `main` sur les deux
> projets, l'API **avant** le site.

> **Ajout du 2026-12-08 (soir) — à déployer ensemble.** La page `/login`
> devient l'entrée **client** (connexion, création de compte, aide immédiate) et
> l'assistant public + les tickets **sans compte** sont livrés côté API et site.
> Le site et l'API doivent repartir ensemble : les écrans `/login`, `/aide` et
> `/admin/support` appellent `POST /api/public/support/*`, absent de l'API
> actuellement en production. Tant que l'API n'est pas redéployée, ces appels
> répondent 404 et l'assistant affiche son message de repli (le ticket reste
> proposé, mais échoue à l'envoi).

## Ce qui est en ligne

Le site (`muana-bitinda-livraison-web`, alias **`muanabitindalogistique.vercel.app`**)
sert `main` au commit `f549b7b` (PR #74 et #75 fusionnées).

| Projet | Rôle | Déploiement | État |
| --- | --- | --- | --- |
| `muana-bitinda-livraison-web` | Site Next.js + alias public | `dpl_9gKJCG3XFLfzuuDkB9J5PoMYm4YH` | READY, promu en production |
| `muana-bitinda-livraison-api` | API appelée par le site | *non redéployé* | **bloqué — quota Vercel** |
| `muana_bitinda_logistique` | API de test | *inchangé* | — |

Contenu mis en ligne côté site :

- **compte client** : pays obligatoire à l'inscription (sélecteur + préfixe
  téléphonique), profil modifiable de la même façon ;
- **espace client** : en-tête avec indicateurs réels, fiche colis, support et
  réclamations, assistant ;
- **administration** : file de support (`/admin/support`), messagerie interne
  (`/admin/messages`) avec pastille de non-lus, gestion d'une agence
  (renommer, fermer, rouvrir) et d'un membre (identité, suspension,
  réactivation, retrait).

## Ce qui a bloqué

**Quota de déploiements Vercel Hobby (100 par jour).** Le site a été déployé,
puis l'API a été refusée :

```
402 Payment Required — api-deployments-free-per-day
Resource is limited - try again in 24 hours (more than 100, code: "api-deployments-free-per-day")
```

Un redéploiement d'un build existant (`deployment_id`) est refusé de la même
façon : la limite porte sur l'appel, pas sur la source. Aucun contournement
honnête n'existe depuis l'API.

### Conséquence exacte

L'API en production date du commit `024e57d` (PR #69) et **ne connaît pas encore** :

- `POST/GET /api/client/support/*` (support, réclamation, assistant) ;
- `GET/POST /api/client/shipments` enrichi côté compte (utilisé par la fiche colis) ;
- `GET/POST /api/team/messages/*` (messagerie interne).

Les écrans correspondants s'affichent, mais les appels répondent **404/401**
tant que l'API n'est pas redéployée. Le reste du site (vitrine, devis, suivi
public, inscription, connexion) fonctionne : ces routes existaient déjà.

## À faire dès que le quota se réinitialise (24 h)

1. Déployer `muana-bitinda-livraison-api` depuis `main` (commit `f549b7b`) ;
2. Vérifier `GET /api/health`, puis `GET /api/team/messages/threads`
   (401 sans jeton = route montée), puis ouvrir `/admin/messages` connecté ;
3. Créer un fil de support depuis `/compte/espace/support` et le retrouver dans
   `/admin/support`.

## Vérifications faites avant la mise en ligne

- `tsc` API et web : 0 erreur ; `npm run build` (API) et `next build` : OK ;
- tests : **202/202** unitaires, **120/120** e2e ;
- site de production : page d'accueil, `/compte` (sélecteur de pays présent),
  redirection propre de `/compte/espace/support` vers `/compte?next=…` sans
  session.

## Rappel : déploiements automatiques désactivés

Les deux projets ont `git.createDeployments = disabled` : un merge sur `main`
ne déploie rien. Chaque mise en production est un appel explicite
(`POST /v13/deployments` via le connecteur Vercel ou `vercel --prod`).

## Mise à jour : en-tête et disposition de l'accueil (PR #77)

Mergée dans `main` (`cc84474`), **non encore en ligne** : l'appel
`POST /v13/deployments` pour le projet web a de nouveau été refusé avec
`402 api-deployments-free-per-day` (quota Hobby de 100 déploiements / 24 h,
déjà consommé par les mises en production précédentes). Le connecteur
interdit de répéter l'appel à l'identique : il faut attendre la
réinitialisation du quota, puis créer un déploiement de production sur `main`.

Contenu de la PR, une fois déployée :

- en-tête sur une seule ligne à tous les paliers (4 entrées de 1024 à
  1279 px, 7 au-delà, menu déroulant en dessous de 1024 px) ;
- numéro complet sur une ligne, plus aucun débordement ni coupure ;
- héros rééquilibré (titre sur deux lignes pleines, panneau de suivi
  compact, formulaire en colonne) ;
- correction de deux textes invisibles (numéro de suivi dans le héros et
  nom du pays dans les cartes destinations, tous deux blancs sur blanc) ;
- en-tête et pied de page ajoutés aux pages Aide, Conditions et
  Confidentialité, qui n'en avaient aucun.

Rappel de l'état : l'**api** de production reste aussi bloquée par le même
quota (voir plus haut) — les deux déploiements doivent être faits ensemble.
