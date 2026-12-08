# Rapport d'audit — NATAPHIL GLOBAL LOGISTICS

> Établi le 5 décembre 2026, sur la branche `arena/e7ea82b9-muana-bitinda-livraison`
> (base `main` = `f0129af`, vague 4 livrée en production).
>
> **Méthode** : lecture du code réel (API, web, paquets partagés), exécution des
> suites de tests, builds de production, et comparaison point par point avec le
> cahier des charges en 33 chapitres. Aucune affirmation ci-dessous n'est
> déduite d'un nom de fichier : chaque « fait » a été vérifié dans le code.

---

## 1. Sauvegarde et état de départ

| Élément | État |
| --- | --- |
| Dépôt | `businesscongoinfo-star/MUANA-BITINDA-LIVRAISON` |
| Branche de travail | `arena/e7ea82b9-muana-bitinda-livraison` |
| Base | `main` = `f0129af` (vague 4 : inter-bureaux, déployée) |
| Sauvegarde | historique Git complet conservé, aucun `force-push`, aucune réécriture ; chaque vague est un commit isolé + PR |
| Migrations destructives | **aucune** : tous les ajouts sont additifs (champs optionnels, collections nouvelles) |

Retour arrière : chaque vague est un commit unique poussé sur une PR. Revenir en
arrière = `git revert <sha>` puis redéploiement Vercel, sans perte de données
(les champs ajoutés sont optionnels et ignorés par l'ancienne version).

---

## 2. Stack réellement en place

| Couche | Technologie constatée |
| --- | --- |
| API | NestJS 11, TypeScript strict, Vitest (unitaires + e2e), déployée en fonction serverless (`api/index.js`, `serverless.ts`) |
| Base | **Firestore** (Firebase Admin), `createObserveModule` pour l'observabilité |
| Auth | Firebase Auth (ID token) + membre applicatif (rôle, pays, agence, permissions), gardes Nest |
| Web | Next.js 15 (App Router), React 19, Tailwind, rendu serveur + composants clients |
| Partage | `packages/shared` : rôles, permissions, libellés, pays, devises |
| Notifications | File (`notifications/queue`) e-mail (Resend/SMTP) et SMS (Twilio), + **WhatsApp** (vague 5) |
| Tests | 168 unitaires, 76 e2e (4 fichiers), builds `nest build` et `next build` verts |

Le socle est sain et adapté : architecture modulaire par domaine, permissions
vérifiées côté serveur, tests d'intégration avec faux Firestore, reçus PDF.
**Il n'y a aucune raison de changer de framework ni de base.**

---

## 3. Ce qui existe et fonctionne (à préserver)

### 3.1 Socle

- **19 rôles** métier (`packages/shared/src/roles.ts`), dont les 20 du cahier
  des charges ; permissions effectives = rôle + permissions ponctuelles ;
  gardes serveur (`ManagerGuard`, `FirebaseAuthGuard`, `ClientAuthGuard`).
- **Périmètre par agence et par pays** appliqué côté service
  (`assertShipmentInScope`, `scopeShipments`, `agencyScope`) : un agent de
  Pointe-Noire ne lit pas les dossiers de Kinshasa.
- **Journal d'audit** (`audit`), historique des connexions, désactivation de
  comptes, réinitialisation de mot de passe.

### 3.2 Organisation internationale

- Agences (pays, ville, adresse, téléphone), réseau, itinéraires multi-étapes
  (`computeOfficeIds`, `itinerary`), entreprises clientes (`client-accounts`).
- **Transmission inter-bureaux** (vague 4) : arriver au bureau B crée une
  expédition entrante, une notification interne, un fil de messages — sans
  dupliquer le dossier. Le départ et la **réception physique** sont deux gestes
  distincts, comme exigé au chapitre 8.

### 3.3 Opérations

- Colis : création, édition, statuts avec transitions contrôlées, événements
  horodatés, QR et code-barres sur l'étiquette, numéro de suivi unique.
- Livraisons locales : module `delivery-requests`, affectation de livreur,
  interface livreur (missions, statuts, preuve de livraison).
- Conteneurs et groupage : `GET|POST /containers`, rattachement de colis,
  manifeste, statut par conteneur.
- Incidents, messages internes de bureau, tableau de bord par office.

### 3.4 Client et diffusion

- Espace client (`/compte/espace`, `/client`) : colis, demandes, reçus.
- Suivi public par numéro (`/suivi`) sans exposer les coordonnées complètes
  (téléphone tronqué aux 4 derniers chiffres).
- Documents : reçu PDF, envoi par e-mail, impression.
- Notifications : e-mail + SMS + **WhatsApp** (v5), file avec tentatives,
  anti-doublon, statuts de distribution réels.

---

## 4. Écarts avec le cahier des charges — et leur statut

Légende : **✅ fait**, **🟡 partiel**, **⛔ absent**.

| Chap. | Exigence | État | Réalité vérifiée |
| --- | --- | --- | --- |
| 1-2 | Audit, sauvegarde, non-régression | ✅ | ce document + historique Git + suites vertes |
| 3 | Multi-pays, multi-agences, multi-entreprises | 🟡 | agences/pays/entreprises ✅ ; **une seule organisation** (pas de table `organizations` pour revendre la plateforme) |
| 4 | 20 rôles, permissions, accès serveur | ✅ | 19 rôles + SUPER_ADMIN, gardes serveur |
| 5 | Tableau de bord Super Admin consolidé | 🟡 | stats globales + par agence ; filtres période/graphiques partiels, **pas de marges ni dépenses** |
| 6 | Livraison locale moto complète | 🟡 | commandes, affectation, statuts, preuve ✅ ; **attribution automatique** (zone/charge/GPS) ⛔ ; suivi GPS temps réel ⛔ |
| 7 | Dossiers import-export complets | 🟡 | la plupart des champs ✅ ; frais douane/manutention détaillés et solde par dossier partiels |
| 8 | Transmission automatique entre bureaux | ✅ | vague 4, testée (départ ≠ réception) |
| 9 | Conteneurs et groupage | 🟡 | conteneur, rattachement, manifeste ✅ ; **répartition des frais configurable** ⛔ |
| 10 | Entrepôts et stocks | ⛔ | emplacement/rayonnage/inventaire/alerte stockage : **module dédié à créer** |
| 11 | QR / code-barres / scan caméra | 🟡 | QR et code-barres sur étiquette PDF ✅ ; **scan par caméra** (tablette) ⛔ |
| 12 | Espace client | 🟡 | suivi, demandes, reçus, profil ✅ ; facturation/paiement en ligne et messagerie ⛔ |
| 13 | Espace entreprise / partenaire | 🟡 | comptes entreprise, demandes, factures ✅ ; **API partenaire et commissions** ⛔ |
| 14 | Moteur de devis et tarification | 🟡 | calcul d'estimation public ✅ ; **grille tarifaire administrable** (pays/zone/poids/client) ⛔ |
| 15 | Planning des départs | ⛔ | **à créer** (calendrier, capacité, dates limites) |
| 16 | Finances, dépenses, rentabilité, Mobile Money | 🟡 | montants, devises, paiements saisis, reçus ✅ ; **dépenses, marges, rapprochement Mobile Money** ⛔ |
| 17 | Documents automatiques | 🟡 | reçus, factures, étiquettes ✅ ; bordereaux, bons de sortie, contrats, relevés ⛔ |
| 18 | Notifications multicanal (WhatsApp/SMS/e-mail) | ✅ | **vague 5 livrée** : 22 événements, manuel + auto, webhooks, anti-doublon |
| 19 | Tickets et assurance | 🟡 | incidents ✅ (catégorie, priorité, statut) ; **assurance/indemnisation** ⛔ |
| 20 | Application livreur | 🟡 | interface web responsive (missions, statuts, preuve) ✅ ; **PWA installable + GPS** ⛔ |
| 21 | RH : présences, congés, commissions | ⛔ | équipe et rôles ✅ ; **module RH à créer** |
| 22 | Carte mondiale des opérations | ⛔ | aucune carte ; jamais de position inventée (règle tenue) |
| 23 | API e-commerce (Shopify, WooCommerce) | ⛔ | **clés API par entreprise, quotas, journaux à créer** |
| 24 | Assistant IA | ⛔ | **à créer** (lecture seule + confirmation pour toute action) |
| 25 | Multilingue, multidevises, fuseaux | 🟡 | devises ✅ (XAF/XOF distincts), dates localisées ✅ ; **i18n fr/en/ar/tr/zh** ⛔ |
| 26 | Design et identité | ✅ | vert/doré/blanc, responsive, menu latéral, composants cohérents |
| 27 | PWA installable, hors-ligne | ⛔ | manifeste présent ; **service worker, cache, push** à créer |
| 28 | Sécurité, multi-tenant, RLS | 🟡 | validation serveur, gardes, secrets hors navigateur ✅ ; **isolation au niveau stockage (règles Firestore/RLS) non posée** |
| 29 | Automatisation fiable (files, reprises) | 🟡 | files e-mail/SMS/WhatsApp + cron ✅ ; alertes retard/stockage ⛔ |
| 30 | Tests obligatoires | 🟡 | auth, permissions, colis, inter-bureaux, notifications ✅ ; paiements de test, PWA, documents ⛔ |
| 31 | Travail par phases | ✅ | vagues 1→5 livrées, chacune testée avant fusion |
| 32 | Trois divisions | 🟡 | Delivery et International Logistics largement couvertes ; **Business Services (sourcing, fournisseurs)** ⛔ |

### Synthèse

- **Solide aujourd'hui** : authentification et permissions, réseau d'agences,
  colis et suivi, transmission inter-bureaux, conteneurs, notifications
  tricanal, documents de base, tests et builds.
- **Manquant pour une exploitation commerciale complète** : stocks d'entrepôt,
  finances/rentabilité, planning des départs, tarification administrable,
  espace partenaire avec API, PWA, carte, RH, assistant IA, i18n.

---

## 5. Risques techniques identifiés

| # | Risque | Gravité | Traitement proposé |
| --- | --- | --- | --- |
| R1 | **Isolation applicative seule** : le cloisonnement des agences est fait dans les services, pas par des règles de stockage. Une requête forgée hors API ne serait pas filtrée. | Élevée | Phase 2 : règles Firestore (ou policies) par agence/pays + tests négatifs |
| R2 | **Fonction serverless** : traitement de file déclenché par cron toutes les 10 min ; une rafale peut dépasser la durée max. | Moyenne | Découper en lots bornés (déjà `limit`), surveiller la durée, file dédiée si volume |
| R3 | **Secrets** : jeton WhatsApp, clés Resend/Twilio, clé de service Firebase. | Élevée | Tous en variables d'environnement (fait), rotation documentée, aucun secret renvoyé par l'API (vérifié par test) |
| R4 | **Numéros de téléphone** : formats locaux hétérogènes (Congo, Chine, Nigeria). | Moyenne | Normalisation E.164 centralisée (faite en v5), à réutiliser pour SMS |
| R5 | **Doublons de dossiers** si un agent recrée un colis déjà transmis. | Moyenne | Clé d'idempotence par colis/événement déjà en place pour les messages ; à étendre à la création (fournisseur + référence) |
| R6 | **Pas de tests de charge** : volume d'agences × colis inconnu au-delà de la démonstration. | Moyenne | Jeu de données de test + mesure des listes paginées |
| R7 | **Webhook public** : seule route non authentifiée par Firebase. | Élevée | Signature HMAC obligatoire (faite), secret absent ⇒ refus en production (fait) |
| R8 | **Accessibilité / responsive** non audités formellement. | Faible | Audit Lighthouse en phase 12 |

---

## 6. Plan d'amélioration proposé

Ordonné par valeur métier et par dépendance technique. Chaque phase reste
**additive**, testée, et livrée sur sa propre PR.

| Phase | Contenu | Pourquoi dans cet ordre |
| --- | --- | --- |
| **1** | Audit + sauvegarde | fait (ce document) |
| **2** | Durcissement de l'isolation (règles de stockage par agence/pays) + tests négatifs | prérequis de toute donnée financière |
| **3** | **Finances** : dépenses, marges, soldes clients, rentabilité par colis/conteneur/agence/période, devises avec taux conservé | débloque le pilotage et la rentabilité (chap. 16) |
| **4** | **Tarification et devis administrables** : grilles par pays/zone/poids/mode, tarifs publics et négociés, devis → réservation | sans grille, le devis reste une estimation non engageante |
| **5** | **Stocks d'entrepôt** : emplacement, entrées/sorties, inventaire, alertes de stockage prolongé, frais | besoin opérationnel immédiat en Chine et au Congo |
| **6** | **Planning des départs** : calendrier maritime/aérien/routier, dates limites, capacité, réservation | relie tarification, conteneurs et clients |
| **7** | **Espace partenaire + API e-commerce** : clés par entreprise, quotas, journaux, webhooks sortants | ouvre le canal e-commerçants (chap. 23) |
| **8** | **PWA** : service worker, cache, installation, mode hors-ligne partiel, base de l'app livreur | rend le terrain utilisable sur téléphone |
| **9** | **Carte des opérations** : agences et itinéraires réels uniquement, aucune position inventée | visibilité réseau |
| **10** | **RH** : présences, congés, commissions, performance par employé/agence | utile quand l'effectif grandit |
| **11** | **Tickets et assurance** : réclamations, justificatifs, décisions, remboursements | qualité de service |
| **12** | **Assistant IA** (lecture seule, permissions respectées, confirmation pour toute action) + **i18n** fr/en/ar/tr/zh | confort et ouverture internationale |
| **13** | **Tests de charge, audit sécurité, accessibilité**, documentation d'exploitation | avant montée à 100 agences |

### Règles tenues à chaque phase

1. Aucune fonctionnalité existante supprimée ni renommée sans migration.
2. Champs ajoutés **optionnels** ; les anciennes versions continuent de lire.
3. Chaque phase : tests unitaires + e2e, `tsc`, `nest build`, `next build` verts
   avant ouverture de la PR.
4. Aucune intégration externe simulée présentée comme réelle : sans
   identifiants, la fonction est **désactivée** et le dit.
5. Aucun bouton sans effet, aucun formulaire qui n'enregistre rien.

---

## 7. Décision demandée

La prochaine phase recommandée est la **Phase 2 (isolation au niveau stockage)**
suivie immédiatement de la **Phase 3 (finances)** : ce sont les deux manques qui
empêchent aujourd'hui une exploitation commerciale sereine.

Le reste du plan peut être réordonné selon l'urgence commerciale (par exemple
stocks d'entrepôt avant finances si la Chine est le goulot d'étranglement).
