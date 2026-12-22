# Maddoxx — Qualification de la liste et des fiches, 22 décembre 2026

Périmètre limité à la liste et à la fiche Analyser. Les vues Plan solo et Plan global restent inchangées. Les exemples de compte des tests sont des fixtures anonymisées. La validation physique iPhone reste à réaliser après publication.

## Reprise

Base vérifiée au début des travaux : PR #299, commit 3820933dcbf70386823084df75504e88e4e614aa. Version Cloudflare alors active bea37d30-58ea-4da7-ae93-29438f3e91f4. Les PR #261 et #739 étaient ouvertes en brouillon. Accès propriétaire conservé.

## Corrections

| Nº | Cause et correction | Fichiers et qualification |
|---|---|---|
| 1 | Le catalogue anglais pouvait écraser les champs français personnels lors de la fusion. Fusion des champs d’affichage par identifiant, en conservant les données structurelles du catalogue. Le français reste dépendant de sa présence dans la réponse officielle. | calendar.js, overview-presentation.js, calendar.test.js, overview-presentation.test.js, scénario navigateur. |
| 2 | Les vues pouvaient conserver une action d’ignorance périmée. Liste et fiche lisent et modifient le même ensemble persistant par compte. | app.js, parcours navigateur liste, fiche et rechargement. |
| 3 | Les boutons de liste utilisaient le style neutre. Styles rouges et verts communs aux deux vues. | app.js, styles.css, navigateur. |
| 4 | L’état du prérequis était répété. Affichage unique des valeurs et écarts avec accords français. | app.js, navigateur. |
| 5 | Le coût utilisé pour l’affichage des éclats avait déjà été diminué du stock. L’affichage part du coût brut du serveur et déduit le stock une seule fois. | overview-presentation.js, app.js, tests de stocks et scénarios Bastion et Homme-taupe. |
| 6 | Vérification de la progression archivée, dont les seuils cumulés d’éclats et d’or. La promotion 6→7 coûte 500 000 d’or, les différences 3→7 et 2→7 donnent respectivement 980 000 et 999 000. Le solde d’or reste indépendant du barème. | event-planner-upgrade-costs.js, références de progression MSF, tests de coûts. Aucun solde personnel supposé. |
| 7 | Libellés génériques remplacés par Éclats pour les personnages, en conservant les noms des autres catégories. | app.js, tests de présentation. |
| 8 | Quantités présentées avec leur unité, leur stock et le manque calculé, ou une indication d’inconnu. | app.js, tests de coûts et navigateur. |
| 9 | Les portraits et icônes de la fiche utilisent object-fit contain. Les grandes illustrations d’événements conservent leur cadrage. | styles.css, contrôle des dimensions et du cadrage. |
| 10 | Des prérequis connus étaient regroupés avec les cas indéterminés. Les manques confirmés sont distingués des améliorations et des données à vérifier. Les coûts maximaux ne suffisent pas à confirmer une insuffisance. | overview-presentation.js, app.js, tests de classification. |
| 11 | Les ressources étaient affichées en liste verticale. Or séparé, grille de quatre colonnes, état textuel et visuel et noms dépliables. Les recettes restent calculées par les mécanismes existants. | app.js, styles.css, tests de coûts et navigateur. Les pièces équipées ne sont déduites que lorsque les données existent. |
| 12 | Les sources étaient présentées comme des libellés techniques. Actions formulées en français, gains séparés et illustrations du référentiel existant. | app.js, styles.css, navigateur. |
| 13 | Le fond lié à la hauteur du document variait avec les menus. Un calque indépendant de la fenêtre conserve l’image LoSP. | styles.css, contrôle Chromium et WebKit des dimensions avant et après ouverture. |
| 14 | La description était rendue en bloc. Mise en paragraphes et listes pour les séparateurs d’énumération, en conservant le texte et les mots composés. Le texte reste inséré comme texte. | overview-presentation.js, app.js, styles.css, tests de mise en forme. |

## Données et limites

Les coûts de promotion proviennent des différences entre valeurs cumulées de la référence de progression. Les ressources et illustrations sont lues dans le référentiel universel existant. Une illustration absente ou un solde inconnu reste inconnu. Une amélioration d’équipement dont les emplacements ne sont pas renseignés reste une borne maximale. Les informations de compte et les accès OAuth ne sont pas modifiés.

## Publication

La branche de travail est work/maddoxx-phase2-overview-20261222, PR #300. Le workflow de publication contrôlée existant est étendu à cette branche après fusion. Les résultats des contrôles et la version active figurent dans le bilan ci-dessous.

## Bilan publié

- PR technique [#300](https://github.com/Keryas777/losp-roster-service/pull/300), tête `4d32b99714ae9c65976ad9285390082da9c10fc0`, fusion `e45980d6d2ab03989988babd0611721eaf519560`.
- [Tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50932724969) 428/428. [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/50932724904) réussis. Parcours exécutés à 320, 360, 390 et 430 px.
- [Suite générale](https://github.com/Keryas777/losp-roster-service/actions/runs/50932724853) 1 217/1 222. Les cinq échecs sont identiques à ceux de la [base](https://github.com/Keryas777/losp-roster-service/actions/runs/50833019066), soit trois tests des rayons DD9 et deux du budget différentiel partagé. Aucun nouvel échec observé.
- [Déploiement contrôlé](https://github.com/Keryas777/losp-roster-service/actions/runs/50933163660) réussi. Déploiement Cloudflare `7b98080a-de1e-49f7-8216-a77d6e1847d8`, version publiée par ce workflow `bb3817e3-46be-46e3-8a90-c2d9fc3f5da2`. Un second déploiement `7dc053ee-fe37-4cef-a6ba-324a5efbbf34` est ensuite actif à 100 %, version `f67ab5ca-2b5f-4a62-9308-20bac5e83613`.
- Le contenu du Worker actif contient l’autorisation du nouveau module de présentation et le contrôle propriétaire. La provenance du second déploiement n’est pas identifiée par le workflow #300. La vérification des ressources dans une session propriétaire reste nécessaire.
- Cloudflare confirme 33 bindings et 4 crons. Le point de santé répond avec un état sain. L’accès sans authentification à la ressource privée reste refusé. L’accès propriétaire et les protections restent en place.
- Les captures représentatives avant/après et les mesures sont réunies dans l’archive privée Maddoxx-phase2-captures.zip. Elles utilisent des données de test, pas le compte personnel.
- La vérification visuelle de production authentifiée reste à effectuer sur le compte propriétaire. Cloudflare Access demandait une connexion dans le navigateur de vérification. La qualification WebKit ne remplace pas la validation physique iPhone.
- Les PR #261 et #739 restent en brouillon. Aucune refonte de Plan solo ou Plan global n’a été entreprise.
