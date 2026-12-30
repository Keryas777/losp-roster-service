# Maddoxx — moteur de calcul V1.1 — registre technique

Date de consolidation : 29 décembre 2026  
Branche : `work/maddoxx-calculation-engine-v10-20261228`  
PR : #326, ouverte en brouillon

Ce registre archive la consolidation exploitable des pistes de la V1.1 et leurs décisions expérimentales. Il n’annonce aucune architecture comme qualifiée sans mesure.

## Sources et portée

La Library contient le PDF **« Accélérer le moteur de planification de Maddoxx »**, attribué à Manus AI et daté du 28 décembre 2026. Il propose notamment la recherche exacte sur graphe d’états, les clés canoniques, transpositions, dominance sous hypothèses prouvées, bornes admissibles, réductions de permutations, CP-SAT, Worker navigateur, Rust/WASM, SIMD, threads, WebGPU et comparaison mobile.

Le propriétaire indique que la consultation de dix IA a produit 152 entrées regroupées en quinze familles. Le fichier contenant ces 152 entrées brutes n’a pas été retrouvé dans la branche ni dans la Library accessible pendant cette reprise. Le registre ci-dessous déduplique les familles explicitement présentes dans la mission V1.1 et le PDF Manus; il ne prétend pas reconstituer les 152 entrées individuelles. Aucun chiffre d’accélération avancé par une IA ou un projet tiers n’est traité comme une mesure Maddoxx.

## Registre dédupliqué

| Famille | Principe retenu pour Maddoxx | État au 29/12/2026 | Décision provisoire |
|---|---|---|---|
| 1. Recherche sur graphe d’états | Chaque action transforme un état contenant roster, ressources, progressions, récompenses et contexte d’événements. La découverte reste dynamique après les récompenses. | Candidate JavaScript V1.1 active; récursion conservée. Empreintes complètes identiques à V3.4 sur A–E. | Continuer à mesurer sur les scénarios réels et synthétiques. Ne pas traiter les cas tronqués comme optimaux. |
| 2. États compacts et maîtrise mémoire | Chemins parentés, lignes de roster partagées, IDs numériques et allocation limitée des résultats terminés. | Déjà en place. Le cache des signatures de lignes par identité d’objet a été ajouté dans `b72d6397e336f33369fd56d07cf1601d3cfb38b0`. | Conservé après une ablation appariée favorable en temps. Le gain mémoire n’est pas démontré. |
| 3. Calcul incrémental | Propager seulement les conséquences des ressources, personnages, prérequis, objectifs et événements modifiés. | Non implémenté au niveau du vrai callback métier. L’instrumentation opt-in dans l’app mesure des phases agrégées, mais n’a pas encore été exécutée sur un snapshot personnel. | Profilage de `dynamicDiscover` à poursuivre avec les fixtures et données existantes, sans nouvelle collecte. |
| 4. Mémoïsation et transpositions | Signatures complètes, hachage incrémental, réutilisation de sous-problèmes et comparaison exacte après bucket de hachage. | Déduplication exacte et cache de signatures/rangs par invocation présents. Les collisions de hash restent vérifiées par égalité exacte. Pas de cache persistant. | Étendre seulement après tests de complétude de la clé et mesure du taux de réutilisation. |
| 5. Dominance de Pareto | Éliminer une étiquette uniquement dans un contexte futur équivalent et sous des règles de monotonie prouvées. | Non activée. Les cas de récompenses conditionnelles, plafonds, claims et échéances demandent une preuve plus stricte. | Pas d’élagage de dominance en production tant que l’oracle exhaustif et des contre-exemples génératifs ne le valident pas. |
| 6. Branch and Bound et bornes | Utiliser une borne supérieure valide qui tient compte des récompenses conditionnelles et des cascades. | Non prototypé. Le prototype CP-SAT actuel n’est pas une borne admissible du moteur dynamique. | Étudier d’abord une borne par événement/ressource avec oracle sur petits cas. |
| 7. Ordonnancement et portfolio heuristique | Beam Search, best-first, MCTS/UCT, LNS, NRPA ou recherche progressive peuvent prioriser l’exploration et fournir une solution initiale. | Beam Search V3.4 reste la référence. Aucun MCTS/LNS/portfolio n’a été ajouté. | Les heuristiques peuvent ordonner les branches; elles ne prouvent jamais qu’une branche est inutile. |
| 8. Solveurs spécialisés | CP-SAT, HiGHS, SCIP, CBC, Gecode, Choco ou Z3 pour sous-problèmes, contraintes, bornes ou oracle. | CP-SAT 9.14.6206 comparé avec 1 et 4 workers. A et D sont `OPTIMAL`; B reste `FEASIBLE` autour de 10,1 s. Quatre workers n’améliorent pas les trois cas. | Conserver CP-SAT comme candidat de sous-problème/oracle, pas comme remplacement direct. HiGHS, SCIP, Z3 et wrappers WASM restent à qualifier. |
| 9. Compilation native et WebAssembly | Noyaux compilés mesurés face à une opération JS identique, puis intégration seulement si le gain global et la qualité sont démontrés. | Prototype Rust/WASM de classement numérique ajouté en V1.1 bis; compilation, tests natifs et égalité exacte JS/WASM réussis sur 4 000 vecteurs synthétiques. Médians 1,796 ms JS et 0,643 ms WASM avec copie; initialisation 3,083 ms; module 24 472 octets. Ce n’est pas le moteur complet. | Garder comme noyau spécialisé expérimental. Mesurer Rust natif et intégrer seulement après profilage métier et comparaison bout en bout. |
| 10. SIMD et GPU | Vectoriser les évaluations indépendantes de scores ou bornes; ne pas porter mécaniquement la recherche récursive irrégulière sur GPU. | Aucun prototype SIMD, WebGPU ou CUDA. | Priorité P2; mesurer transfert, initialisation, chaleur et gains de bout en bout avant d’investir davantage. |
| 11. Parallélisme CPU | Répartir des sous-arbres ou plusieurs stratégies indépendantes, avec une limite de mémoire et de synchronisation. | La comparaison CP-SAT 1/4 workers n’a pas accéléré les cas mesurés. Pas de pool JS/WASM. | Mesurer séparément duplication mémoire, débit, énergie et latence sur appareils mobiles. |
| 12. Web Worker et recherche progressive | Worker navigateur, résultats provisoires valides, annulation et rejet des réponses obsolètes. | Candidate opérationnelle derrière `?maddoxxWorker=1`; optimise dans un Worker, envoie des patches de roster et des snapshots par profondeur. Découverte métier reste sur le thread principal via pont asynchrone; le calcul d’un événement reste synchrone. Recherche progressive à budget fixe, sans reprise quand le budget change. Tests Worker, route et comparaison différentielle réussis; aucune recette iPhone. | Mesurer tâches longues, transfert et callback métier sur appareil réel; viser une découverte métier entièrement Worker-compatible avant toute intégration joueur. |
| 13. Compilateur universel MSF | Générer des tables et index versionnés des règles, coûts, prérequis, récompenses et objectifs communs. | Piste documentée; aucun nouvel artefact compilé par cette reprise. | S’appuyer sur le référentiel universel et les pipelines existants; ne pas créer un référentiel parallèle. |
| 14. Capitalisation locale et cache de recherche | IndexedDB/Cache API, warm start, reprise et réutilisation de sous-arbres sous une clé d’invalidation complète. | Cache WeakMap uniquement dans l’invocation courante; aucune persistance joueur/appareil. | Prochaine étape après contrat de données et tests d’invalidation; données privées locales par défaut. |
| 15. Calcul distant, orchestration et environnements d’essai | Cloudflare DO/Queues/Workflows, Cloud Run, GitHub Actions, Colab/Kaggle ou autre environnement; données synthétiques tant que l’usage personnel n’est pas explicitement autorisé. | Recherche documentaire actualisée; aucun service distant créé et aucune donnée personnelle envoyée. | GitHub Actions reste un banc hors ligne. Colab/Kaggle sont des environnements temporaires, pas des backends de production. Cloudflare DO mérite un prototype isolé seulement après qualification mémoire et contrôle du compte. |

## Ablation de signatures de roster

Le changement V1.1 ajoute une `WeakMap` indexée par objet de ligne de roster. Une ligne inchangée, partagée entre plusieurs états, réutilise sa signature déjà calculée. Les signatures canonisées et les états complets ne changent pas.

Run GitHub Actions 52420816435, Node 22, E synthétique, une chauffe et trois répétitions chaudes, pré-cache `e8a9503603413417cb4c1a297e76e86fa962391a` comparé au candidat:

| Budget | Avant | Avec cache | Facteur | P95 observé avant → après | Empreintes |
|---:|---:|---:|---:|---:|---|
| 1 200 transitions | 1 792,145 ms | 1 024,538 ms | 1,749× | 1 817,369 → 1 046,387 ms | identiques |
| 10 000 transitions | 15 441,694 ms | 9 539,924 ms | 1,619× | 15 572,224 → 9 877,298 ms | identiques |

Le cache est conservé pour ce gain de calcul. À 1 200, le heap post-GC médian augmente d’environ 0,92 MB; à 10 000, il est pratiquement inchangé. Les RSS froids divergent selon le processus et ne montrent pas un gain cohérent : 306,6 → 306,4 MB à 1 200, puis 722,7 → 813,0 MB à 10 000. On ne déclare donc aucun gain mémoire. Ces valeurs sont RSS Node, pas Safari iOS.

Les profils d’allocations V8 restent peu échantillonnés. `dynamicRosterRowSignature` a été échantillonnée dans le profil 1 200; elle ne figure pas parmi les fonctions d’optimiseur échantillonnées dans le profil 10 000 de ce run. Cela concorde avec le cache mais n’est pas une mesure d’allocations totales ni une preuve que la fonction ne coûte plus rien.

## Comparaison V3.4 / candidate active après cache

Run GitHub Actions 52420816483, Node 22, même runner par paire, neuf répétitions chaudes, corpus synthétique. Les compteurs de transitions, profondeur, paliers et complétude correspondent à la paire comparée.

| Cas | V3.4 médiane | Candidate médiane | Facteur | Transitions; profondeur; paliers |
|---|---:|---:|---:|---:|
| A | 3,022 ms | 1,367 ms | 2,21× | 80; 6; 4 |
| B | 185,969 ms | 29,419 ms | 6,32× | 656; 32; 40 |
| C | 3 377,996 ms | 165,803 ms | 20,37× | 1 200; 7; 21 |
| D | 1,216 ms | 1,126 ms | 1,08× | 25; 26; 13 |
| E | 11 674,386 ms | 451,696 ms | 25,85× | 1 200; 2; 6 |

Les cas B, C et E sont tronqués; leur optimum n’est pas démontré. Le run a aussi pris 4 179,345 ms pour E à 10 000 transitions, profondeur 16, 48 paliers, RSS de processus froid 823 MB. Ces chiffres sont propres à ce runner; les séries V1.0/V1.1 précédentes restent conservées, car les durées absolues diffèrent entre runners. La recette iPhone n’est pas faite.

Le balayage mémoire du même commit a donné, pour E, les médianes de 666,850 / 1 455,381 / 3 063,581 / 4 329,720 / 6 277,372 ms aux budgets 1 200 / 2 500 / 5 000 / 7 000 / 10 000. Les RSS froids étaient 304,1 / 538,4 / 819,5 / 809,1 / 683,8 MB. Tas JS post-GC : 6,72 / 5,82 / 5,78 / 5,90 / 5,89 MB. External post-GC : 4,75 / 7,63 / 13,15 / 17,59 / 24,19 MB. ArrayBuffers post-GC : 2,38 / 5,40 / 10,37 / 14,78 / 21,26 MB. Les RSS non monotones confirment qu’il faut conserver séparément des mesures de runner et ne pas convertir ces résultats en seuil Safari.

## État CP-SAT parallèle

Le workflow 52420816483 a exécuté le même prototype avec 1 puis 4 workers. Sur A, les médianes étaient 26,334 et 26,509 ms, statut `OPTIMAL`, optimum concordant avec l’oracle. Sur B, 10 121,449 et 10 129,752 ms, statut `FEASIBLE` dans les deux cas, avec 15 puis 14 actions; aucun optimum ni égalité de qualité n’est démontré. Sur D, 304,274 et 332,115 ms, statut `OPTIMAL`, qualité attendue concordante. L’augmentation à quatre workers n’a pas procuré de gain mesuré. Ce modèle reste un prototype figé; ces chiffres ne caractérisent pas tous les solveurs ni une formulation dynamique complète de Maddoxx.

## Calcul distant gratuit — vérification documentaire du 29 décembre 2026

Les docs officielles distinguent clairement le Worker HTTP ordinaire et Durable Objects :

- Workers Free : 100 000 requêtes/jour, 10 ms de CPU par requête et 128 MB de mémoire. Cela reste insuffisant pour porter directement une longue simulation.
- Durable Objects SQLite existent sur Workers Free. La documentation Durable Objects affiche 30 secondes de CPU actif par requête par défaut, configurables jusqu’à 5 minutes, une mémoire d’isolate de 128 MB pour le calcul de durée et 13 000 GB-s/jour; le tarif Free indique aussi 100 000 requêtes/jour, 5 millions de lignes lues/jour, 100 000 écrites/jour et 5 GB de stockage total.
- Chaque Durable Object est single-threaded; l’échelle horizontale nécessite plusieurs objets. Des RPC séparés comptent comme des requêtes. En dépassant les limites Free, des opérations peuvent échouer. Les quotas partagés avec les autres ressources du compte n’ont pas été mesurés.
- Les limites de stockage par objet sont formulées différemment entre des passages de la documentation Cloudflare; aucune décision de persistance ne repose sur ce chiffre avant résolution de cette incohérence.
- Le calcul Node E à 10 000 transitions montre encore un RSS de plusieurs centaines de MB. La mesure Node ne se convertit pas en mémoire Workers, mais l’écart avec l’isolate documenté à 128 MB rend une migration directe non qualifiée.

Conclusion provisoire : Durable Objects sont un candidat à tester séparément, contrairement au Worker Free ordinaire, mais pas un déploiement autorisé par ces seuls quotas. Il faut d’abord réduire/mesurer les allocations sous le runtime Workers, vérifier les limites de l’account réellement connecté, isoler la ressource, et démontrer un coupe-circuit sans facturation. Aucun objet n’a été créé dans cette reprise.

Google Colab ne garantit ni matériel ni quotas, ajuste dynamiquement les limites et indique jusqu’à 12 heures au maximum pour un runtime gratuit selon disponibilité et usage. Kaggle documente des sessions temporaires (jusqu’à 12 heures CPU/GPU dans la page consultée); ces chiffres peuvent évoluer et ne sont pas un SLA. Ces deux services conviennent à des essais synthétiques, pas à une infrastructure interactive garantie sans validation distincte. Aucune donnée personnelle n’y a été envoyée.

## Vérifications et réversibilité

- Event planner : 510/510 tests réussis sur le code avec cache de signatures.
- Comparaison des empreintes complètes V3.4/candidate A–E : réussie.
- Chromium et WebKit automatisés : réussis; pas de test physique iPhone.
- Fiabilité des collectes : workflow réussi, aucune collecte déclenchée.
- Worker/OAuth : 1 301/1 306; seuls les cinq échecs historiques 738–740 et 757–758 persistent (DD9 et budgets), sans nouvelle famille d’échec Maddoxx.
- Worker de production, bindings, crons, OAuth et R2 : aucune écriture ni modification depuis ce chantier.
- Les versions pré-cache et post-cache sont épinglées dans le workflow d’ablation. Le candidat est isolé dans la PR brouillon #326; retour simple au commit pré-cache `e8a9503603413417cb4c1a297e76e86fa962391a`.

## Sources de quotas consultées

- Cloudflare Durable Objects limits: https://developers.cloudflare.com/durable-objects/platform/limits/
- Cloudflare Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
- Google Colab FAQ: https://research.google.com/colaboratory/faq.html
- Kaggle Notebooks: https://www.kaggle.com/docs/notebooks


## Mise à jour expérimentale — 29 décembre 2026

**Représentation compacte des IDs de roster — mesurée, conservée pour son gain mémoire.** Le commit `94667e4c04c8057a3018dbd07de57ea90081adc9` utilise `Uint16Array` jusqu’à 65 535 IDs, avec promotion automatique et exacte vers `Uint32Array`. Ablation appariée sur le même runner Node 22, E synthétique, stratégies exactement égales : à 1 200 transitions, ArrayBuffers retenus 2,45 → 1,20 MB et RSS froid 300,55 → 300,58 MB; à 10 000, 21,45 → 10,63 MB et RSS froid 785,54 → 610,38 MB. Le temps médian à 10 000 est 1,8 % plus long. Pas de gain iPhone revendiqué. Voir le [workflow d’ablation](https://github.com/Keryas777/losp-roster-service/actions/runs/52424190463) et le [rapport cumulatif](https://github.com/Keryas777/losp-roster-service/blob/work/maddoxx-calculation-engine-v10-20261228/docs/maddoxx-calculation-engine-v11-20261229.md).

**Profilage du vrai callback métier — instrumentation présente, mesure terrain en attente.** Le mode `?maddoxxProfile=1` agrège en mémoire préparation, réanalyse des événements, construction du modèle, `dynamicDiscover`, optimiseur, rendu et nombre de transitions. Les benchmarks A–E utilisent encore un callback synthétique; ils ne qualifient pas le coût métier réel. Aucun snapshot personnel ni appareil physique n’a été utilisé.

**État des architectures.** CP-SAT reste un outil de sous-problème/oracle, pas un remplacement démontré; Cloudflare DO, Rust/WASM, Workers navigateur, parallélisme, GPU et caches persistants restent non qualifiés ou non prototypés dans ce lot. Aucun service distant, donnée personnelle, Worker, R2, binding, cron ou forfait n’a été modifié.


## Mise à jour V1.1 bis — 29 décembre 2026

### Web Worker et recherche progressive

La candidate navigateur est maintenant en place dans `strategy-search.worker.js`, `strategy-search-client.js` et `optimizeDynamicStrategicPlanAsync`. Elle publie des stratégies provisoires valides par profondeur, conserve l’ordre de recherche synchrone et annule une recherche en rejetant aussi les messages tardifs. Un test différentiel confirme une sortie identique sur un cas synthétique. Le thread principal traite encore la découverte métier et une analyse d’événement synchrone; la fluidité iPhone n’est pas mesurée. Un changement de budget redémarre la recherche, sans reprise du sous-arbre.

### Rust/WASM

Le workflow 52491144147 a exécuté les tests Rust, compilé pour `wasm32-unknown-unknown` et comparé des vecteurs synthétiques identiques. Pour 4 000 états / 12 événements / 288 seuils : JavaScript médiane 1,796 ms, P95/max 2,511 ms; Rust/WASM avec copie TypedArray médiane 0,643 ms, P95/max 1,140 ms; initialisation 3,083 ms, module 24 472 octets, mémoire linéaire 1 114 112 octets. Ce résultat porte uniquement sur le classement numérique des états; aucune accélération globale du planificateur n’est démontrée. Artefact : https://github.com/Keryas777/losp-roster-service/actions/runs/52491144147 (rétention jusqu’au 12 janvier 2027).

### Workflows vérifiés

Au commit `17131491005eb31f025cf6d7c6da54b0c4f74f7f), les suites Event planner (514/514), Chromium/WebKit, fiabilité des collectes, benchmark égal-temps, ablation IDs, cache de signatures, sweep mémoire exact et Rust/WASM sont terminées avec succès. Worker/OAuth est à 1 305/1 310; les cinq échecs historiques persistent. Le workflow général de benchmark est annulé et n’est pas compté comme mesure de cette série. Les workflows de mémoire et de signature n’ajoutent pas de régression au test exact contre V3.4.

### Prévisualisation et calcul distant

Aucune nouvelle prévisualisation n’est déployée. Le profil de facturation et les protections de dépense Cloudflare du compte connecté n’ont pas pu être vérifiés. Aucun nouveau Worker/DO n’a été créé; aucune donnée personnelle n’a quitté les mécanismes existants. La qualification distante opérationnelle, le profilage du vrai `dynamicDiscover` et la recette physique restent ouverts. V415, ses 33 bindings, les quatre crons et la PR fonctionnelle #327 restent hors modification.
