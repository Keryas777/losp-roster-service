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

Le premier workflow qui exécutait A–E dans un seul processus d’Actions n’a fourni aucun artefact avant sa longue exécution. Il a été remplacé par une matrice de cinq jobs séparés pour que le cas E ne masque pas A–D. Chaque scénario garde les limites V3.4; le pilote utilise trois répétitions chaudes et un échauffement, avec médiane, p95 (estimateur à trois valeurs) et maximum, plus les échantillons bruts. Le run précédent ne constitue pas un résultat de performance.

## Résultats de référence V3.4 — mesures synthétiques

Le run GitHub Actions [52377643314](https://github.com/Keryas777/losp-roster-service/actions/runs/52377643314) a exécuté le banc sur un runner GitHub, avec Node 22, un échauffement et trois répétitions chaudes par scénario. Les valeurs sont des mesures du moteur seul et des données synthétiques; elles n’incluent ni chargement de l’application, ni préparation complète des événements par l’interface, ni rendu DOM, ni mesure sur iPhone.

| Scénario | Première exécution (ms) | Médiane chaude (ms) | p95 observé (ms) | Transitions | États explorés | Profondeur | Paliers atteints | Conclusion |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| A | 24,865 | 5,147 | 5,679 | 80 | 32 | 6 | 4 | Oracle exhaustif concordant |
| B | 585,061 | 274,273 | 276,485 | 656 | 657 | 32 | 40 | Recherche tronquée, profondeur maximale atteinte |
| C | 3 448,308 | 3 491,252 | 3 495,894 | 1 200 | 1 201 | 7 | 21 | Recherche tronquée à la limite de 1 200 transitions |
| D | 325,499 | 1,736 | 2,084 | 25 | 26 | 26 | 13 | Cascade de 13 améliorations complète |

Le p95 est calculé sur seulement trois échantillons chauds et correspond ici à une valeur observée, pas à une estimation de queue robuste. Les valeurs maximales chaudes sont respectivement A 5,679 ms, B 276,485 ms, C 3 495,894 ms et D 2,084 ms. Le scénario E n’a produit aucun résultat : son job a été interrompu après environ 20 minutes, avant la création de l’artefact. Cette interruption signale un cas extrême coûteux pour le banc, pas un temps de calcul exploitable.

Ces premières mesures confirment un contraste entre les scénarios : les cascades profondes mais peu ramifiées sont très rapides, tandis que le scénario C atteint la limite de transitions en environ 3,5 s sur le runner. Elles ne démontrent ni le temps sur mobile ni la qualité exhaustive des scénarios B/C. Les profils internes plus fins et les temps de préparation/rendu restent à ajouter.

Correction de protocole : dans la première version du banc, une recherche exhaustive de référence s’exécutait après le chronométrage dynamique pour B, C et E. Elle n’était pas incluse dans les millisecondes publiées, mais elle pouvait retarder ou empêcher l’artefact. Le banc conserve désormais l’oracle exhaustif uniquement pour A, où l’espace est petit. L’interruption du job E de référence ne permet donc pas de séparer le temps du moteur dynamique de celui de l’ancien oracle et ne fournit toujours aucun temps E exploitable.


## Comparatif V3.4 / JavaScript candidat — exécution appariée

Run GitHub Actions [52383768240](https://github.com/Keryas777/losp-roster-service/actions/runs/52383768240), exécuté le 28 décembre 2026 avec Node 22 sur des runners GitHub. Les deux variantes utilisent le même script, les mêmes jeux synthétiques, les mêmes paramètres et trois répétitions chaudes après un échauffement. La référence restaure le fichier d’optimiseur du commit V3.4 `251c6e1dff15b03a9589f6d97adc32d10f7b40fe`; le candidat est au commit `0cecc4a350f2cb772443ea942b3a04eaf3f34565`.

| Scénario | Première invocation V3.4 / candidat (ms) | Médiane chaude V3.4 / candidat (ms) | Facteur chaud | P95 observé V3.4 / candidat (ms) | Transitions | États | Profondeur | Paliers | Recherche |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| A | 153,762 / 19,860 | 5,349 / 1,946 | 2,75× | 12,333 / 2,768 | 80 | 32 | 6 | 4 | Complète, oracle identique |
| B | 243,515 / 74,952 | 185,412 / 43,566 | 4,26× | 189,242 / 61,648 | 656 | 657 | 32 | 40 | Tronquée, mêmes limites et résultat |
| C | 3 676,671 / 823,254 | 3 610,019 / 567,196 | 6,36× | 3 627,426 / 575,054 | 1 200 | 1 201 | 7 | 21 | Tronquée à 1 200 transitions |
| D | 14,376 / 22,099 | 1,367 / 2,036 | 0,67× | 1,609 / 2,882 | 25 | 26 | 26 | 13 | Complète, 13 améliorations et 12 réclamations |
| E | 24 042,048 / 2 553,218 | 23 424,938 / 2 470,384 | 9,48× | 24 020,591 / 2 526,038 | 1 200 | 1 201 | 2 | 6 | Tronquée à 1 200 transitions |

Le facteur est le quotient des médianes chaudes V3.4/candidat. La première invocation est le premier appel de l’optimiseur dans un processus Node vierge, après chargement du module; le coût de lancement du processus est disponible séparément dans le JSON brut. Le p95 repose sur trois valeurs et correspond à l’observation maximale, pas à une estimation statistique robuste. Les temps sont ceux de la recherche synchrone seule dans Node; ils excluent le chargement de la web-app, l’analyse complète des événements par le callback réel, le rendu DOM et le réseau. Le premier résultat exploitable arrive donc au terme de cette recherche synchrone; aucun résultat progressif n’est encore produit. Ce ne sont pas des mesures iPhone.

Le candidat préserve ici le nombre de transitions, d’états, la profondeur et les paliers obtenus; il ne réduit pas les limites ni la recherche. Il accélère davantage les scénarios larges (C/E). La cascade D, petite et profonde, ralentit de 0,67 ms; ce surcoût absolu inférieur à une milliseconde signale que le cache n’aide pas chaque forme de recherche. L’E passe de 23,42 s à 2,47 s, soit 9,48× dans ce scénario synthétique, proche de l’objectif d’un ordre de grandeur mais encore en dessous. Aucun facteur n’est extrapolé à un roster réel ou à un téléphone.

Les artefacts JSON bruts du run sont attachés à la page Actions ci-dessus et expirent le 11 janvier 2027. Les scripts restent dans la PR; les valeurs du tableau constituent l’archive durable de synthèse. Le banc mesure déjà des deltas d’heap et de RSS par invocation dans le JSON, mais cette synthèse n’en extrait pas encore les nombres. Le pic mémoire et la consommation sur Safari iOS restent à qualifier.

## Prototype CP-SAT — résultats et limite de modélisation

Dans le même run, le prototype time-expanded OR-Tools CP-SAT tourne avec quatre workers et une limite de dix secondes par résolution. Les durées ci-dessous incluent la construction du modèle et la résolution, mais pas le démarrage du processus Python.

| Scénario | Médiane CP-SAT (ms) | P95 observé (ms) | Résultat et qualité |
|---|---:|---:|---|
| A | 25,504 | 25,683 | `OPTIMAL`, 4 paliers; concorde avec l’oracle |
| B | 10 110,306 | 10 112,673 | `FEASIBLE`, 40 paliers, sans preuve d’optimalité |
| D | 284,429 | 289,032 | `OPTIMAL`, 13 améliorations, 12 réclamations et 25 étapes; cascade attendue concordante |

Sur A et D, de qualité identique, le CP-SAT est respectivement environ 13× et 140× plus lent que le candidat JavaScript. Sur B, il trouve 40 paliers, mais atteint la limite de résolution en `FEASIBLE`; le JavaScript candidat a aussi 40 paliers en environ 44 ms, avec sa propre limite d’exploration. Le prototype représente des actions et claims connus à l’avance sur 32 créneaux, des soldes cumulés et des récompenses conditionnelles; il ne recalcule pas l’analyse de roster réelle ni les coefficients stratégiques Maddoxx. Cette formulation n’est pas retenue comme remplacement. La modélisation pourrait encore servir d’oracle pour de petits sous-problèmes, mais le coût actuel ne justifie pas une dépendance de production.

La comparaison CP-SAT à 1 contre 4 workers n’a pas encore été faite; les chiffres ci-dessus décrivent seulement la configuration à quatre workers. Les déductions sur multicœur, Numba, Rust/WASM et GPU restent à mesurer sur un noyau identifié. Le prochain gain attendu est d’éviter de recalculer la même analyse universelle des objectifs/personnages et de réduire les coûts de découverte réellement observés dans `dynamicDiscover`, tout en gardant les nouveaux candidats accessibles après une récompense.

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

## Complément d’investigation combinatoire et haute performance

L’architecture visée est une recherche sur un graphe d’états où chaque transition consomme des ressources, modifie le roster simulé, change les points d’événements, déclenche éventuellement un palier puis peut autoriser une réclamation. Les gains sont donc conditionnels et temporels. La première formulation CP-SAT du laboratoire encode un horizon discret, une action par créneau, l’usage unique d’une action, les paliers, les réclamations et des bilans cumulés de ressources. Elle compare A à un oracle exhaustif et D à une chaîne de treize améliorations. Elle reste volontairement un modèle de qualification : elle ne remplace pas encore le calcul réel des leviers du roster ni l’évaluation stratégique du moteur.

| Famille | Type d’accélération | Pertinence Maddoxx à vérifier |
|---|---|---|
| CP-SAT (OR-Tools) | Algorithme de contraintes + parallélisme interne | Candidat prioritaire pour budgets discrets, actions incompatibles, paliers et réclamations. Le modèle temporel peut exploser en variables; il faut montrer l’équivalence de la qualité, pas seulement la vitesse. |
| HiGHS / SCIP | Recherche MIP et formulation mathématique | Comparaison utile si les transitions peuvent être linéarisées. MIP ne supprime pas le besoin de représenter les prérequis dynamiques; une formulation plus petite peut gagner, une formulation large peut perdre face à la recherche spécialisée. |
| NumPy / Numba | Compilation JIT et calcul numérique en tableaux | À tester uniquement pour les scores, coûts ou signatures numériques identifiés au profil. La traversée d’objets et la découverte branchée ne devient pas vectorisable par défaut. |
| Rust natif | Compilation, types compacts, structures et parallélisme CPU | Candidat à un noyau de transition ou d’indexation si la mesure montre que les allocations/objets JS dominent. Le coût de conversion des données reste à compter. |
| Rust/WASM | Compilation exécutée localement dans le navigateur | Protège la confidentialité et évite le réseau; à comparer avec JS optimisé pour l’initialisation, la taille et les échanges. Le threading WASM dépend des primitives navigateur et de l’isolation de contexte. |
| Web Worker | Déplacement de thread | Mesure la fluidité et l’annulation séparément. N’est pas, seul, une accélération du temps total de recherche. |
| CPU multicœur | Parallélisation de sous-arbres ou recherche en portefeuille | Peut explorer plusieurs branches; déduplication, synchronisation, mémoire et reproductibilité peuvent coûter plus que le calcul sur un scénario modeste. |
| CUDA / WebGPU | Accélération matérielle | Faible adéquation présumée à une recherche irrégulière et conditionnelle. À retenir uniquement si le profil trouve une étape dense et répétée, et après mesure des transferts et du temps de démarrage. |
| Ray | Calcul distribué Python | Sert à orchestrer plusieurs nœuds déjà disponibles. Sans infrastructure persistante gratuite et autorisée, ce n’est pas une cible de production à 0 €. |
| Colab / Kaggle | Exécution distante d’expériences | Utilisables pour données synthétiques, profils et prototypes. Disponibilité, durée et ressources varient; ce ne sont pas des contrats de service ni des backends Maddoxx. |

Les mesures doivent séparer : réduction algorithmique du nombre d’états; compilation du même algorithme; parallélisation du même travail; déplacement du travail; pré-calcul universel; cache personnalisé. Le temps comparatif doit inclure, selon le cas, initialisation, conversion, transfert réseau, attente, calcul et restitution. Les scénarios A/B/D servent à contrôler la qualité; l’exploration additionnelle se compare ensuite au même budget chronométrique. Un statut CP-SAT « FEASIBLE » sous limite de temps n’est pas une preuve d’optimum.

Références opérationnelles à revalider au moment d’une expérimentation : [OR-Tools CP-SAT](https://developers.google.com/optimization/cp/cp_solver), [HiGHS](https://highs.dev/), [SCIP](https://www.scipopt.org/), [Numba](https://numba.readthedocs.io/en/stable/user/5minguide.html), [Rust/WASM](https://doc.rust-lang.org/rustc/platform-support/wasm32-unknown-unknown.html), [Ray](https://docs.ray.io/), [Colab FAQ](https://research.google.com/colaboratory/faq.html), [Kaggle Notebooks](https://www.kaggle.com/docs/notebooks).

Aucun script de cette étape n’envoie des données personnelles à Colab, Kaggle, Ray ou un service tiers. Les environnements gratuits restent des environnements d’essai, avec quotas variables. Le calcul distant personnalisé ne devient une option qu’après vérification distincte des quotas applicables, de la sécurité, de l’isolation par utilisateur et des dépenses possibles. Les calculs Maddoxx ne sont pas exécutés sur le Worker LoSP de production.

## Limites au point de reprise

Aucun résultat de benchmark ne peut être repris comme terminé avant l’artefact. Aucun snapshot personnel n’a été utilisé. L’analyse des architectures externes est documentaire à ce stade. Aucune optimisation n’est encore intégrée. Le moteur de production est inchangé.
