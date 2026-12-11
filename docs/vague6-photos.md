# Photos de colis — sélection depuis l'appareil ou la galerie

> Remplace le champ « Photo du colis (URL) » : on ne colle plus un lien, on
> choisit une photo. Deux boutons, comme sur une application de messagerie :
> **Prendre une photo** ouvre l'appareil photo du téléphone, **Choisir dans la
> galerie** ouvre les fichiers. Un aperçu s'affiche, puis l'envoi se fait tout
> seul vers le serveur.

## Ce qui a changé, écran par écran

| Écran | Avant | Maintenant |
| --- | --- | --- |
| Nouveau colis (`/admin/shipments/new`) | champ texte `https://…` | bouton caméra + bouton galerie, aperçu |
| Fiche colis (`/admin/shipments/[id]`) | URL saisie à la main | photo affichée dans la fiche, cliquable |
| Réception (`/admin/incoming`) | champ texte `Photo (URL)` | bouton caméra + galerie |
| Incident (`/admin/incidents`) | champ texte `https://…` | bouton caméra + galerie |

## Comment la photo est traitée

1. **Choix du fichier.** Le navigateur propose l'appareil photo
   (`capture="environment"`) ou la galerie. Formats acceptés : JPEG, PNG, WEBP,
   HEIC (photos d'iPhone). Limite **6 Mo** ; au-delà, le message le dit avant
   l'envoi.
2. **Envoi immédiat** vers `POST /api/files/photo` (multipart), avec la session
   de l'utilisateur. Le fichier part dès qu'il est choisi, l'aperçu s'affiche
   sans attendre.
3. **Vérification serveur.** Le serveur regarde les **octets** du fichier
   (magic bytes), pas son extension ni le type annoncé : un exécutable renommé
   `photo.jpg` est refusé en 400. Le nom d'objet est fabriqué par le serveur
   (`dossier/identifiant/horodatage-aléa.extension`), jamais repris du client.
4. **Stockage.** Supabase Storage (bucket `photos`) **et** Firebase Storage.
   Firebase est essayé d'abord ; comme le projet n'a **aucun bucket**
   (`GET /api/status` → `storage.bucketExists: false`), l'API bascule
   automatiquement sur Supabase, dont l'envoi passe par la clé de service
   (jamais exposée au navigateur) et renvoie une URL publique stable. Si les
   deux échouent, le message nomme la cause. Côté Firebase, le bucket est
   cherché dans cet ordre :
   `FIREBASE_STORAGE_BUCKET`, puis `<projet>.firebasestorage.app`, puis
   `<projet>.appspot.com` (ancienne convention) — le premier qui existe est
   utilisé, aucune variable supplémentaire n'est donc nécessaire. L'API renvoie une URL
   jeton de téléchargement propre à l'objet : l'URL reste valable tant que
   la photo existe (une URL signée expirerait et laisserait des dossiers avec
   des images cassées).
5. **Enregistrement.** L'URL est placée dans le champ caché `photoUrl` du
   formulaire ; elle est donc enregistrée en base en même temps que le reste
   (colis, incident, réception). Aucun lien n'est saisi à la main.

## Droits

- Envoi : session Firebase valide **et** permission `shipments.status`
  (`ManagerGuard`) — le guichet, l'agent de réception et l'encadrement.
- Les clients du portail n'écrivent pas dans le bucket ; les règles
  (`storage.rules`) n'autorisent aucune écriture directe depuis le navigateur.
- Lecture : URL de téléchargement à jeton (non devinable, révocable en
  régénérant le jeton côté Firebase) ou membre authentifié. `storage.rules` à
  déployer avec `firebase deploy --only storage`.

## Déploiement / réglages

Variables d'environnement de l'API (Vercel → projet `muana_bitinda_logistique`) :

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` (ou les trois `FIREBASE_*`) | compte de service, déjà utilisé pour Firestore | oui |
| `FIREBASE_STORAGE_BUCKET` | nom du bucket si ce n'est pas le bucket par défaut | non |

Sans ces réglages, `POST /api/files/photo` répond **503** avec un message
explicite (« Stockage des photos non configuré ») : aucune photo n'est
enregistrée et l'écran ne prétend pas que c'est fait. `POST /api/files/status`
permet de vérifier l'état depuis le terrain.

## Tests

```bash
cd apps/api
npx vitest run src/files/files.spec.ts          # 5 tests : détection par octets
npx vitest run --config ./vitest.config.e2e.ts test/files.e2e-spec.ts   # 6 tests
```

Ce que couvrent les tests e2e :

- l'état du stockage est annoncé sans jamais renvoyer de secret ;
- un script renommé `photo.jpg` est refusé (400) ;
- un dossier inconnu, un `entityId` traversant (`../../etc/passwd`) ou l'absence
  de fichier sont refusés (400) ;
- un jeton invalide est refusé (401), un agent sans permission n'obtient jamais
  201 ;
- avec le stockage branché, l'URL à jeton, la taille et le chemin sont renvoyés ;
  sans stockage, la réponse est 503 et non un faux succès.

Le stockage Firebase réel n'est pas joignable depuis la machine de test : le
téléversement effectif se vérifie en production, avec une photo prise depuis un
téléphone (procédure ci-dessous).

## Vérification en production (à faire une fois)

1. Ouvrir `https://muana-bitinda-livraison-web.vercel.app/admin/shipments/new` sur
   un téléphone, se connecter.
2. Appuyer sur **Prendre une photo**, photographier un colis, valider.
3. L'aperçu doit apparaître en moins de quelques secondes.
4. Enregistrer le colis, puis ouvrir sa fiche : la photo doit s'afficher.
5. Si l'envoi échoue avec « Aucun bucket Firebase Storage n'existe pour ce
   projet », ouvrir la console Firebase → **Build → Storage → Commencer**
   (création du bucket par défaut), puis réessayer. Si l'envoi dit « Stockage
   des photos non configuré », c'est le compte de service
   (`FIREBASE_SERVICE_ACCOUNT` / les trois `FIREBASE_*`) qui manque sur Vercel.

## Vérification rapide en ligne

`/apercu-photo` : mêmes deux boutons que le formulaire d'expédition, envoi réel
vers `POST /api/uploads/photo` (Supabase Storage). La vignette et l'URL
affichées prouvent que le fichier est bien arrivé ; aucune expédition n'est
créée par cet écran.
