# Maddoxx — qualification du 21 décembre 2026

## Périmètre

PR #299, branche `work/maddoxx-qualification-20261221`. Base vérifiée au début de la mission `d45f706fd62300ed4e1c72cee7b4d64c272b1bec`. Les brouillons #261 et #739 restent ouverts. Le planificateur reste réservé au propriétaire. Aucun changement de collecte d’alliance ou d’accès OAuth.

## Corrections et contrôles

| Observation | Cause et correction | Qualification |
| --- | --- | --- |
| Projection d’amélioration sans actions gratuites | Le score des options et la projection gratuite étaient calculés séparément. Les actions gratuites compatibles sont intégrées une fois à la base du plan. | Fixture Fatalis et tests du moteur |
| Dépense disproportionnée | Les points supplémentaires au-delà de la cible étaient plafonnés pour la comparaison. Les paliers effectivement atteints sont maintenant comparés, puis les coûts et le modèle stratégique existant. Les alternatives privilégient des catégories différentes. | Tests des paliers, des coûts et des stratégies |
| Justification stratégique peu lisible | Affichage du mode et de la fraîcheur lorsqu’ils sont établis, avec les coûts et les incertitudes. Le modèle et ses coefficients restent inchangés. | Tests stratégiques et parcours navigateur |
| Prérequis masqués par le compteur | Les caractéristiques et le compteur partageaient une présentation d’état. Les faits du roster sont calculés séparément et affichés même lorsque le compteur est inconnu. Un compteur saturé conserve son état terminé. | Tests de prérequis, de zéro et d’inconnu |
| Coût d’équipement et composants | Les pièces des étapes intermédiaires sont calculées depuis les recettes vérifiées. Les emplacements connus sont déduits une fois. Le stock de pièces et de composants intermédiaires vérifiés peut remplacer la recette aplatie. Les stocks sont partagés dans le plan. | Tests de plusieurs paliers, recettes, cycles et stock partagé |
| Noms des ressources | Les références communes fournissent les noms et illustrations disponibles. Les noyaux de pouvoir sont désignés explicitement. Les identifications absentes restent à vérifier. | Parcours navigateur et tests des références |
| Retour aux événements | L’onglet principal revient à la liste et restaure sa position. Le bouton secondaire a été supprimé. | Chromium et WebKit |
| Ignorer et réintégrer | L’état local est conservé par compte. Une fiche ignorée peut être consultée et réintégrée. La planification est réservée aux événements réintégrés. | Parcours navigateur |
| Boutons, score et progression | Trois boutons de largeur et hauteur égales, libellés sur une ligne, unités insécables et barres épaissies. | Mesures mobiles à 320, 360, 390 et 430 pixels |
| Gestion de compte | Retrait des liens de pied de page de Maddoxx. Les routes de gestion et de révocation restent présentes. | Parcours navigateur et tests d’accès |
| Messages transitoires de roster | La présentation traitait certains états en cours comme des indisponibilités. L’état de chargement est affiché pendant la récupération, puis la date réelle du roster. Les erreurs persistantes restent signalées. | Tests de récupération et parcours navigateur |

## Référence de calcul

Fixture anonymisée du Décret de Fatalis. Score 1 077 500, projection gratuite 1 086 500, déficit 13 500, soit 675 noyaux à 20 points. Une amélioration à 75 000 points donne 1 161 500 avec les actions gratuites. Les paliers sont déterminés à partir des seuils du jeu.

## Mesures mobiles

Les parcours ont été exécutés sur des données de test représentatives. À 390 × 844, la fiche Fatalis passe de 803 à 760 pixels de contenu et Briseur de volontés d’environ 550 à 507 pixels sous Chromium. Les captures avant/après sont produites par le test navigateur avec `PLANNER_BASELINE_ROOT` pour la référence antérieure. Les résultats détaillés sont dans les artefacts du workflow navigateur.

## Limites

Les tests navigateur utilisent des réponses simulées. Les emplacements individuels ne sont exploités que si le roster les fournit dans un format vérifié. Les coûts incomplets et stocks inconnus restent conditionnels. La validation physique sur le compte du joueur et la confirmation de l’état réel des stocks restent nécessaires. Le code original archivé n’a pas pu être matérialisé localement, la réservation d’un répertoire de travail ayant échoué. L’analyse a utilisé le code intégré et ses tests existants.
