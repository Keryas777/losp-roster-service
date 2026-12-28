# Maddoxx — moteur de calcul V1.0

Point de reprise du laboratoire indépendant, 28 décembre 2026.

## État initial vérifié

- La PR V3.4 #325 est ouverte en brouillon sur \`work/maddoxx-v34-dynamic-planner\`, tête \`b7c9f38449dcc0b72a2e5a740511ae7f43ce9c9a\`.
- La V3.4 est le parent de ce laboratoire. La nouvelle branche \`work/maddoxx-calculation-engine-v10-20261228\` et la PR brouillon #326 restent séparées de #325.
- La version Cloudflare active a été lue directement : Worker \`losp-roster-service\`, version \`6a7beb1b-44e5-4826-b8c7-14801031d621\`, 100 %, annotée \`git:dffaa1cd392cdf31ffd72fc15de3c9dd69098abc\`. Le contrôle du manifeste de version confirme 33 bindings et l’API confirme les quatre cron existants. Aucun paramètre ni déploiement n’a été modifié.
- Les PR #261, #319, #324, #325, #739 et #804 ont été relues. Elles restent ouvertes en brouillon et ne sont pas modifiées par ce laboratoire.
- Les pièces jointes de cette conversation marquées indisponibles n’ont pas été lues. Aucun snapshot de roster ou d’inventaire réel n’est employé.

## Audit statique V3.4

Le chemin d’exécution passe par \`renderStrategyForTarget\` dans \`public/event-planner/app.js\`, puis par \`buildStrategicOptimization\` dans \`strategy-model.js\` et enfin \`optimizeDynamicStrategicPlan\` dans \`strategy-optimizer.js\`.

À chaque état extrait de la frontière, l’optimiseur appelle \`dynamicDiscover(state)\`. L’adaptateur d’application reconstruit alors les analyses des événements sélectionnés à partir du roster simulé; pour chaque événement ordinaire il rappelle \`analyzeMilestoneEvent\`, et les événements de commandement repassent par leur chaîne d’analyse. Il appelle ensuite \`buildStrategicOptimization(..., discoverOnly: true)\`, qui réextrait les leviers, réévalue leurs coûts et variantes, les prérequis, les actions groupées, les stocks et les options. C’est le candidat principal au coût de découverte répété; il reste à mesurer.

Pour chaque transition candidate, \`dynamicTransition\` copie la totalité du roster et de plusieurs collections de l’état. Le calcul de clé appelle \`dynamicRosterSignature\` (parcours complet du roster avec \`JSON.stringify\`) et sérialise/ordonne les dépenses, reçus, utilisations, conflits et réclamations. Le tri de la frontière recalcule les rangs et relit les seuils de tous les événements. Ces coûts sont multipliés par les transitions tentées. Leur part respective n’est pas encore mesurée.

La recherche utilise une frontière en largeur avec conservation des meilleurs états. L’interface fixe \`maxStates=24\`, \`maxNodes=1200\`, \`maxDepth=32\`, \`maxAlternatives=5\`. Ces limites déclarent une recherche bornée; elles ne prouvent ni exhaustivité ni optimum. L’architecture conserve une récursion réelle et doit garder cette propriété.

Les tests V3.4 rapportés par le dépôt valident 509/509 tests du planificateur et le comportement de la cascade synthétique de dix améliorations. Ils ne constituent pas une mesure de temps, de mémoire ou de capacité sur l’iPhone physique. L’exécution locale de ce tour a échoué avant l’ouverture du workspace; aucune durée n’est revendiquée sur l’appareil.

## Benchmark de référence en cours

\`benchmarks/maddoxx-v10/baseline.mjs\` appelle le moteur dynamique V3.4 sans modification des coefficients ou des limites. Il génère les scénarios A, B, C, D et E; chaque donnée est synthétique et reproductible.

- A : 1 événement, 5 améliorations, oracle statique exhaustif.
- B : 4 événements et 36 améliorations partageant des gains.
- C : 6 événements, 240 personnages et 180 améliorations.
- D : 13 améliorations en cascade, récompenses de paliers réclamables et découverte par ressource obtenue.
- E : 12 événements, 600 personnages et 650 améliorations.
- F réel : non constitué; aucune collecte Scopely n’est lancée et aucun snapshot personnel exploitable n’est disponible dans les éléments accessibles.

Le script produit les échantillons bruts, la première invocation en processus vierge, des mesures chaudes après échauffement, médiane, p95, maximum, temps total, temps dans le callback de découverte, durée de restitution synchrone, transitions, états, profondeur, améliorations découvertes et variations d’heap/RSS. Ces mesures sont celles du runner Node, pas de Safari iOS. Le p95 a neuf répétitions et sera présenté avec les échantillons, ce qui rend visible qu’il s’agit d’un estimateur à petit échantillon.

La PR #326 a un workflow isolé de benchmark. Son run de référence doit être récupéré puis contrôlé avant toute comparaison. Le résultat brut sera conservé comme artefact Actions, et une copie de synthèse sera ajoutée au dossier du laboratoire. Le temps de première restitution de l’API synchrone est égal à la durée totale observée; les mesures de rendu et de blocage navigateur restent à instrumenter.

## Représentation combinatoire à tester

Une formulation CP-SAT / MIP temporelle est plausible pour les upgrades à usage unique et un horizon fini. Des variables de décision par action et par étape peuvent représenter les choix, prérequis, budgets de ressources, événements et réclamations. Des contraintes de bilan cumulatif garantiraient qu’une récompense ne finance une action qu’après avoir été acquise et réclamée. Une séquence d’optimisations lexicographiques préserverait l’ordre stratégique au lieu de remplacer les coefficients par une somme arbitraire.

Le risque est l’explosion du nombre de variables et la perte d’actions qui émergent seulement d’une analyse du roster simulé. Le prototype devra construire l’univers complet de candidats dérivables du référentiel, et tester les dépendances/actions conditionnelles. Une borne de recherche ou un horizon ne sera jamais décrit comme une preuve d’optimalité.

Prototypes retenus pour qualification :
1. Référence JavaScript V3.4, puis cache d’index et mutations différentielles sans réduire les transitions accessibles.
2. CP-SAT time-expanded sur scénarios A/B/D, comparé à l’oracle exhaustif; OR-Tools CP-SAT est prioritaire pour les contraintes entières.
3. HiGHS comme comparaison MIP pour les parties linéarisables; SCIP pour une vérification complémentaire de licence et de qualité, sans en faire une dépendance web.
4. NumPy/Numba et Rust natif comme essais de noyaux d’évaluation uniquement si le profil confirme une charge numérique compacte.
5. Web Worker comme comparaison de fluidité distincte du temps de calcul. Rust/WASM après mesure du noyau natif et du coût de transfert.
6. WebGPU/CUDA seulement si un sous-problème dense et massivement parallèle apparaît. Le parcours de graphe dépendant de l’état, ses branches et ses objets JS ne justifient pas encore un GPU.
7. Ray/Colab/Kaggle pour expérimentations synthétiques reproductibles seulement; aucune donnée personnelle et aucune dépendance de production.

La qualité sera d’abord comparée à temps de calcul suffisant contre les mêmes cas et l’oracle A. Puis, à durée égale, seront comparés tiers atteints, amélioration de cascade, ressources et contraintes. Une vitesse d’affichage en cache restera distincte du temps de calcul.

## Contraintes économiques et opérationnelles

Les prototypes doivent rester dans GitHub Actions public, les environnements éphémères gratuits documentés, ou l’exécution locale autorisée. Un notebook Colab/Kaggle n’est pas une infrastructure de production ni un quota garanti. Aucun achat, abonnement, forfait modifié ou service cloud de calcul n’est autorisé. Aucun calcul personnel ne doit partir vers un fournisseur tiers.

Cloudflare Workers Free est inadapté à une recherche longue en requête synchrone : le tarif public annonce 10 ms de CPU par requête et le Worker de production a déjà connu des dépassements CPU. Aucune charge de benchmark Maddoxx ne doit être envoyée au Worker de production. Une éventuelle expérimentation distante devra être isolée, synthétique et sans dépense.

## Prochaines étapes

1. Vérifier la réussite et récupérer l’artefact brut de référence.
2. Corriger le banc si ses scénarios, son oracle, la mesure mémoire ou la collecte d’artefacts ne passent pas.
3. Instrumenter les phases internes sans coût lorsqu’elles sont désactivées et mesurer l’analyse réelle d’événements/rendu dans les navigateurs.
4. Construire le prototype CP-SAT avec oracle exhaustif A; vérifier la cascade D avec réclamation avant réinvestissement.
5. Ajouter des variantes d’algorithmes avec les mêmes budgets de temps et de qualité.
6. Prototyper les accélérations compilées ou parallèles uniquement sur les opérations dont le profil montre qu’elles dominent.
7. Produire une candidate compatible avec les interfaces de Maddoxx V3.5, sans fusion ni publication en production.
8. Réévaluer l’accès au workspace; la validation d’un iPhone physique restera une mesure distincte.

## Limites au point de reprise

Aucun résultat de benchmark ne peut être repris comme terminé avant l’artefact. Aucun snapshot personnel n’a été utilisé. L’analyse des architectures externes est documentaire à ce stade. Aucune optimisation n’est encore intégrée. Le moteur de production est inchangé.
