# Maddoxx — moteur de calcul V1.1
## Archive structurée des instructions — 29 décembre 2026

Ce document consigne le périmètre opérationnel demandé pour la V1.1 et ses contraintes de qualification. Il prolonge le rapport et les instructions V1.0 déjà archivés dans le même dépôt. Les valeurs de référence V1.0 restent historiques et ne sont pas remplacées par une nouvelle série exécutée dans des conditions différentes.

## Gouvernance et périmètre

- Continuer dans la branche de laboratoire liée à la PR #326, initialement ouverte en brouillon. Ne pas créer de PR indépendante sauf nécessité démontrée.
- Garder Maddoxx V3.5 séparé : pas de reprise de corrections fonctionnelles, de fusion ou de déploiement de l’expérimentation.
- Ne pas modifier le Worker de production, ses bindings, crons, collectes, OAuth, R2 ou mécanismes de fiabilisation.
- Budget supplémentaire strictement nul : pas d’abonnement, de forfait modifié, de facturation, de charge de production ni de nouvelle infrastructure payante.
- Ne pas transmettre de données personnelles à un service tiers; expérimenter avec des données synthétiques ou autorisées.
- Ne pas demander une nouvelle collecte Scopely, ni redemander les fichiers Unity ou Vision, qui sont hors périmètre de ce chantier.
- Conserver tous les scripts, données synthétiques, oracles, benchmarks, essais négatifs, rapports et moyens de retour arrière V1.0.

## Référence et réussite

Conserver la série V1.0 (A 1,94×, B 4,75×, C 9,01×, D 1,40×, E 8,75×) comme mesure historique. B, C et E sont tronqués; leur optimum n’est pas démontré. Les mesures Node n’équivalent pas à une qualification iPhone. La réussite V1.1 exige une progression concrète de vitesse, mémoire, qualité, profondeur, fluidité ou réutilisation, sans réduire les possibilités stratégiques pour améliorer les chronomètres.

## Priorités de travail

### P0
- Profiler séparément le véritable dynamicDiscover et toute la chaîne métier, y compris normalisation, interprétation, candidats, coûts, prérequis, simulations de roster, événements, paliers, réclamations, récompenses, classements, signatures, copies, sérialisation et rendu.
- Établir la part du temps consacrée à la préparation des données, au moteur, au transfert et à l’interface.
- Mesurer mémoire résidente, tas, buffers, allocations, RSS et mémoire retenue après GC lorsque disponibles; ne pas assimiler RSS Node à Safari.
- Comparer V3.4 et le candidat à transitions égales, puis sur budgets 1 200, 2 500, 5 000, 7 000, 10 000 et supérieurs, en gardant les données brutes.
- Mettre la recherche hors du thread principal avec un Web Worker ou équivalent; mesurer la fluidité séparément du temps de calcul.

### P1
- Représenter les états par partage structurel, identifiants compacts, TypedArrays, journal différentiel ou parent-action, en mesurant chaque approche.
- Développer calcul incrémental, index inversés, dépendances, propagation, invalidation, tables de transposition, hachage avec résolution exacte des collisions, cache borné et réutilisation.
- Formaliser les dominances, symétries, permutations commutatives, bornes et élagages. Construire des contre-exemples, tests génératifs et validations contre l’oracle exhaustif.
- Comparer recherche progressive, Beam Search diversifié/adaptatif, Best-first, Branch and Bound, méthodes anytime, MCTS/LNS et portefeuilles seulement quand les résultats justifient l’essai.
- Construire Rust natif puis WASM pour les noyaux réellement coûteux; comparer JavaScript, SIMD, threads et transferts sur données identiques.
- Étudier la capitalisation locale, les warm starts, la mémoire stratégique, les caches IndexedDB/Cache API et les pré-calculs universels versionnés.

### P2
- Évaluer solveurs CP-SAT, HiGHS, SCIP, CBC, Gecode, Choco, Z3, cpsat-js et WASM; réutiliser CP-SAT existant sans répéter la formulation initiale.
- Examiner NumPy/Numba, multicœur, WebGPU/CUDA, Ray, Colab et Kaggle pour des prototypes sur données synthétiques.
- Qualifier infrastructures distantes et quotas à partir de documents officiels, distinguer notebook gratuit et service de production, mesurer latence, CPU, mémoire, orchestration, sécurité, charge et coût.
- Envisager Workers, Durable Objects, Workflows, Queues ou architectures distribuées uniquement en environnement isolé; ne pas contourner des limites en fractionnant sans qualification.
- Le calcul distant est facultatif; le moteur doit fonctionner localement et sans dépendance fragile.

## Recherche et qualité

Garder dynamique la découverte des options : une ressource obtenue peut révéler une amélioration et ouvrir de nouveaux paliers, claims et réinvestissements. Toute macro-action doit rester décomposable. Préserver coûts, six slots, états de personnages, échéances, contraintes, récompenses et coefficients métier. Pour chaque recherche, distinguer optimum démontré, meilleure solution connue, borne valide, solution FEASIBLE, recherche tronquée, branche élaguée par preuve et branche écartée heuristiquement. Un cache ou un résultat provisoire ne doit jamais être présenté comme un optimum.

Comparer à qualité égale puis à durée égale (100 ms, 500 ms, 1 s, 3 s, 5 s, 10 s, 30 s). Mesurer paliers, cascades, coûts, ressources restantes et obtenues, contraintes et profondeur; le nombre de paliers seul ne suffit pas.

## Corpus et cas de référence

Conserver A–E; ajouter graduellement des cas sur ressources rares, prérequis, exclusivités, événements simultanés, actions commutatives, investissement préparatoire et cascades. Étiqueter explicitement données synthétiques, reconstruites, historiques ou réelles autorisées. Garder la Casse d’Annihilus comme référence de cascade G21 et de réinvestissement récursif; ne pas inventer un historique personnel manquant.

Les scénarios de petite taille doivent être résolus par oracle exhaustif lorsque possible. Les cas complexes peuvent seulement démontrer une meilleure solution connue, avec limites et état de recherche explicites.

## Compatibilité mobile, persistance et reprise

Préparer des essais réels iPhone/Safari, Android/Chrome, PWA et navigateurs intégrés. Vérifier annulation, changement rapide de cible, recalculs, cache, mémoire et stabilité sur sessions prolongées. Chromium/WebKit automatisés ne remplacent pas le test physique. Une prévisualisation privée n’est possible qu’après stabilité suffisante, isolée, Access-protégée, réversible, sans données personnelles publiées ni changement de forfait.

Toute réutilisation de recherche doit valider l’état réel et invalider les dépendances aux ressources, roster, équipements, progressions, événements, récompenses, préférences et versions de règles. Un éventuel cache multi-appareils doit rester privé, séparé par identité OAuth, supprimable et strictement borné.

## Livrables, validation et reprise

Conserver code expérimental, workflows reproductibles, mesures brutes et synthèses, oracle, tests différentiels, profils CPU/mémoire, registre d’investigation, interfaces d’intégration V3.5, documentation d’exploitation et retour arrière. Les comparaisons doivent identifier ce qui est mesuré, démontré, estimé, hypothétique, non testé, bloqué ou abandonné. Ne pas fusionner la PR #326, ne pas déployer le moteur en production et garder un point de reprise exact après chaque étape.

## Consultation multi-IA

Le propriétaire indique que la consultation a produit 152 entrées regroupées en quinze familles. Le dépôt ne contient pas, à cette date, le corpus brut ou sa consolidation complète. Le registre séparé V1.1 déduplique uniquement les pistes explicites dans les instructions de chantier; il ne prétend pas reconstituer les 152 entrées manquantes.
