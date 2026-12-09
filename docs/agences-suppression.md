# Agences — supprimer une agence sans effacer l'historique

Statut : livré (branche `arena/e7ea82b9-muana-bitinda-livraison`).

## La règle

Avant : une agence qui avait traité **un seul colis** ne pouvait pas être
supprimée. L'API répondait `409` et proposait de la fermer. Résultat concret :
une agence créée par erreur au nom mal orthographié restait dans le réseau pour
toujours.

Maintenant, « Supprimer » aboutit **toujours**, et rien ne devient anonyme.
Trois choses se produisent, dans cet ordre :

1. **Le nom est gravé sur les colis.** Chaque colis qui citait l'agence reçoit
   `originAgencyName` / `destinationAgencyName` (= le nom du bureau, sinon la
   ville). Le suivi public, le reçu et la liste des expéditions continuent
   d'afficher « Agence de Goma » alors que la fiche n'existe plus.
2. **Les références par identifiant sont nettoyées.** Les membres rattachés
   perdent leur affectation (pas leur compte), les zones perdent leur agence,
   et les colis ne gardent plus `officeIds` / `itinerary` pointant vers une
   fiche morte.
3. **La suppression est tracée** dans la collection `audit` : code, nom, ville,
   pays, nombre de colis concernés, auteur et rôle. Sur une agence effacée,
   c'est la seule chose qui reste à consulter.

## Conséquence pour l'écran

La carte de l'agence disparaît avec sa fiche : un message de confirmation
affiché **dans** la carte serait invisible. L'action redirige donc vers
`/admin/agencies?supprimee=<nom>`, qui affiche une bannière en haut de la liste,
avec un lien vers l'historique.

La suppression reste distincte de la fermeture :

| Geste | Fiche | Colis passés | Responsable | Réversible |
| --- | --- | --- | --- | --- |
| **Fermer** | reste, marquée « Fermée » | inchangés | conservé | oui (rouvrir) |
| **Supprimer** | effacée | gardent le nom gravé | détaché | non |

## Défauts corrigés au passage

- **Formulaire de création bloqué** : le bloc « Responsable » était marqué
  obligatoire (`required`), alors que l'API accepte une agence sans responsable
  et que l'écran sait déjà l'afficher. Un dépôt ne pouvait donc pas ouvrir avant
  la nomination de son responsable. Les champs sont désormais facultatifs et
  l'intitulé le dit.
- **Débordement mobile de l'espace d'administration** (~1800 px sur *toutes*
  les pages `/admin`) : la rangée d'onglets mobile, volontairement large pour
  défiler, imposait sa largeur à la colonne entière. Un `min-w-0` sur le
  conteneur ramène le débordement à 0 de 320 à 1440 px.
- **Historique** : la bannière « mode démonstration » affirmait que rien n'était
  conservé alors que les entrées s'affichent ; le libellé dit maintenant que
  les entrées sont réelles mais volatiles. Le nom de l'auteur, absent, est
  renseigné.
- **Prévisualisation** : `allowedDevOrigins` autorise `127.0.0.1` et `*.e2b.app`
  (hôtes de prévisualisation) à charger les ressources de `next dev` ; sans
  cela l'hydratation était bloquée et les boutons paraissaient inertes.

## Vérifications

- `apps/api` : `tsc` propre, **211 tests** unitaires et **148 tests e2e** verts.
- Test de non-régression `test/removal-is-real.e2e-spec.ts` : suppression d'une
  agence citée par un colis → `204`, fiche absente de la liste **et** de la
  base, `originAgencyName = "Agence de Goma"`, suivi public nommé, trace
  présente avec son auteur.
- Navigateur (mode démo) : création sans responsable, suppression d'une agence
  à 5 colis, bannière de confirmation, 5 expéditions toujours listées intactes,
  suivi public nommé, trace visible dans `/admin/history`, 0 débordement à
  320/375/390/414/768/1280 px, aucune erreur JS.
