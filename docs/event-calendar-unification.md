# Filtrage commun des événements LoSP et Maddoxx

## Situation initiale et preuves

Le Worker de référence était sur `78383cd9e2ee465f0da85dbccc1870d030e21e58`, après la PR #266 et son déploiement contrôlé. La configuration permanente reste sous `oauth-reference/v1/events.json`, séparée des archives temporaires. La PR #266 et son déploiement ne sont pas modifiés. Le catalogue du 19 décembre comportait 177 entrées et 16 identifiants historiques de commandement. La collecte personnelle archivée à 10:29 UTC contenait 109 identifiants, tous présents dans le catalogue. Le rejeu utilise le catalogue publié à 11:10 UTC et une date de comparaison à 15:07 UTC. Il ne prouve pas l’affichage dans le jeu.

Les douze archives personnelles étudiées contenaient 108 à 112 événements. Elles ne représentent pas nécessairement douze comptes distincts. Aucune hypothèse de tranche de niveau ne sert au filtrage.

Les archives originales Maddoxx du 21 et du 25 novembre ont été retrouvées et vérifiées. Elles contiennent 37 et 45 fichiers. Leurs SHA-256 sont respectivement `233e9b67efcab7fab5ac2eb53d7c2c82256bb33acca3829655867bb7762d2716` et `39664f61c9cb22fe19786da96287c1e530267eb25229c24a94c78f7f8f423e84`. Les services de groupes et de commandement et la page des événements ont été comparés. La sélection personnelle, les relations de commandement et l’enrichissement sont conservés. Les règles historiques LoSP restent la référence de présentation.

## Architecture et contrat

`public/event-planner/lib/calendar.js` est la source unique. La version GitHub Pages est une copie générée et vérifiée contre un commit immuable de ce fichier. Le manifeste et le script de vérification se trouvent dans le dépôt msf. Les deux interfaces appellent `selectCalendar` avec le catalogue complet, un contexte validé, une date et un mode temporel.

Les règles historiques des types exclus, jalons d’initiation, campagnes temporaires, épreuves, illustrations, indices d’emplacement, paliers romains, familles, relations entre commandement et objectifs, regroupements et déduplication restent centralisées. La classification voit le catalogue complet. La sélection et la déduplication ne peuvent ajouter un identifiant non autorisé. Les objectifs liés exigent également un parent autorisé.

Le contrat `eventEligibility` version 1 contient exclusivement source, périmètre, état complet, dates et identifiants officiels publics. `objectiveEligibility` reste disponible pour les consommateurs historiques. Le Worker réutilise la collecte personnelle complète du compte de référence et conserve les limites de pagination, de budget et les protections OAuth. Une migration différée utilise le cron et le verrou existants. Une sélection complète vide est distincte d’une absence ou d’une erreur.

L’absence d’un événement futur ou commencé après l’observation reste indéterminée. Les événements futurs indéterminés peuvent être consultés à titre informatif. Seuls les événements confirmés peuvent alimenter la planification. Une référence invalide ou périmée ne provoque aucun retour silencieux au catalogue entier. La sélection personnelle est isolée par session et sa durée de validité est de 15 minutes. La référence publique est valide au plus 48 heures et doit correspondre au catalogue publié.

## Rejeu et objectifs retirés

| Catégorie | Avant | Après |
| --- | ---: | ---: |
| Phases | 27 | 7 |
| Postes de commandement | 2 | 2 |
| Événements classiques | 5 | 5 |
| Cartes | 34 | 14 |
| Objectifs affichés par la page classique | 105 | 80 |

Aucun objectif supplémentaire dans ce rejeu. Les 25 objectifs retirés sont détaillés ci-dessous. Les libellés proviennent des données publiques, sans progression personnelle.

| Événement | Objectif | Points | Plafond | Premium |
| --- | --- | ---: | ---: | --- |
| Butin de la victoire | Jouer 1 combat de guerre | 200 | — | non |
| Butin de la victoire | Dépenser 1 noyau d'énergie | 1 | — | non |
| Afflux hebdomadaire | Dépensez de l’or | 1 | — | non |
| Afflux hebdomadaire | Combattre en arène | 220000 | — | non |
| Afflux hebdomadaire | Combattre dans les raids | 220000 | — | non |
| Afflux hebdomadaire | Effectuer des dons d’alliance | 7400 | — | non |
| Afflux hebdomadaire | Combattre en arène | 47500 | — | non |
| Afflux hebdomadaire | Combattre dans les raids | 47500 | — | non |
| Afflux hebdomadaire | Effectuer des dons d’alliance | 1600 | — | non |
| Afflux hebdomadaire | Combattre en arène | 190000 | — | non |
| Afflux hebdomadaire | Combattre dans les raids | 190000 | — | non |
| Afflux hebdomadaire | Effectuer des dons d’alliance | 6400 | — | non |
| Afflux hebdomadaire | Combattre en arène | 140000 | — | non |
| Afflux hebdomadaire | Combattre dans les raids | 140000 | — | non |
| Afflux hebdomadaire | Effectuer des dons d’alliance | 4700 | — | non |
| Afflux hebdomadaire | Combattre en arène | 12500 | — | non |
| Afflux hebdomadaire | Combattre dans les raids | 12500 | — | non |
| Afflux hebdomadaire | Effectuer des dons d’alliance | 420 | — | non |
| Déploiement d'énergie | Dépenser 1 point d'énergie de campagne | 1 | — | non |
| Balance du jugement | Jouer 1 combat de l'Épreuve cosmique | 335 | — | non |
| Balance du jugement | Dépenser 1 noyau d'énergie | 1 | — | non |
| Déferlement fantastique | Ouvrir 1 orbe Déferlement fantastique | 4750 | — | non |
| Déferlement fantastique | Dépenser de l'énergie de campagne | 1 | 4000 | non |
| Groël : Conclave de l’ombre | Jouer au Compte à rebours de Groël | 1 | — | non |
| Groël : Conclave de l’ombre | Utiliser le Conclave de l’ombre en attaque ou en défense de guerre d'alliances | 3 | 15 | non |

## Qualification et limites

La fixture anonymisée est `tests/fixtures/event-calendar-20261219.json`. Les identifiants sont remplacés de façon cohérente. Les résultats décrivent un rejeu historique, sans valeur fixe en production. La comparaison finale avec le menu du jeu reste nécessaire. Les résultats des suites, les références de fusion et les vérifications de déploiement sont consignés dans le rapport de publication.

## Publication et contrôle de production

La PR #273 a été fusionnée au commit `eabf8cf22a6e26d0bdf21d0c04f93860079ce47f`. Le déploiement contrôlé #54 (exécution 50507138253) a réussi. Le Worker actif à 100 % était la version `61639131-1b0b-4b71-ac14-3eefa16ee006` lors du contrôle. La migration a terminé à 15:50:17 UTC et publié un catalogue de 177 entrées, dont 109 identifiants de référence. Les 16 identifiants du contrat historique sont conservés.

Le rejeu du catalogue publié à 15:50 UTC donne 7 phases, 2 postes, 5 événements et 80 objectifs. Aucun objectif affiché ne provient d’un identifiant exclu. Douze archives personnelles du 19 décembre ont été contrôlées sans nouvel appel Scopely. Elles contiennent 108 à 112 identifiants et cinq sélections distinctes. Tous leurs identifiants appartiennent au catalogue général. Le fournisseur ne fournit pas de preuve de cohérence temporelle pour ces archives. Les sélections ne permettent pas d’inférer le niveau ni le nombre de comptes distincts.

Les suites du Worker comptent 1 126 réussites sur 1 131 tests locaux. Les cinq échecs de collecte différentielle et de budget existaient sur la base. Les qualifications du calendrier et les navigateurs mobiles Chromium et WebKit ont réussi sur la PR #273.
