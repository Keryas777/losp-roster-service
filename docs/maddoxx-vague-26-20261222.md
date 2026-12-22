# Maddoxx — vague 2.6 — 22 décembre 2026

## Périmètre et état initial

Correction des progressions personnelles absentes pour les objectifs non commencés. Aucun changement de stratégie, de barème, de planification visuelle, d’authentification ni de données du joueur. Accès propriétaire conservé.

La branche principale était à `241c15da06057f5e4c15618e782022865f4419fa`. Cloudflare indiquait V397 `1926d3ad-647e-4da4-967c-601a8f166dc0` à 100 %, 33 bindings et 4 crons. Les PR #261 (ce dépôt) et #739 (msf) étaient ouvertes en brouillon.

## Cause et sources

Le code original du 25 novembre utilise `Number(entry.soFar) || 0` dans `backend/services/event-analysis.service.js` et `backend/lib/msf-events/src/ledger.js`. Cette conversion est trop large pour une réponse indisponible. Dans l’intégration, une propriété absente était traitée comme inconnue même lorsque la liste personnelle complète contenait une progression globale valide et un objectif solo non commencé.

Les archives personnelles autorisées examinées montrent des lignes de score sans `soFar` avant le premier gain, puis avec un nombre positif après progression. La dernière archive examinée du 21 décembre comporte notamment des objectifs d’équipement G21 de Docteur Fatalis et de l’Homme-taupe, avec plafond de 25 000 et 5 000 par combat. Il ne s’agit pas d’une lecture du compte personnel du 22 décembre. Les réponses de détail peuvent omettre des compteurs même renseignés dans la liste. La convention est donc appliquée uniquement aux listes personnelles authentifiées complètes, pour des événements solo non globaux avec progression agrégée valide et règles de score valides. Une valeur explicitement nulle ou invalide reste inconnue. Les réponses incomplètes ou périmées ne sont pas normalisées. Les réponses amont restent intactes dans le cache.

## Changements

* `src/event-planner-personal-progress.js` et `src/event-planner-cache.js` normalisent les seuls compteurs absents dans ce contexte.
* `public/event-planner/lib/event-analysis.js` conserve la provenance des compteurs et rejette les valeurs invalides.
* `tests/event-planner/wave26.test.js` couvre les compteurs, les prérequis, les transitions, la mutualisation et les projections. `tests/event-planner.browser.spec.mjs` couvre les parcours mobiles.
* Les workflows de qualification autorisent la branche technique. Le verrou de déploiement existant sérialise les exécutions GitHub concernées. Il ne verrouille pas les opérations externes indépendantes.

## Transition reproductible

Les chiffres ci-dessous viennent d’une simulation de la situation rapportée, avec les plafonds et barèmes retrouvés dans les archives. Aucun combat n’a été effectué sur le compte du joueur.

| Étape | Score | Gains gratuits restants | Projection | Palier visé |
| --- | ---: | ---: | ---: | ---: |
| G20, prérequis non satisfait | 1 543 500 | 7 500 | 1 551 000 | 65 |
| G21, aucun combat | 1 543 500 | 57 500 | 1 601 000 | 65 |
| Premier combat Fatalis | 1 552 500 | 52 500 | 1 605 000 | 65 |

Le dernier score et la projection reprennent le scénario observé. La hausse de score global de 9 000 n’est pas assimilée au seul combat de Fatalis. Les étapes suivantes de progression partielle et de saturation sont vérifiées par les tests. Les objectifs saturés restent terminés et leurs points ne sont pas projetés une seconde fois.

## Qualification

* 442/442 tests ciblés réussis.
* Suite générale 1 231/1 236. Les cinq échecs de collecte différentielle sont identiques à ceux reproduits sur la base de référence 1 224/1 229.
* Chromium et WebKit réussis aux largeurs 320, 375, 390 et 430 px. Contrôles fonctionnels et de débordement sur les données de test.
* [Tests ciblés](https://github.com/Keryas777/losp-roster-service/actions/runs/51038295908), [navigateurs](https://github.com/Keryas777/losp-roster-service/actions/runs/51038295900), [collecte](https://github.com/Keryas777/losp-roster-service/actions/runs/51038295879), [suite générale](https://github.com/Keryas777/losp-roster-service/actions/runs/51038295980).
* Validation physique finale sur iPhone avec l’Homme-taupe encore à effectuer par le joueur.

## Publication

PR [#305](https://github.com/Keryas777/losp-roster-service/pull/305), fusion `25b308928d7941ece2fa9d5cee0b254fde497443`. [Publication contrôlée](https://github.com/Keryas777/losp-roster-service/actions/runs/51038814363) vers V398 `f9c7c134-c6e7-4da4-8fb9-f92af641289d`, déploiement `44941a46-7332-42ef-86e7-71d21a803bf8`.

Un second déploiement Wrangler est apparu immédiatement après, sous le même compte Cloudflare. V399 `dce32502-a07e-48d3-b67d-ab505b069416` était active à 100 % lors du contrôle, déploiement `28c6b6ef-4051-412f-88c9-04746d7cefd5`. Les journaux disponibles ne permettent pas d’attribuer avec certitude cette seconde opération à un workflow précis. Le module JavaScript actif a la même empreinte SHA-256 que le module compilé localement depuis le code qualifié, `f371fd494b2c26276a31b1a28e80f18868f81ec83b3cdf3c32a1160406bbda0e`. La comparaison porte sur le module exécutable, pas sur les fichiers de correspondance des sources.

Les 33 bindings et 4 crons sont présents, notamment les protections Access et les paramètres d’accès propriétaire. `/health` répond 200, les routes protégées redirigent sans session et la route publique du planificateur reste à 404. La vérification complète du compte connecté et de son affichage physique reste à effectuer sur l’appareil du joueur. Aucun retour arrière ni redéploiement documentaire effectué. Coût supplémentaire 0 €.
