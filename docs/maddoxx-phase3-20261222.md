# Maddoxx phase 3 — Planification personnelle

## État de départ

Le dépôt de service était sur `65bc036cc9be36ca116faba69ff9cb9413939ebe`. Les PR #307 à #310 étaient fusionnées. Les PR #261 et #739 étaient ouvertes en brouillon. Le Worker V405 `5f148189-1fba-4ac3-ac19-050a9a130150` était actif à 100 %, avec 33 bindings et 4 crons. Les corrections #309 et #310 protègent la route du planificateur contre les traitements coûteux et encadrent la publication.

## Parcours et décisions

- À faire s’ouvre par défaut. Les événements et les récompenses ont chacun un onglet. L’inventaire reste accessible par une tuile.
- La fiche d’événement conserve son analyse, ses blocs et sa description française repliée. Le menu Planification permet de choisir un palier visé et d’ajouter ou de retirer explicitement une amélioration. Le prochain palier de l’encadré de score conserve son sens propre.
- Les anciennes vues Plan solo et Plan global sont retirées. Le moteur stratégique existant reste commun. Les autres événements actifs apportent un contexte à la recommandation du palier consulté.
- Une amélioration possible dépend des composants connus et de ses prérequis. Une recommandation dépend de son intérêt stratégique et du coût. Une amélioration planifiée résulte d’un choix explicite. Les soldes inconnus restent inconnus.
- Les actions gratuites sont individualisées et mutualisées lorsqu’elles correspondent à une même action de jeu. Les améliorations choisies ne sont comptées qu’une fois dans les dépenses. Les projections restent distinctes des données acquises.
- Les choix sont conservés dans le stockage local propre au compte OAuth. Une amélioration choisie est retirée après confirmation par le roster personnel actualisé. Les actions gratuites sont recalculées depuis les données personnelles.
- La recherche des récompenses utilise les événements éligibles et les détails déjà disponibles, avec quantités, échéances et progression. Les paliers atteints et les récompenses explicitement récupérables sont distingués des projections.

## Architecture et limites

L’interface statique est servie par la route privée existante. `personal-planning.js` contient les règles de sélection, de confirmation, de recherche et de projection. `strategy-model.js` et le moteur d’optimisation existant fournissent les options et les coûts partagés. La découverte des coûts reste limitée et utilise les requêtes existantes. La recherche est bornée et peut manquer une combinaison plus intéressante.

Les soldes de monnaie non disponibles sont inconnus. Les coûts ISO incomplets restent conditionnels. Une récompense atteinte sans reçu explicite ne prouve pas sa récupération. Les événements sans détails de récompenses disponibles nécessitent leur chargement par les mécanismes existants.

Le cas Yelena G21 est couvert par une fixture synthétique à 8 046 000 pièces d’or. La disponibilité des composants permet d’afficher l’amélioration possible. Elle ne suffit pas à la recommander ou à la planifier, ni à garantir le palier 66.

## Qualification

Suite locale générale sous Node 24, 1 243 réussites sur 1 248. Les cinq échecs historiques, trois liés aux rayons DD9 et deux aux budgets différentiels, ont été reproduits sur le parent. Les scénarios navigateur Chromium et WebKit réussissent aux largeurs 320, 375, 390 et 430 px, sans débordement horizontal mesuré. La validation physique iPhone reste nécessaire.

Le banc `scripts/benchmark-maddoxx-phase3.mjs` mesure trois événements et 24 améliorations partagées. Sur cette exécution locale, les cinq mesures avant étaient 108,1 / 77 / 255,1 / 82,3 / 72,2 ms et après 107 / 86 / 81,4 / 66,3 / 62,4 ms. Ces mesures synthétiques varient avec la charge et ne mesurent pas le CPU Cloudflare.

## Publication

La branche dédiée est `work/maddoxx-phase3-20261222`. Le workflow contrôlé exige le Worker V405 actif avant publication. Les versions et références de publication sont consignées dans le compte rendu de publication associé.
