# Maddoxx — vague 2.7 — 22 décembre 2026

## État et périmètre

Référence main avant intervention : 61f7c0fbfb1eb4196a88077aae09151ce43dfe4b. Version Cloudflare V400 5e344f1b-1934-4fa6-bd92-237f1efe1eaa, déploiement d18bf02a-1467-4946-9d5a-b81967d32b24 à 100 %. PR #261 et #739 ouvertes en brouillon. Aucune modification du moteur de stratégie, des coûts, de l’authentification ou des interfaces de planification.

## Corrections

1. L’encadré d’analyse utilisait la cible sélectionnée et répétait la projection. Le prochain palier est désormais le premier seuil supérieur au score acquis. Les trois segments sont calculés sur ce seuil et plafonnés à 100 %, tout en conservant la projection numérique intégrale. Une progression inconnue est signalée.
2. « Objectifs nécessitant un investissement » remplace le libellé précédent sans changement de classification.
3. Analyser est un bouton bleu de 44 px dans les deux listes.
4. Le résumé utilisait les groupes mutualisés comme lignes de présentation. Chaque objectif affiche maintenant son portrait, sa progression, ses prérequis, ses actions et ses points. Le conseil de mutualisation reste séparé. Le calcul partagé reste inchangé.
5. Le rappel de showSelected après loadOverview reconstruisait la fiche avec un écran de chargement et un défilement vers le haut. La visibilité et pageshow déclenchent l’actualisation au retour. Aucun écouteur de défilement ou de redimensionnement n’a été trouvé. Les requêtes d’ensemble sont désormais regroupées et la fiche reste visible pendant la récupération. Les éléments inchangés sont mis à jour en place. Une réponse de génération ancienne est écartée. Les erreurs temporaires conservent les données précédentes.
6. La vue Objectifs utilisait les mêmes actions que la fiche et regroupait les détails de prérequis, progression et plafond. Ces informations restent disponibles dans les rubriques de la fiche. Suppression du bouton et de l’onglet. Planifier et Ignorer/Réintégrer restent accessibles.

## Qualification

444/444 tests ciblés sur [GitHub](https://github.com/Keryas777/losp-roster-service/actions/runs/51075361171). Suite générale 1 233/1 238, les cinq échecs de collecte différentielle correspondent à la référence. [Suite générale](https://github.com/Keryas777/losp-roster-service/actions/runs/51075361237). [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/51075361200) réussis aux largeurs 320, 375, 390 et 430 px.

Sur le scénario simulé, chaque navigateur effectue 12 requêtes avant et après correction lors d’un retour au premier plan. La fiche est masquée avant et reste visible après. Le défilement et l’ouverture répétée de menus ne déclenchent aucune requête dans le test. La simulation vérifie 25 000 + 20 000 + 7 500 = 52 500 points gratuits, soit une projection de 1 605 000. Les captures avant/après sont dans les artefacts du workflow mobile.

## Publication

PR [#307](https://github.com/Keryas777/losp-roster-service/pull/307), fusion 55f702c1c64119bdf31fa09a3a5cd64c3ec5fe4f. [Workflow contrôlé](https://github.com/Keryas777/losp-roster-service/actions/runs/51075917111) réussi, depuis le commit fusionné. Version V401 da9b663b-143f-4b70-a267-aa8f295ff1de, déploiement 12145dfe-874e-4b1e-af6f-36370160e504 à 100 %. Quatre ressources statiques modifiées téléversées. 33 bindings et 4 crons. /health répond 200, la route propriétaire redirige sans session et la route publique du planificateur reste à 404. Aucun déploiement manuel.

SHA-256 des fichiers statiques du commit qualifié :

- app.js : 3e791ea1155dbc81188b061d3984d9a98c2053458937a7e1138e05f8925c455b
- index.html : b80aab87c9e169a0d50c050f4eaf41484a4091ea36aca0252aca27568eb0e91f
- styles.css : 27d6d11ff88fb7c4bfc91a7395690e5b0bf722d5b9a77ca8df5e4464382612de
- lib/overview-presentation.js : a04c554d29b29ecaf5ad849509a443a915cfd0ce76abc234bdbc893d8e29d56e

Une seconde publication Wrangler, V402 460c6ec0-4c13-4acd-8a14-33efd9502ff1, déploiement fc0da28d-f72c-4a25-a29c-d1dde3c88515, est apparue à 15h00 Paris. L’audit indique le même acteur Cloudflare, sans identifier avec certitude le workflow à l’origine de cette opération. V402 était active à 100 % au dernier contrôle. Son module JavaScript Worker présente le SHA-256 f371fd494b2c26276a31b1a28e80f18868f81ec83b3cdf3c32a1160406bbda0e, identique au module qualifié précédemment. Le script ne contient pas les ressources statiques. Les empreintes statiques ci-dessus correspondent au commit fusionné et au téléversement contrôlé V401. La lecture anonyme des ressources statiques est protégée, leur identité dans V402 reste à confirmer depuis une session propriétaire. Aucun retour arrière ni second déploiement manuel effectué.

Captures [Chromium](https://github.com/Keryas777/losp-roster-service/actions/runs/51075361200/artifacts/17553147841) et [WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/51075361200/artifacts/17554236183). Validation physique iPhone à effectuer. Coût supplémentaire 0 €.
