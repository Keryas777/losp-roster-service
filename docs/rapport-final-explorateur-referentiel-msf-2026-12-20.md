# Rapport consolidé — Explorateur Scopely et référentiel MSF

## Reprise et publication

Les travaux des PR [#281](https://github.com/Keryas777/losp-roster-service/pull/281) à [#285](https://github.com/Keryas777/losp-roster-service/pull/285) étaient présents sur main au SHA `3c6ae04361a042b35e7fe3f1a5db9fe6927c8f74`. Les rapports du référentiel, de progression et de couverture ont été conservés. Les PR 286 à 288 concernaient des travaux indépendants de Maddoxx et ont été conservées. Aucun fichier Unity n’a été ouvert. Aucun travail perdu n’a été démontré.

La branche `work/msf-recipe-archive-completion-20261220` a sauvegardé l’extraction au commit `37bcf8cb7a9742c0f7b0b3e4686369fefe9a6003`, puis sa dernière couche au commit `260949e8c6f099adf9275f2084763fd989fe2c6f`. La PR [#289](https://github.com/Keryas777/losp-roster-service/pull/289) est fusionnée au SHA `9a5c9bda88ac37d54ecff87701b74b62eab1440e`.

Le [déploiement contrôlé](https://github.com/Keryas777/losp-roster-service/actions/runs/50636299685) a réussi. Cloudflare a confirmé la version `3a0bb755-bdac-4d3b-a39c-ae1c768c2d45` (numéro 377) à 100 %, 33 bindings et quatre crons. Les versions 378 puis 379 ont été observées actives à 100 %. La dernière version observée est `f2f9ac10-44e0-40c4-b07c-98b2a23c08b6` (379), avec 33 bindings et quatre crons. Le SHA source exact de ce dernier déploiement n’a pas été établi. Le [contrôle public en lecture seule](https://github.com/Keryas777/losp-roster-service/actions/runs/50637319968) a confirmé HTTP 200 sur la partition contenant une nouvelle recette, sa provenance et HTTP 302 sur la page administrateur sans session. L’application Access et sa politique ont été conservées. Le workflow ponctuel de déclenchement a été retiré après publication.

## Sources et recettes

Les archives de jeu `/game/v1/items/{id}` ont fourni 267 recettes intermédiaires. 276 objets ciblés ont été lus dans R2, dont neuf sans coût direct. Les reçus et empreintes sémantiques V2 concordent. Le connecteur restitue du JSON décodé, donc le SHA-256 des octets originaux n’a pas été recalculé pendant cette extraction. Le lecteur R2 du projet vérifie ces octets lors d’une extraction autorisée avec binding.

Les 9 372 recettes équipables possédant un coût à plat ont été comparées à leur développement récursif. Les 7 990 divergences initiales ont disparu. Le snapshot contient 9 639 recettes directes et 36 289 relations directes. Aucun cycle ni ingrédient inconnu n’a été relevé dans les arbres contrôlés. Les 527 personnages couvrent 10 540 paliers et 63 240 emplacements. Les neuf autres identifiants d’emplacement sont sans recette directe dans ce snapshot.

Les sources et recettes sont dans les partitions partagées existantes. `expandResourceRecipes` agrège plusieurs demandes avec une recherche mutualisée des références. Les coûts à plat restent une représentation alternative. Les moteurs Maddoxx et Codex n’ont pas été modifiés.

## Couverture du snapshot statique

Les chiffres ci-dessous concernent les 18 781 entrées du référentiel, y compris les candidats de localisation. Ils ne représentent pas des quantités détenues. Les catégories suivent les règles de classification du lecteur et peuvent rester indicatives. FR et EN sont des noms explicitement localisés. Une image décodée correspond à un contrôle antérieur enregistré, sans garantie de disponibilité actuelle sur mobile.

| Catégorie | Entrées | FR | EN | URL image | Décodage enregistré | Recettes directes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Capacités | 1935 | 1935 | 1935 | 70 | 69 | 0 |
| Cosmétiques | 2647 | 161 | 161 | 275 | 275 | 0 |
| Équipement | 10332 | 9452 | 9452 | 9748 | 351 | 9639 |
| Monnaies | 15 | 15 | 15 | 12 | 10 | 0 |
| ISO-8 | 500 | 500 | 500 | 106 | 106 | 0 |
| Étoiles rouges | 2779 | 0 | 0 | 379 | 379 | 0 |
| Fragments | 557 | 555 | 555 | 110 | 110 | 0 |
| Entraînement | 4 | 4 | 4 | 4 | 4 | 0 |
| Modes | 11 | 11 | 11 | 0 | 0 | 0 |
| Indéterminé | 1 | 1 | 1 | 1 | 1 | 0 |
| Total | 18 781 | 12 634 | 12 634 | 10 705 | 1 305 | 9 639 |

Le snapshot contient 1 233 entrées avec description, 9 948 avec statistiques ou palier et 5 662 avec association de personnage. La présence d’une description ou d’une propriété ne prouve pas une documentation exhaustive. Les sources de cette mission ont enrichi les recettes, sans ajouter de traduction ni de contrôle graphique.

L’audit privé [#285](https://github.com/Keryas777/losp-roster-service/pull/285) portait sur 2 742 identifiants et 16 245 lignes. Il comptait 1 506 noms FR, EN ou archivés, dont 856 noms FR explicites et 856 EN explicites. Le précédent relevé de 1 278 noms utilisait une définition différente. Aucun nouveau relevé des quantités privées n’a été effectué. Le gain de couverture des lignes lié aux 267 recettes n’est pas établi.

## Quatre ressources signalées

| Identifiant | FR / EN | Fonction documentée | Illustration |
| --- | --- | --- | --- |
| CONSUMABLE_XPLVL20 | Module d’entraînement N 1 / L1 Training Module | Fournit de l’XP d’entraînement, une occurrence dans la progression | [Icône officielle](https://assets.marvelstrikeforce.com/imgs/ICON_CONSUMABLE_XPLVL20_bcaf9784.png) |
| GEAR_GREEN_BIO_MAT_B2 | Rayons X / X-Rays | Composant de cinq recettes directes du snapshot | [Icône officielle](https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_GREEN_BIO_MAT_B2_b2b84a36.png) |
| GEAR_BLUE_SKILL_MAT_C3 | Chemises confidentielles perfectionnées / Improved Confidential Dossiers | Composant d’une recette directe | [Icône officielle](https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_BLUE_SKILL_MAT_C3_064a11b7.png) |
| GEAR_GREEN_DAMAGE_MAT | Manuel tactique du S.T.R.I.K.E. / S.T.R.I.K.E. Tactics Manual | Pièce et composant de 819 recettes directes, dégâts 67 et concentration 1 | [Icône officielle](https://assets.marvelstrikeforce.com/imgs/ICON_GEAR_GREEN_DAMAGE_MAT_7ec3aa53.png) |

Les noms et descriptions disponibles viennent des clés de localisation officielles `consumables` et `gear`. Les associations d’images et leurs décodages ont été enregistrés lors des contrôles précédents. Les occurrences de recettes ont été calculées sur le snapshot intégré.

## Progression, PD et monnaies

Les onze tables de progression archivées et les capacités ISO-8 restent accessibles par le lecteur partagé. Les 20 identifiants de coûts de progression sont reliés à 165 occurrences dans le rapport de la PR 284. Les coûts de fusion ISO-8 ne sont pas établis. Les coûts cumulés, récompenses XP et soldes personnels restent distincts.

Le snapshot contient 1 985 identifiants préfixés PD avec association de personnage et 260 avec les indicateurs `noInv` et `noDeco` et un `characterId`. Ces associations soutiennent l’hypothèse de portraits pour les cas concernés. Elles ne démontrent pas le développement littéral de PD ni la signification des suffixes. Le rapprochement historique des 440 identifiants supplémentaires n’a pas été refait. Les 161 références FRAME et 11 PERK du snapshot ne constituent pas une qualification des quatre PLAYERICON historiques.

Les identifiants SC, HC, ISO8-TIER-0-CURRENCY et ISO8-TIER-1-A-CURRENCY restent documentés comme monnaies. Aucun solde personnel ni endpoint de portefeuille exhaustif n’a été confirmé. Les quantités inconnues restent inconnues.

## Tests et accès privé

La [suite Node sur la PR](https://github.com/Keryas777/losp-roster-service/actions/runs/50635806868) a donné 1 186 réussites sur 1 191 tests. Les cinq échecs historiques concernent DD9 et le budget différentiel. Après fusion, 1 187 tests sur 1 192 ont réussi avec les mêmes cinq échecs. Les nouveaux tests de recettes ont réussi.

Les étapes de l’explorateur du [workflow mobile](https://github.com/Keryas777/losp-roster-service/actions/runs/50635806861) ont réussi sur Chromium et WebKit. Le scénario simulé couvre 1 405 lignes, la pagination à 100, la recherche et l’export. Durée de l’étape complète observée environ 3,1 s sur Chromium et 3,8 s sur WebKit. Le parcours du planificateur a échoué sur WebKit lors de requêtes locales de détail, y compris après relance. La qualification globale reste donc partielle.

L’explorateur privé est accessible à https://losp-roster-service.deliriousfan7.workers.dev/admin/scopely-explorer après connexion Cloudflare Access. Une session navigateur authentifiée est nécessaire pour la validation des inventaires réels. Aucun code de connexion n’a été conservé. La vérification physique Safari iPhone reste à réaliser.

## Reproduction et reprise

```sh
node tools/apply-msf-item-recipes.mjs tools/data/msf-item-recipe-evidence-20261220.json public/msf-reference/v1
node tools/audit-msf-recipe-graph.mjs
node --test tests/msf-recipe-graph.test.mjs tests/msf-universal-reference.test.mjs tests/msf-progression-reference.test.mjs
```

Le script d’intégration est idempotent et refuse les conflits. Le lecteur `readVerifiedItemRecipeDefinition` permet la vérification des octets dans R2. Les preuves sauvegardées ne contiennent que des définitions de jeu. Aucun appel Scopely supplémentaire n’a été effectué. Les collecteurs, OAuth, crons et moteurs Maddoxx et Codex sont inchangés par cette PR.
