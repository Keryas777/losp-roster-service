# Maddoxx — registre des pistes techniques V1.1
## État au 29 décembre 2026

Source de cadrage : la demande V1.1 liste les technologies et familles ci-dessous. Le propriétaire indique un corpus de consultation multi-IA de 152 entrées en quinze familles, mais aucune liste brute/consolidée correspondante n’a été trouvée parmi les documents du dépôt consultés. Ce registre est donc une consolidation traçable des pistes du brief, pas une reconstruction des 152 entrées.

| Famille | Pistes | Statut | Prochain critère de décision |
|---|---|---|---|
| Modèle combinatoire et contraintes | CP-SAT, HiGHS, SCIP, CBC, Gecode, Choco, Z3 | CP-SAT déjà prototypé; première formulation écartée comme moteur direct, mais conservée pour oracle/sous-problèmes. Autres solveurs non testés ici. | Modèle métier dynamique équivalent, statut exact, qualité identique, coût de formulation inclus. |
| Recherche stratégique | Beam Search diversifié/adaptatif, Best-first, A*, IDA*, SMA*, MCTS/UCT, NRPA, NMCS, LNS, portfolio | Beam V3.4 conservé; variantes V1.1 à prototyper selon les résultats. | Qualité à durée égale, profondeur, cascades ratées, mémoire et optimum petit cas. |
| Branch and Bound | Bornes événement/ressource, relaxations, solution initiale réalisable | Non prototypé. | Valider mathématiquement les bornes, comparer le coût de calcul au nombre de branches prouvées éliminées. |
| Mémoire et états | Parent + action, partage structurel, copy-on-write, TypedArrays, bitsets, SoA, pools | Parent lié, ids de lignes et tables de hachage avec vérification exacte intégrés à la candidate; benchmark V1.1 apparié terminé. | Sweep post-GC, vérification exacte des stratégies, croissance en transitions et limites mobile. |
| Recherche incrémentale | Index inversés, graphe de dépendances, compteurs, propagation et invalidation | Profil métier réel et prototype dédié restent à faire. | Vérifier les impacts jusqu’à stabilisation, avec ordre réel des claims et récompenses. |
| Transposition et mémoïsation | Hash canonique/Zobrist, table bornée, LRU, warm start | Candidate V1.0 garde signatures; la table V1.1 en mémoire conserve une clé exacte et utilise un hash comme bucket. | Inventorier toutes les dimensions futures, tester collisions et mesurer taux de hits/coût. |
| Dominance et Pareto | Frontières multiobjectif, dominance conditionnelle | Non prototypé; risque d’éliminer des prérequis et chemins de récompenses. | Formalisation, contre-exemples, fuzzing et oracle exhaustif avant utilisation. |
| Symétrie et commutativité | Réduction de permutations d’actions indépendantes | Non prototypé. | Prouver indépendance incluant claims, échéances et accès aux ressources intermédiaires. |
| Heuristiques | Valeur d’ombre, proximité palier, move ordering, lookahead, macro-actions | Non testées; les coefficients métier restent inchangés. | Ordre meilleur sans suppression heuristique d’une branche; coût de la décomposition conservé. |
| JavaScript métier | Optimisation locale, mesure du callback réel et des phases | Candidate V1.0 accélère A–E; analyse réelle dynamicDiscover non mesurée. | Instrumenter app.js sur fixtures autorisées et séparer analyse/candidats/rendu. |
| Rust natif/WASM | Rust natif, wasm-bindgen, wasm-opt, SIMD, threads | Non implémenté dans cette étape. | Choisir le noyau via profil; mesurer init, transfert, taille, calcul et qualité équivalente. |
| Python HPC | Python, NumPy, Numba | Non testé ici; réservé aux prototypes/oracles si le noyau est numérique. | Gain mesuré contre le coût de préparation; aucune dépendance de production implicite. |
| Parallélisme local et GPU | Web Worker, plusieurs workers, SharedArrayBuffer, Atomics, WebGPU, CUDA, WebNN | Worker et accélération matérielle non qualifiés. | Distinguer fluidité de vitesse; mesurer synchronisation, mémoire, transfert, thermique et compatibilité. |
| Pré-calcul universel | Compilation versionnée des coûts, graphes et relations MSF; GitHub Actions/Pages/R2 | Étude préparatoire, aucun artefact livré V1.1 à ce stade. | Même référentiel universel, invalidation versionnée, aucune donnée joueur incluse. |
| Persistance/cache | IndexedDB, Cache API, résultats différenciés, cache privé R2 | Non implémenté; ne pas persister de données personnelles vers service non autorisé. | Clé/invalidation complète, séparation OAuth, suppression, quotas et données minimales. |
| Calcul distant/distribué | Durable Objects, Workflows, Queues, Containers, Ray, Colab, Kaggle, OCI, Cloud Run, Deno, Vercel, GitHub Actions | Aucun prototype de calcul distant lancé. Quotas Cloudflare documentés ci-dessous. | Conditions officielles à jour, pas de dépense, pas de données privées et coût bout en bout. |

## Quotas Cloudflare vérifiés dans la documentation officielle

Au 29 décembre 2026, Durable Objects Free autorise le backend SQLite, avec 100 000 requêtes/jour et 13 000 Go-s/jour; dépasser un quota Free fait échouer des opérations. Le seuil de Go-s concerne la durée de calcul facturée, pas une permission CPU de plusieurs secondes pour une invocation. Les Durable Objects partagent la limite CPU du plan Workers, soit 10 ms par requête sur Free; chaque objet est mono-thread. Le chiffre de 30 secondes mentionné dans la doc DO est le défaut côté Paid, pas la limite du plan Free. Donc les 13 000 Go-s ne lèvent pas la limite CPU Free pour une requête de simulation.

Workers Free : 100 000 requêtes/jour, CPU 10 ms par invocation et mémoire 128 MB. Workflows Free : 10 ms CPU par étape, 3 000 étapes/jour, 100 000 invocations/jour partagées avec Workers; temps mural d’une étape illimité mais pas son budget CPU. Les frais Workflows sur étapes et stockage ont commencé le 10 août 2026 sur Paid; le Free reste borné par quota et peut échouer après dépassement. Queues Free : 10 000 opérations/jour, rétention 24 h; un consommateur partage la CPU Workers Free. Ces produits ne démontrent donc pas qu’une simulation CPU de plusieurs secondes est un backend gratuit utilisable. Aucun prototype ni écriture Cloudflare n’a été réalisé.

Références officielles consultées : [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/), [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/), [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/).

## Pistes non retenues ou non encore testées

- La première CP-SAT time-expanded n’est pas une preuve d’infériorité générale de CP-SAT; elle montre seulement que cette formulation fixe est lente sur A/B/D et qu’elle ne représente pas encore la découverte métier dynamique.
- MCTS, MIP, Numba, Rust/WASM, SIMD, WebGPU, distribution Ray et services hébergés restent non testés dans la branche à ce point de reprise.
- Colab et Kaggle sont des environnements temporaires d’expérimentation, pas des backends de production garantis.
- Aucune estimation d’accélération annoncée par une IA n’est traitée comme résultat.
