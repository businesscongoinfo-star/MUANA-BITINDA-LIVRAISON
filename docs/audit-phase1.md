# Audit phase 1 — NATAPHIL GLOBAL LOGISTICS

> Réalisé sur `main` = `0384e5d` (tag de restauration : **`audit-phase1`**).
> Objectif : savoir exactement ce qui existe avant de transformer le site en
> plateforme logistique internationale, et ne rien casser.

## 1. Ce qui est en place aujourd'hui

| Couche | Technologie réelle (vérifiée dans le code) |
| --- | --- |
| Monorepo | `apps/api`, `apps/web`, `packages/shared` (npm, pas de workspace racine) |
| Front | Next.js 16.5 (App Router, `instant`/PPR), React 19, Tailwind 4 |
| API | NestJS 12 (ESM), `class-validator`, `vitest` (19 fichiers de test) |
| Base | **Cloud Firestore** via `firebase-admin` (SDK Admin, seul écrivain) |
| Auth | Firebase Authentication (email/mot de passe) + cookie `mb_session` |
| Fichiers | **Aucun stockage** (pas de Firebase Storage, pas d'upload) |
| E-mail | Resend/Nodemailer (`mailer.service.ts`, 566 lignes) ; SMS : adaptateur désactivé |
| Déploiement | Vercel Production (2 projets : `…-web`, `…-api`), Firestore initialisé |
| Volume | ~13 550 lignes web, ~10 400 lignes API, 23 pages |

### Volumétrie des données Firestore

| Collection | Contenu | Tenue |
| --- | --- | --- |
| `agencies` | code, nom, **pays**, ville, adresse, téléphone, `isActive` | ✅ |
| `users` | fiche équipe : email, nom, rôle, agence, pays, permissions, uid Firebase | ✅ |
| `customers` | expéditeurs/destinataires : nom, téléphone, ville, type | ✅ |
| `shipments` | colis : partie prenante, agences, pays/villes, poids/dimensions, prix, devise, paiement, **journal `events`** | ✅ |
| `tracking_counters` | compteurs annuels `MB-AAAA-NNNNNN` (transactionnels) | ✅ |
| `notifications` | journal des envois (canal, destinataire, résultat) | ✅ |
| `audit` | historique des corrections sensibles | ✅ |
| `meta` | `site` (coordonnées), `seed` (marqueur) | ✅ |

## 2. Fonctionnalités réellement opérationnelles (testées)

- **Suivi public** : `/suivi?numero=…` (aucune donnée privée d'autrui exposée).
- **Espace client léger** : `/client?tel=…` retrouve les colis par téléphone,
  reçu imprimable et PDF (`/api/public/receipt/:id/pdf?phone=…`).
- **Espace admin** : tableau de bord (4 angles : admin/responsable/agent/livreur),
  expéditions (liste, création, fiche, changement de statut, affectation livreur),
  clients, équipe (+ permissions et mots de passe initials), agences (avec pays
  et responsable depuis PR #56), réglages du site, historique, newsletter.
- **Notifications** : e-mail de statut + PDF de reçu ; SMS prêt mais désactivé.
- **Cloisonnement** : `scopeShipments` (ADMIN tout, MANAGER pays *ou* son agence,
  AGENT son agence, COURIER ses colis) + `AccessGate`/`AdminNav` côté UI.
- **Sécurité** : jetons vérifiés côté API, règles Firestore fermées, mots de
  passe jamais stockés (Firebase Auth), audit des modifications.
- **PWA partielle** : `manifest.ts` + icônes → installation possible ; **pas de
  service worker** (donc pas de hors-ligne).

## 3. Écarts avec le cahier des charges (ce qui manque)

| # | Module demandé | État réel | Écart |
| --- | --- | --- | --- |
| 3 | Multi-pays / entreprises / bureaux | 1 niveau : `agencies` avec `country` | pas d'`organization`, pas de types (bureau, entrepôt, hub), pas de villes/zones |
| 4 | 19 rôles | 4 rôles (ADMIN, MANAGER, AGENT, COURIER) + 6 permissions | 15 rôles absents ; profils (ville, fonction, identifiant pro, historique de connexion) partiels |
| 5 | Dashboard Super Admin | dashboard agence + `stats` global | pas de filtres (pays/ville/agence/date/type/personne), pas de graphiques, pas de finances |
| 6 | Livraison moto | colis génériques, affectation manuelle | pas de commande dédiée, ni zones, ni attribution auto, ni interface livreur (missions, preuve photo, signature, GPS) |
| 7 | Import/export international | `shipments` (1 colis = 1 dossier) | pas de dossier d'expédition multi-colis, fournisseur, frais ventilés, statuts douaniers, documents |
| 8 | Conteneurs & groupage | rien | tout le module |
| 9 | Entrepôts & stockage | rien | tout le module (emplacements, mouvements, inventaire, QR) |
| 10 | Espace client | recherche par téléphone, pas de compte | pas de compte, de demandes, de factures, de messagerie, de pièces jointes |
| 11 | Espace partenaire / e-commerçant | rien (type `COMPANY` sur le client) | tout le module |
| 12 | Finances & comptabilité | prix + statut de paiement par colis | pas de factures, d'encaissements, de dépenses, de taux de change, de soldes |
| 13 | Tarification automatique | prix saisi à la main | pas de grille, pas de calcul |
| 14 | Documents | reçu (HTML + PDF) | pas de facture, bordereau, étiquette, fiche conteneur, devis |
| 15 | RH / équipes | fiche utilisateur + agence | pas d'horaires, présences, congés, performance |
| 16 | Messagerie | notifications e-mail/SMS sortantes | pas de messagerie interne, pas de WhatsApp |
| 17 | Tickets / incidents | rien | tout le module |
| 18 | Suivi public | ✅ opérationnel | RAS |
| 19 | Dashboards par profil | 4 angles sur un écran | pas d'interfaces dédiées (financier, entrepôt, partenaire, client) |
| 21 | PWA | manifest seul | service worker, hors-ligne, push |
| 23 | Automatisation / IA | rien | rien |

## 4. Risques identifiés (à traiter avant d'ouvrir grand)

1. **Espace client = numéro de téléphone seul.** `GET /api/public/client?phone=`
   renvoie les colis pour un numéro connu : un numéro deviné (9 chiffres, très
   devinables au Congo) donne accès aux noms, villes et statuts. C'est le point
   le plus faible aujourd'hui. À remplacer par de vrais comptes (OTP) — prévu
   phase 2.
2. **Pas de limitation de débit** sur les routes publiques (`/public/*`,
   `/auth/*`) → énumération de numéros et bourrage de mots de passe possibles.
3. **`settings.manage` existe dans l'API mais pas dans `packages/shared`** : le
   garde d'administration des réglages est effectif, mais l'écran web ne propose
   pas la permission (incohérence à corriger).
4. **Pas de stockage de fichiers** : photos de preuve, pièces jointes et
   documents (module 14) n'ont nulle part où aller aujourd'hui.
5. **Tout est en lecture « collection entière puis filtre en mémoire »**
   (`readAll`). Correct jusqu'à quelques milliers de documents, inadapté au-delà
   (colis, messages, journaux). À indexer/requêter avant la montée en charge.
6. **Données de démonstration en production** (agences BZV/PNR/BC001, expéditions
   MB-2026-000003, téléphones `+242 06 000 00 01/02`) : à remplacer par les
   vraies données avant communication publique.

## 5. Décision d'architecture (et pourquoi)

Le cahier des charges propose Supabase (PostgreSQL, RLS). **Je ne migre pas
maintenant** : la base est en Firestore, branchée, déployée, avec des données
réelles, des transactions de numérotation et 19 fichiers de test qui verrouillent
le comportement. Une bascule Postgres/Supabase simultanée à l'ajout de 15 modules
serait le meilleur moyen de tout casser — exactement ce que la consigne interdit.

Stratégie retenue (compatible avec la consigne « préserver ce qui fonctionne ») :

- **Rester sur Firestore** comme source de vérité, avec une discipline
  multi-tenant explicite : chaque document métier porte `country`, `agencyId`
  et, pour les nouveaux modules, `organizationId`. Les règles Firestore restent
  fermées (l'API est le seul écrivain) et **toute autorisation est vérifiée côté
  API**, jamais seulement dans l'interface.
- **Ajouter les modules un par un**, chacun avec son DTO validé, son garde de
  permission, ses tests (unitaires + parcours HTTP par rôle) et son écran.
- **Écrire les règles de sécurité et les index** au fur et à mesure
  (`firestore.rules`, `firestore.indexes.json`), pas à la fin.
- La migration éventuelle vers Postgres reste possible plus tard : les services
  sont isolés par module et n'exposent que des DTO, pas des documents Firestore.

## 6. Plan de livraison proposé (par vagues)

| Vague | Contenu | Pourquoi d'abord |
| --- | --- | --- |
| **1 (en cours)** | Socle : modèle d'organisation (pays/bureaux/entrepôts/zones), rôles étendus, permissions fines, cloisonnement par agence, limitation de débit, comptes clients (OTP) | tout le reste en dépend |
| 2 | Demandes clients (livraison, import, conteneur) + dossier d'expédition international multi-colis + documents | cœur de métier |
| 3 | Entrepôts/stock + conteneurs/groupage | volume et traçabilité |
| 4 | Finances (factures, encaissements, dépenses, devises), tarification | argent et devis |
| 5 | Livreur (missions, preuves), tickets/service client, messagerie | terrain |
| 6 | RH, dashboards par profil, graphiques, PWA complète (service worker) | pilotage |

Chaque vague : build + tests + vérification en production, puis rapport de ce qui
est fait, des fichiers touchés et de ce qui reste à configurer (clés, comptes).

## 7. Sauvegarde / point de restauration

- Tag Git **`audit-phase1`** poussé sur `main` (`0384e5d`) : retour arrière en une
  commande (`git checkout audit-phase1`) si une vague tourne mal.
- La base Firestore n'est pas versionnée : les **exports Firestore** (console
  Firebase → Firestore → Importer/Exporter) sont la sauvegarde de référence à
  faire avant chaque vague qui touche aux données existantes.
- Aucune donnée existante n'est supprimée ni renommée par les vagues : les
  nouveaux champs sont **optionnels** et les documents anciens restent lisibles
  (voir `normalizeMember()` dans `users.service.ts`, même principe appliqué
  partout).
