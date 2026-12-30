# Maddoxx — moteur de calcul V1.1 : rapport cumulatif

Les mesures V1.0 ci-dessous restent une référence historique. Point de reprise actualisé le 29 décembre 2026.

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

## Benchmark reproductible — protocole et résultats

Les scénarios A–E sont synthétiques et reproductibles. Aucun scénario F réel n’est disponible dans les éléments accessibles et aucune collecte Scopely n’a été déclenchée.

- A : 1 événement, 5 améliorations, oracle exhaustif sur le petit espace.
- B : 4 événements, 36 améliorations et gains mutualisés.
- C : 6 événements, 240 personnages, 180 améliorations.
- D : 13 améliorations en cascade, récompenses de palier réclamées puis réinvesties.
- E : 12 événements, 600 personnages, 650 améliorations.
- Les limites V3.4 restent identiques : 24 états, 1 200 transitions, profondeur 32, 5 alternatives.

Le run séquentiel [52385890855](https://github.com/Keryas777/losp-roster-service/actions/runs/52385890855) a comparé V3.4 au candidat sur un runner Node 22 unique, V3.4 puis candidat pour chaque scénario, avec un échauffement et neuf mesures chaudes. Le V3.4 vient du commit 251c6e1dff15b03a9589f6d97adc32d10f7b40fe; le candidat est au commit 811e4b00ce69975548050578a6cac047ea9516b5. Les valeurs sont des mesures du moteur seul, hors préparation complète des événements par Maddoxx, DOM et réseau.

| Cas | Premier calcul V3.4 / candidat (ms) | Médiane chaude V3.4 / candidat (ms) | Accélération médiane | p95 observé V3.4 / candidat (ms) | Transitions / états | Profondeur / paliers |
|---|---:|---:|---:|---:|---:|---:|
| A | 28,536 / 15,812 | 5,398 / 2,777 | 1,94× | 6,952 / 3,657 | 80 / 32 | 6 / 4 |
| B | 442,820 / 120,109 | 340,288 / 71,670 | 4,75× | 352,121 / 93,513 | 656 / 657 | 32 / 40 |
| C | 7 065,685 / 825,437 | 6 750,973 / 749,629 | 9,01× | 6 860,967 / 778,918 | 1 200 / 1 201 | 7 / 21 |
| D | 15,161 / 14,146 | 2,354 / 1,683 | 1,40× | 3,557 / 2,841 | 25 / 26 | 26 / 13 |
| E | 22 967,588 / 2 722,794 | 22 656,823 / 2 588,948 | 8,75× | 22 814,088 / 2 682,730 | 1 200 / 1 201 | 2 / 6 |

Les états, transitions, profondeur et paliers sont identiques entre variantes dans chaque scénario. A et D terminent leur recherche; B, C et E sont tronqués par les limites existantes. A reste concordant avec l’oracle exhaustif. La première mesure est un seul calcul dans un processus vierge; elle n’est pas une médiane à froid. Le p95 utilise neuf échantillons et, avec la convention percentile du script, correspond au maximum observé. Les mesures précédentes à trois répétitions, notamment le run 52383768240, sont préliminaires et remplacées par cette comparaison séquentielle.

Les transitions par seconde passent respectivement de 14 821 à 28 803 en A, 1 928 à 9 153 en B, 178 à 1 601 en C, 10 621 à 14 854 en D et 53 à 464 en E. Pour ce banc synthétique, les premiers résultats arrivent à la fin de la recherche synchrone; le banc ne produit pas encore de résultat progressif. E reste à 2,59 s chaud, et aucune valeur n’est extrapolée à Safari ou à un roster réel.

### Où part le temps

Le chronométrage additionnel du callback de découverte synthétique donne une médiane d’environ 0,03 à 0,13 ms par recherche, contre 1,7 ms à 22,7 s de temps total V3.4 selon le scénario. Le coût dominant de ces scénarios contrôlés se trouve donc dans le parcours, la sérialisation, le classement et la comparaison des états, pas dans leur filtre synthétique de candidats. Ce callback n’est pas l’adaptateur réel Maddoxx : la reconstruction par analyzeMilestoneEvent, l’interprétation des objectifs et la préparation complète des événements restent à profiler dans l’application. Ce résultat exclut une conclusion prématurée selon laquelle le coût réel de dynamicDiscover serait nul.

### Candidate JavaScript optimisée

La branche applique une copie différée du roster : les états frères partagent le tableau immuable et seule la ligne du personnage modifié est copiée. Des caches WeakMap réutilisent les signatures de roster, les clés d’état et les rangs pendant la recherche. Les coefficients, les limites, la logique de transition récursive et les critères stratégiques sont conservés. Le résultat apparié montre la même exploration observée avec une réduction de temps de 1,40× à 9,01×; ce n’est pas encore une preuve de qualité exhaustive pour B/C/E.

Mémoire, observée sur les processus froids du runner : le maximum RSS retourné par Node est respectivement A 59,9/58,8 MB, B 105,6/88,3 MB, C 217,1/185,0 MB, D 60,0/54,2 MB, E 380,4/322,5 MB (V3.4/candidat). Les deltas heap/RSS à la fin d’une invocation fluctuent fortement avec le ramasse-miettes; ils ne sont pas un pic mémoire. Mesure sur Safari iOS et Android à faire.

Les résultats bruts sont l’artefact maddoxx-v10-matched-js-serial du run ci-dessus, avec rétention de quatorze jours, jusqu’au 11 janvier 2027. Le tableau est la synthèse durable. Le run de référence initial 52377643314 et l’essai apparié à trois répétitions sont conservés dans l’historique Git, mais ne servent plus aux conclusions principales.

## Prototype CP-SAT — comparaison un worker / quatre workers

Le job CP-SAT du run [52385890855](https://github.com/Keryas777/losp-roster-service/actions/runs/52385890855) installe OR-Tools 9.14.6206 et compare 1 à 4 workers. Il utilise un horizon discret de 32 créneaux, des actions connues à l’avance, leurs usages, prérequis, claims et bilans cumulés de ressources. Les durées incluent construction du modèle et résolution, hors démarrage du processus Python.

| Scénario | 1 worker médiane / p95 (ms) | 4 workers médiane / p95 (ms) | Statut | Résultat observé |
|---|---:|---:|---|---|
| A | 23,349 / 23,392 | 25,820 / 25,950 | OPTIMAL dans les deux cas | 4 paliers; concorde avec l’oracle |
| B | 10 106,011 / 10 107,825 | 10 134,365 / 10 210,265 | FEASIBLE dans les deux cas | 40 paliers; aucune preuve d’optimalité |
| D | 285,636 / 288,462 | 287,001 / 291,567 | OPTIMAL dans les deux cas | Cascade attendue de 13 améliorations et 12 réclamations |

Quatre workers n’apportent pas d’accélération mesurable sur ces cas et sont légèrement plus lents. A et D concordent avec leurs références de qualité. B atteint le même nombre de paliers que le candidat JavaScript, mais le solveur s’arrête à la limite de dix secondes; ses séquences comportent un nombre d’actions différent entre les configurations. Ce n’est donc pas une comparaison de qualité complète. Le candidat JavaScript termine B en 71,670 ms sur le même runner avec les limites de V3.4. CP-SAT n’est pas retenu comme remplacement du moteur dans cette formulation. Il pourra rester un oracle de petits sous-problèmes si un besoin distinct apparaît.

Ce prototype n’actualise pas l’analyse de roster Maddoxx à chaque action, n’explore pas les actions qui deviennent découvrables à partir des états simulés et ne conserve pas encore les coefficients stratégiques dans leur sémantique complète. Un modèle à horizon fixe peut coder les flux de ressources, mais risque de perdre la dynamique ou d’exploser en variables. Il ne valide donc pas la récursion réelle complète.

## Tests et état de livraison

- Tests ciblés du planificateur : 510/510 réussis, y compris le test d’isolation des branches copy-on-write.
- Parcours Chromium et WebKit : workflow réussi.
- Validation de fiabilité des collectes : workflow réussi, sans nouvelle collecte.
- Suite générale des tests Worker/OAuth : 1 300/1 305, les mêmes cinq échecs historiques; aucune nouvelle famille d’échec identifiée. Ces échecs concernent les tests 737, 738, 739, 756 et 757, hors moteur Maddoxx.
- PR #326 reste ouverte en brouillon. Aucune fusion, aucun déploiement, aucune modification du Worker et aucune prévisualisation privée.
- Le moteur a été testé sur runner Node avec données synthétiques, pas physiquement sur iPhone.
- Les profils de préparation d’événements réelle, de rendu, d’annulation, de Web Worker, de Rust/WASM, HiGHS/SCIP, Numba, GPU et de calcul distant restent à réaliser. La comparaison CP-SAT constitue à ce stade le seul prototype combinatoire alternatif mesuré.

## Capacité d’exploration avec budget élargi

Le run séquentiel [52388043230](https://github.com/Keryas777/losp-roster-service/actions/runs/52388043230) a exécuté le scénario E à 10 000 transitions maximum après la paire V3.4/candidat par défaut. Même runner Node 22, une première invocation isolée et neuf mesures chaudes :

| Variante E | Médiane chaude | p95 observé | Transitions | Profondeur | Paliers | Pic RSS Node observé |
|---|---:|---:|---:|---:|---:|---:|
| V3.4, limite 1 200 | 21 527 ms | 22 366 ms | 1 200 | 2 | 6 | 377 MB |
| Candidate, limite 10 000 | 30 866 ms | 31 619 ms | 10 000 | 16 | 48 | 1 877 MB |

La limite plus haute a exploré 8,33 fois plus de transitions et atteint huit fois le nombre de paliers simulés, mais son temps est 1,43 fois supérieur au V3.4 par défaut et le pic RSS mesuré est proche de 1,88 Go. Ce budget n’est donc pas une configuration mobile qualifiée et ne satisfait pas à lui seul la comparaison à temps égal.

Un run séparé [52390328919](https://github.com/Keryas777/losp-roster-service/actions/runs/52390328919) a mesuré la candidate à 7 000 transitions avec trois mesures chaudes et un échauffement : médiane 14 801 ms, maximum/p95 observé 15 513 ms, 7 000 transitions, profondeur 11, 33 paliers, pic RSS Node 1 340 MB. Comparé au V3.4 par défaut, ce run a terminé 31 % plus vite tout en explorant 5,83 fois plus de transitions et atteignant 5,5 fois plus de paliers. Cela démontre une capacité supplémentaire sur ce cas synthétique, à une durée plus courte; ce n’est pas encore une égalité de temps exacte et la mémoire est élevée.

Les scénarios E mesurent des résultats synthétiques, pas une utilité stratégique réelle. Le compteur « paliers » correspond au résultat du banc sur ses 12 événements. B/C/E et ces deux budgets restent tronqués, sans preuve d’optimum. Les p95 avec neuf et trois échantillons sont respectivement leurs maxima selon la convention du script. Les artefacts bruts de ces deux runs expirent le 11 janvier 2027; leurs synthèses sont archivées ici.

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

1. Instrumenter par phase le véritable callback d’analyse d’événements dans l’application et mesurer préparation, calcul et rendu séparément.
2. Tester la candidate sur des snapshots autorisés déjà présents, sans nouvelle collecte; à défaut, conserver une cascade synthétique explicitement identifiée.
3. Calibrer une limite candidate au temps V3.4 sur E; la mesure 7 000 est plus rapide mais l’égalité exacte et la consommation mémoire acceptable restent à établir. Comparer ensuite la qualité à budget de temps identique et garder l’oracle exhaustif pour les petits cas.
4. Prototyper Rust natif puis WASM uniquement si un noyau identifié reste dominant; compter conversion, initialisation, taille et transfert.
5. Mesurer Web Worker pour fluidité/annulation, séparément de l’accélération réelle; qualifier ensuite mobile réel.
6. Poursuivre les essais isolés de pré-calcul universel et de réutilisation de résultats par palier, sans données personnelles vers un tiers.
7. Préparer une prévisualisation privée uniquement après qualification convaincante et sans toucher à la production.
8. Maintenir la PR #326 en brouillon et consigner les essais négatifs et limites.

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

La candidate JavaScript est intégrée à la branche de laboratoire et mesure jusqu’à 9,01× sur C, sans changer les résultats observés ni les limites. Cela reste une mesure synthétique sur Node, pas une accélération démontrée sur le téléphone. La qualité exhaustive n’est établie que sur A; B/C/E sont tronqués. Le prototype CP-SAT est plus lent et n’explore pas la découverte de candidats dynamique. L’analyse réelle des événements, le rendu, la consommation mobile, les autres architectures compilées et le cas personnel F restent à qualifier. Aucune donnée personnelle n’a été utilisée et le moteur de production n’a pas été modifié. Les artefacts bruts Actions expirent le 11 janvier 2027; les synthèses et scripts restent archivés dans cette branche.


## Point de reprise V1.1 — 29 décembre 2026

### État vérifié

La PR #326 reste ouverte en brouillon, base work/maddoxx-v34-dynamic-planner, tête work/maddoxx-calculation-engine-v10-20261228. La candidate expérimentale a été modifiée uniquement dans cette branche. Les tests planificateur et navigateur ont été relancés. Pas de fusion ni déploiement du moteur.

Contrôle Cloudflare en lecture seule : l’actif est désormais Worker V415, version 54cb7903-438a-4343-a527-97712b20c436, déployée le 28 décembre 2026 à 20:11 UTC depuis le commit documentaire V3.5 e953edb858cd4bd3c11ff654c0001512a9fd1e7b. Le hash de script Cloudflare est identique à V414 (c8ea48…90655), avec 33 bindings et les mêmes quatre crons. Cette publication indépendante n’a pas été effectuée par le chantier moteur; aucune requête d’écriture Cloudflare n’a été envoyée ici.

### Candidate mémoire

Commit V1.1 fda102ac9d40451e0be615908e827a1bcb36fd1e : reconstruction des chemins via parent + dernière action, partage de l’inventaire initial immuable, copies superficielles des claims en attente, ids Uint32 internés pour les lignes de roster, hachage compact utilisé uniquement comme bucket et égalité exacte vérifiée dans le bucket, conservation incrémentale des cinq meilleurs résultats distincts au lieu de tous les résultats terminés.

### Nouveau run apparié

Run GitHub Actions 52409355192, Node 22, synthétique. Les compteurs de transitions, états, profondeur, paliers et complétude restent identiques entre V3.4 et candidate pour chaque paire. Les temps chauds ci-dessous viennent de cette exécution précise; ils ne remplacent pas les valeurs historiques V1.0.

| Cas | V3.4 médiane | Candidate V1.1 médiane | Facteur | Transitions, profondeur, paliers |
|---|---:|---:|---:|---|
| A | 2,649 ms | 1,600 ms | 1,66× | 80; 6; 4 |
| B | 180,486 ms | 42,858 ms | 4,21× | 656; 32; 40 |
| C | 3 487,318 ms | 331,641 ms | 10,51× | 1 200; 7; 21 |
| D | 1,290 ms | 0,758 ms | 1,70× | 25; 26; 13 |
| E | 11 638,695 ms | 846,020 ms | 13,76× | 1 200; 2; 6 |

B, C et E restent tronqués. Leur optimum n’est pas démontré. Les valeurs sont une mesure Node synthétique sur le runner du run, pas sur appareil physique. p95 observé : A 3,448/2,328 ms, B 195,928/56,944 ms, C 3 545,676/354,170 ms, D 1,695/2,175 ms, E 11 892,384/922,579 ms (V3.4/candidate); neuf répétitions, le p95 par convention du script est le maximum.

À 10 000 transitions, le même run a mesuré la candidate à 7 671,251 ms médiane, 7 942,812 ms p95, profondeur 16, 48 paliers et pic RSS de processus froid de 719 384 576 octets. L’essai V1.0 de 10 000 transitions indiquait 30 866 ms et 1,877 Go RSS. Les deux valeurs sont inter-runs et non le même processus physique; à titre de comparaison historique seulement, la candidate V1.1 est environ 4,0× plus rapide et son pic RSS est environ 61,7 % plus bas. Même ainsi, 719 MB de RSS Node ne qualifie pas un smartphone.

### Validations du commit fda102a

- Event planner tests : 510/510 tests réussis, plus un contrôle différentiel réussi.
- Chromium et WebKit : workflows réussis.
- Fiabilité des collectes : workflow réussi, aucune collecte déclenchée.
- Worker/OAuth : 1 301/1 306; mêmes cinq tests historiques DD9/budgets (tests 738, 739, 740, 757 et 758 dans ce run). Pas de nouvelle famille reliée à Maddoxx.
- Exactitude différentielle complète des cinq stratégies et mesures post-GC : script/workflow ajoutés dans le prochain commit de qualification; non encore exécutés.
- Profilage du véritable callback dynamicDiscover et qualification physique iPhone : non réalisés.


### Comparaison différentielle exacte

Le workflow V1.1 exact quality du run 52411478916 a comparé les cinq stratégies complètes de V3.4 et de la candidate pour A, B, C, D et E. Les empreintes SHA-256 de la projection complète (étapes, choix, coûts, récompenses, roster restant, inventaire, claims et résultats d’événements) sont identiques dans les cinq cas. Le résultat confirme la conservation des recommandations pour ces scénarios aux limites comparées; il ne démontre pas l’optimum des cas tronqués B, C et E.

### Balayage mémoire post-GC

Le workflow V1.1 a mesuré E à 1 200, 2 500, 5 000, 7 000 et 10 000 transitions, un échauffement et trois mesures chaudes. Les snapshots retenus sont pris après un GC forcé dans Node 22. Le RSS ci-dessous est le pic du processus froid isolé pour chaque budget; le tas et buffers retenus sont la médiane des snapshots post-GC des répétitions. Les run times sont ceux de ce sweep et ne remplacent pas les runs appariés.

| Budget | Médiane / p95 chaud | Profondeur / paliers | Pic RSS Node froid | Tas JS post-GC | External post-GC | ArrayBuffers post-GC |
|---:|---:|---:|---:|---:|---:|---:|
| 1 200 | 1 672 / 1 684 ms | 2 / 6 | 311,6 MB | 5,79 MB | 4,75 MB | 2,05 MB |
| 2 500 | 3 512 / 3 582 ms | 4 / 12 | 533,9 MB | 5,82 MB | 7,63 MB | 5,17 MB |
| 5 000 | 7 139 / 7 182 ms | 8 / 24 | 750,4 MB | 5,84 MB | 13,15 MB | 10,37 MB |
| 7 000 | 10 091 / 10 120 ms | 11 / 33 | 761,1 MB | 5,88 MB | 17,59 MB | 14,77 MB |
| 10 000 | 14 468 / 14 581 ms | 16 / 48 | 723,1 MB | 5,91 MB | 24,19 MB | 21,17 MB |

Les pics RSS ne sont pas monotones entre ces exécutions. Le tas retenu varie peu, tandis que les compteurs externes et ArrayBuffers retenus augmentent avec le budget. La signification exacte de cette rétention ArrayBuffer après un seul GC forcé reste à isoler; une seconde passe avec fenêtre d’événements/GC et plusieurs processus froids est nécessaire avant d’attribuer cette mémoire à une structure précise. La mémoire reste trop élevée pour une validation mobile, et RSS Node n’est pas assimilé à Safari.

### Série appariée répétée et bruit inter-run

Le benchmark apparié relancé sur le commit 0c487e206296a96ffa215423e4f0eef35787c79e a terminé avec succès (run 52411478910). Les résultats de cette deuxième série sont conservés séparément :

| Cas | V3.4 médiane | Candidate V1.1 médiane | Facteur | Transitions, profondeur, paliers |
|---|---:|---:|---:|---|
| A | 4,526 ms | 3,092 ms | 1,46× | 80; 6; 4 |
| B | 323,557 ms | 70,538 ms | 4,59× | 656; 32; 40 |
| C | 6 326,872 ms | 625,084 ms | 10,12× | 1 200; 7; 21 |
| D | 2,183 ms | 1,419 ms | 1,54× | 25; 26; 13 |
| E | 21 538,153 ms | 1 654,025 ms | 13,02× | 1 200; 2; 6 |

Les médianes de E varient fortement entre les deux séries V1.1 (0,846 s puis 1,654 s), alors que les facteurs appariés restent proches (13,76× puis 13,02×). Les rapports exacts et les runs bruts doivent donc être conservés; aucun chiffre isolé ne constitue une performance iPhone. À 10 000 transitions, la série répétée a mesuré 14,523 s et 734,8 MB de pic RSS; le sweep a mesuré 14,468 s et 723,1 MB. Les deux séries postérieures se confirment davantage que le premier 7,671 s observé.

La modification du script a relancé automatiquement le workflow V1.0, y compris CP-SAT, sans changement de formulation. Cette répétition n’est pas traitée comme une nouvelle expérimentation combinatoire; les résultats CP-SAT historiques restent la référence de cette formulation.

### Troisième série appariée V1.1 — profil mémoire activé

Le job JavaScript apparié du run [52413315566](https://github.com/Keryas777/losp-roster-service/actions/runs/52413315566) a terminé avec succès sur Node 22. Cette exécution a activé `--expose-gc`; les snapshots post-GC et le RSS sont donc consignés, sans profiler d’allocations actif. Les temps chauds restent des mesures du moteur synthétique seul.

| Cas | V3.4 médiane | Candidate V1.1 médiane | Facteur | p95 observé V3.4 / V1.1 | Transitions; profondeur; paliers |
|---|---:|---:|---:|---:|---|
| A | 6,311 ms | 3,045 ms | 2,07× | 10,390 / 5,742 ms | 80; 6; 4 |
| B | 352,817 ms | 95,104 ms | 3,71× | 379,435 / 108,840 ms | 656; 32; 40 |
| C | 6 880,284 ms | 668,620 ms | 10,29× | 6 926,727 / 683,593 ms | 1 200; 7; 21 |
| D | 2,387 ms | 2,083 ms | 1,15× | 3,999 / 4,656 ms | 25; 26; 13 |
| E | 23 194,707 ms | 1 687,025 ms | 13,75× | 23 375,630 / 1 731,033 ms | 1 200; 2; 6 |

Les états et sorties stratégiques restent identiques dans les paires; le workflow d’empreintes exact a aussi réussi sur A–E. Les p95 sont calculés sur neuf répétitions et correspondent au maximum observé avec la convention du script. Le run complet déclenche ensuite le workflow CP-SAT V1.0 inchangé; cette répétition ne constitue pas un nouvel essai du solveur.

Cette troisième série confirme les facteurs observés en V1.1 sur C et E (environ 10× et 13–14×) malgré des durées absolues variables entre runners. A et D sont petits cas, où le coût fixe réduit l’intérêt relatif. Ces chiffres ne qualifient ni le temps de préparation réel Maddoxx ni les performances mobiles.

La mémoire V1.1 de ce même commit est mesurée par le run indépendant [52413315624](https://github.com/Keryas777/losp-roster-service/actions/runs/52413315624), avec un échauffement et trois répétitions. Les anciennes valeurs du run 52411478916 sont conservées plus haut. La nouvelle série montre une importante variabilité de runner et ne les remplace pas :

| Budget E | Médiane / p95 chaud | Transitions; profondeur; paliers | Pic RSS froid Node | Tas après GC | External après GC | ArrayBuffers après GC |
|---:|---:|---:|---:|---:|---:|---:|
| 1 200 | 1 238 / 1 250 ms | 1 200; 2; 6 | 306,9 MB | 5,80 MB | 4,75 MB | 2,08 MB |
| 2 500 | 2 615 / 2 628 ms | 2 500; 4; 12 | 532,7 MB | 5,82 MB | 7,63 MB | 5,23 MB |
| 5 000 | 5 345 / 5 378 ms | 5 000; 8; 24 | 727,7 MB | 5,84 MB | 13,15 MB | 10,48 MB |
| 7 000 | 7 480 / 7 507 ms | 7 000; 11; 33 | 734,2 MB | 5,90 MB | 17,59 MB | 14,86 MB |
| 10 000 | 10 653 / 10 693 ms | 10 000; 16; 48 | 773,5 MB | 5,89 MB | 24,19 MB | 21,58 MB |

Dans cette série, le heap utilisé avant GC dépasse de 110 à 443 MB son niveau avant recherche, puis redescend autour de 6 MB après GC. Cela prouve une forte quantité d’objets temporaires non retenus à la fin; cela ne mesure pas toutes les allocations cumulées ni ne localise les constructeurs responsables. Le RSS froid croît avec le budget jusqu’à 7 000 puis augmente encore à 10 000; sa forme non linéaire et sa dépendance à l’allocateur Node interdisent d’en déduire une limite Safari. Les buffers post-GC augmentent avec l’exploration et leur rétention exacte reste à expliquer.

Le workflow de qualification complet sur ce commit a réussi : empreintes exactes A–E et sweep mémoire terminés. Les tests planificateur (510/510 + contrôle différentiel), Chromium, WebKit et fiabilité sont réussis. Le workflow Worker/OAuth reste à 1 301/1 306; ses cinq échecs sont les tests historiques 738–740 et 757–758, relatifs aux files DD9 et aux budgets, sans échec Maddoxx nouveau.

### Profilage opt-in du callback métier

Un profilage agrégé, sans contenu personnel, est ajouté à renderEmbeddedPlanning. Il s’active uniquement avec le paramètre URL maddoxxProfile=1 et conserve au plus cinquante résumés en mémoire dans window.__MADDOXX_PROFILE_RUNS__. Il distingue préparation d’entrée, analyse d’événements simulés, construction du modèle par dynamicDiscover, temps total du moteur et restitution DOM. Il enregistre seulement temps, volumes agrégés et statut tronqué; il n’écrit rien dans le stockage et n’envoie rien au réseau.

Cette instrumentation permet une mesure sur les données du navigateur existantes, sans nouvelle collecte. Elle n’a pas encore été exécutée sur un snapshot personnel ni sur iPhone. Les profils internes plus fins des coûts, prérequis, objectifs et allocations restent à ajouter si le profil broad du callback confirme que ces phases dominent.

### Allocation sampling V8 et deuxième balayage mémoire

Le workflow [52415237485](https://github.com/Keryas777/losp-roster-service/actions/runs/52415237485) a réussi les empreintes exactes, le sweep et le profil d’allocations. Le profil a été pris avec le profilage V8 échantillonné de Node 22, intervalle moyen demandé de 32 768 octets, pour E à 1 200 et 10 000 transitions. Il commence au démarrage du processus et inclut donc le chargement Node et les fixtures. Les sommes de l’arbre représentent des estimations échantillonnées, pas le total des allocations.

| Budget | Échantillons du profil | Bytes estimés dans l’arbre | Principales fonctions de l’optimiseur (bytes estimés) |
|---:|---:|---:|---|
| 1 200 | 48 | 1 601 824 | `dynamicRankCompare` 83 184; `optimizeDynamicStrategicPlan` 77 760; `dynamicPointsFor` 37 376; `dynamicTransition` 34 832; `registerSeen` 32 832 |
| 10 000 | 42 | 1 380 264 | `dynamicTransition` 111 664; `dynamicRosterRowSignature` 97 832; `optimizeDynamicStrategicPlan` 44 928; `dynamicRankCompare` 33 120; `dynamicRank` 33 088; `registerSeen` 32 832 |

Les fonctions Node de chargement des modules font aussi partie des plus grosses entrées. Avec seulement 42–48 échantillons, ce premier profil sert à cibler les fonctions à examiner; il ne permet pas de classer précisément toutes les allocations ni d’expliquer les centaines de MB de RSS temporaire. Il suggère de mesurer en priorité les clones de transition, les signatures de lignes de roster et le classement/déduplication. Les profils bruts et résumés sont conservés dans l’artefact `maddoxx-v11-allocation-profiles` du run, avec rétention de quatorze jours.

Le second balayage mémoire de ce commit (même workflow) confirme l’ordre de grandeur tout en montrant le bruit d’exécution :

| Budget E | Médiane / p95 chaud | Profondeur / paliers | RSS maximal du processus froid | Tas JS après GC | External après GC | ArrayBuffers après GC |
|---:|---:|---:|---:|---:|---:|---:|
| 1 200 | 827 / 828 ms | 2 / 6 | 311,7 MB | 5,80 MB | 4,75 MB | 2,04 MB |
| 2 500 | 1 788 / 1 860 ms | 4 / 12 | 532,9 MB | 5,82 MB | 7,63 MB | 4,92 MB |
| 5 000 | 3 613 / 3 633 ms | 8 / 24 | 742,2 MB | 5,84 MB | 13,15 MB | 10,04 MB |
| 7 000 | 5 317 / 5 329 ms | 11 / 33 | 746,3 MB | 5,91 MB | 17,59 MB | 14,75 MB |
| 10 000 | 7 255 / 7 282 ms | 16 / 48 | 761,9 MB | 5,91 MB | 24,19 MB | 21,01 MB |

Le heap delta juste après la recherche varie de 110 à 443 MB avant de revenir près de 6 MB après GC. Le pic RSS reste inférieur à la première mesure V1.0 à 10 000 transitions (1,877 GB), mais ces runs ne sont pas un test comparatif simultané sur le même runner. Ces chiffres Node n’établissent aucun seuil de mémoire iOS.

### Ablation copy-on-write — variante écartée

Le job `cow-ablation` du run [52418198340](https://github.com/Keryas777/losp-roster-service/actions/runs/52418198340) a comparé séquentiellement les commits pré-copy-on-write `67dad0b` et copy-on-write `6383d50` sur un même runner Node 22, une chauffe et trois répétitions. Les empreintes stratégiques, compteurs, profondeurs, paliers et états de troncature sont identiques aux deux budgets.

| Budget | Médiane pré-COW → COW | Facteur | p95 pré-COW → COW | RSS maximal d’un processus froid pré-COW → COW | Tas post-GC pré-COW → COW | ArrayBuffers post-GC |
|---:|---:|---:|---:|---:|---:|---:|
| 1 200 | 1 275,660 → 1 255,800 ms | 1,016× | 1 280,382 → 1 263,073 ms | 313,0 → 309,3 MB | 5,79 → 5,80 MB | 2,19 → 2,07 MB |
| 10 000 | 11 123,228 → 11 075,956 ms | 1,004× | 11 209,891 → 11 127,994 ms | 752,9 → 757,6 MB | 5,88 → 5,93 MB | 21,43 → 21,30 MB |

Les écarts de temps restent sous 2 % et le RSS n’a pas baissé de manière cohérente; les différences de heap et de buffers retenus sont petites. Le copy-on-write n’apporte donc pas de gain global démontré sur ce corpus. La version active a été remise à la candidate pré-COW dans le commit `e8a9503603413417cb4c1a297e76e86fa962391a`. Le test de branches sœurs qui vérifie roster, reçus et clés de réclamation reste dans la suite. Le workflow conserve des références fixes aux deux versions afin de pouvoir reproduire l’ablation.

### État de reprise

Tête code de reprise vérifiée : `e8a9503603413417cb4c1a297e76e86fa962391a`, sur la branche dédiée et dans la PR #326 en brouillon. La version copy-on-write a été écartée après ablation appariée; le moteur actif conserve la candidate pré-COW dont les empreintes exactes A–E concordent avec V3.4. Restent à qualifier : le profil métier réel de dynamicDiscover, la comparaison à temps égal sur davantage de cas, le Worker navigateur, Rust/WASM, le calcul distant et la recette iPhone. Prochaine étape technique : réutiliser les signatures de lignes de roster partagées quand une nouvelle liste de roster ne change qu’une ligne, puis mesurer l’impact avant toute conservation.


## Complément de reprise V1.1 — cache de signatures et architectures — 29 décembre 2026

Le registre normalisé des familles techniques, décisions, mesures, quotas et limites est archivé dans [maddoxx-calculation-engine-v11-registre-technique-20261229.md](maddoxx-calculation-engine-v11-registre-technique-20261229.md). Il exploite aussi le document de consultation « Accélérer le moteur de planification de Maddoxx » (Manus AI, 28 décembre 2026) retrouvé dans la Library. Les 152 entrées brutes annoncées n’étaient pas accessibles dans le dépôt/Library; le registre ne les reconstitue pas et ne prétend pas les représenter individuellement.

### Cache par identité des lignes de roster

Commit code `b72d6397e336f33369fd56d07cf1601d3cfb38b0`. La candidate garde une WeakMap de signature par objet de ligne de roster. Les états partageant les lignes inchangées réutilisent ces signatures lors de la construction de clés canoniques; les signatures exactes et l’égalité de l’état ne changent pas.

Ablation appariée du run [52420816435](https://github.com/Keryas777/losp-roster-service/actions/runs/52420816435), Node 22, E synthétique, une chauffe et trois répétitions:

| Budget | Avant cache | Avec cache | Gain | Empreintes complètes |
|---:|---:|---:|---:|---|
| 1 200 transitions | 1 792,145 ms | 1 024,538 ms | ×1,75 | identiques |
| 10 000 transitions | 15 441,694 ms | 9 539,924 ms | ×1,62 | identiques |

Le cache est conservé sur la base de ce gain de calcul. Il n’apporte pas de gain mémoire démontré: à 10 000, le RSS du processus froid augmente dans cette ablation de 722,7 à 813,0 MB, alors que le RSS maximal médian des répétitions chaudes diminue de 772,1 à 677,6 MB. Le heap post-GC reste presque identique. Ce désaccord entre processus/mesures impose de traiter la mémoire comme non concluante.

### Nouveau benchmark apparié après optimisation

Le job JavaScript du run [52420816483](https://github.com/Keryas777/losp-roster-service/actions/runs/52420816483) a comparé V3.4 et la candidate sur un même runner, Node 22, avec neuf répétitions chaudes:

| Cas | V3.4 médiane | Candidate médiane | Facteur | Transitions; profondeur; paliers |
|---|---:|---:|---:|---:|
| A | 3,022 ms | 1,367 ms | ×2,21 | 80; 6; 4 |
| B | 185,969 ms | 29,419 ms | ×6,32 | 656; 32; 40 |
| C | 3 377,996 ms | 165,803 ms | ×20,37 | 1 200; 7; 21 |
| D | 1,216 ms | 1,126 ms | ×1,08 | 25; 26; 13 |
| E | 11 674,386 ms | 451,696 ms | ×25,85 | 1 200; 2; 6 |

Les états de recherche/compteurs appariés restent équivalents, et le workflow d’empreintes exactes A–E du run [52420816494](https://github.com/Keryas777/losp-roster-service/actions/runs/52420816494) a réussi. B, C et E restent tronqués, donc aucune optimalité n’est démontrée. Le résultat E à 10 000 transitions de cette exécution est 4 179,345 ms, profondeur 16, 48 paliers, RSS de processus froid 823 MB. Ces mesures sont Node sur fixtures synthétiques; elles ne qualifient pas un iPhone.

Le balayage E du même workflow V1.1 a mesuré des médianes de 666,850 / 1 455,381 / 3 063,581 / 4 329,720 / 6 277,372 ms aux budgets 1 200 / 2 500 / 5 000 / 7 000 / 10 000. Les RSS froids (304,1 / 538,4 / 819,5 / 809,1 / 683,8 MB) restent non monotones. Heap post-GC (6,72 / 5,82 / 5,78 / 5,90 / 5,89 MB), mémoire externe (4,75 / 7,63 / 13,15 / 17,59 / 24,19 MB) et ArrayBuffers (2,38 / 5,40 / 10,37 / 14,78 / 21,26 MB) montrent une croissance de buffers retenus avec le budget. La RSS Node ne donne pas une limite Safari.

### CP-SAT et parallélisme

Le prototype OR-Tools CP-SAT 9.14.6206 du run [52420816483](https://github.com/Keryas777/losp-roster-service/actions/runs/52420816483) a été exécuté avec un et quatre workers. A est OPTIMAL en 26,334 ms / 26,509 ms et correspond à l’oracle. D est OPTIMAL en 304,274 ms / 332,115 ms et correspond au cas attendu. B reste FEASIBLE en 10 121,449 ms / 10 129,752 ms; l’optimum n’est pas démontré. Quatre workers n’ont pas accéléré ces scénarios. Cela ne conclut pas sur d’autres formulations ou sous-problèmes.

### Quotas distants revalidés

Les pages officielles Cloudflare consultées le 29 décembre distinguent les Workers HTTP Free ordinaires (10 ms CPU par requête) des Durable Objects. La page DO annonce 30 s de CPU actif par invocation par défaut, configurable jusqu’à 5 min, et le forfait gratuit décrit 100 000 requêtes/jour, 13 000 GB-s/jour, 5 millions de lignes lues/jour, 100 000 lignes écrites/jour et 5 GB de stockage total. Les Durable Objects sont single-threaded par objet; une hausse de concurrence requiert plusieurs objets. La limite mémoire documentée est 128 MB. Des passages des docs Cloudflare divergent sur le stockage maximal par objet; aucun calcul ne repose sur ce chiffre avant résolution.

Cette piste n’est pas déclarée prête: le candidat a encore un RSS Node de plusieurs centaines de MB, non directement comparable mais incompatible avec une migration aveugle vers un isolate 128 MB. Aucun Durable Object n’a été créé, aucun service tiers n’a reçu de données personnelles et aucun déploiement n’a été fait. Colab/Kaggle restent des bancs expérimentaux temporaires dont disponibilité/quota ne garantissent pas la production.

### Contrôles sur ce candidat

Sur la version intégrant le cache de signatures: planificateur 510/510 tests réussis, empreintes complètes A–E réussies, Chromium et WebKit réussis, fiabilité des collectes réussie sans collecte. Worker/OAuth reste à 1 301/1 306: cinq échecs historiques (738–740 et 757–758, DD9/budgets), sans nouvelle famille d’échec Maddoxx. Les erreurs historiques n’ont pas été modifiées.

Le Worker de production, ses bindings/crons, OAuth et R2 n’ont reçu aucune écriture de ce chantier. La PR #326 reste brouillon. Les mesures physiques iPhone, le vrai callback `dynamicDiscover`, Web Worker, Rust/WASM, cache persistant, dominance prouvée, bornes admissibles et prototype distant restent à qualifier.


### Compaction des identifiants de roster — ablation appariée

Le commit code `94667e4c04c8057a3018dbd07de57ea90081adc9` conserve les identifiants de lignes dans des `Uint16Array` tant que tous les identifiants tiennent sur 16 bits, puis promeut automatiquement les vecteurs concernés en `Uint32Array`. La limite ne borne pas le nombre de candidats : la promotion s’effectue avant toute valeur qui ne tiendrait pas dans 16 bits.

Le workflow [52424190463](https://github.com/Keryas777/losp-roster-service/actions/runs/52424190463) compare l’ancien et le nouveau code sur le même runner Node 22, sur E synthétique, avec une chauffe, trois répétitions, puis une comparaison exacte des stratégies :

| Budget | Temps avant → après | ArrayBuffers retenus avant → après | Mémoire externe avant → après | RSS froid avant → après |
|---:|---:|---:|---:|---:|
| 1 200 transitions | 673,330 → 667,070 ms | 2,45 → 1,20 MB | 4,75 → 3,37 MB | 300,55 → 300,58 MB |
| 10 000 transitions | 6 269,871 → 6 384,853 ms | 21,45 → 10,63 MB | 24,19 → 13,09 MB | 785,54 → 610,38 MB |

Les empreintes exactes des stratégies sont identiques aux deux budgets. Les états, profondeurs et paliers sont aussi identiques (1 201 / profondeur 2 / 6 paliers; 10 001 / profondeur 16 / 48 paliers). À 10 000 transitions, les ArrayBuffers retenus baissent de 50,4 % et la mémoire externe de 45,9 %; le RSS froid baisse de 22,3 %. Le temps médian est 1,8 % plus long dans cette ablation à 10 000 transitions, et 0,9 % plus court à 1 200. La décision est donc un gain mémoire mesuré avec un coût de calcul faible mais non nul au grand budget, pas une accélération revendiquée.

Le sweep candidat séparé du run [52423630113](https://github.com/Keryas777/losp-roster-service/actions/runs/52423630113) confirme la croissance des buffers retenus avec les budgets 1 200 à 10 000. Les RSS Node restent propres au processus et non monotones selon les séries; ils ne définissent pas une limite de Safari.

### Portée du profilage métier

Le chemin réel dans `app.js` expose maintenant un profil opt-in avec `?maddoxxProfile=1`. Il conserve en mémoire au plus 50 résumés dans `window.__MADDOXX_PROFILE_RUNS__`, sans stockage persistant ni réseau, et sépare préparation des entrées, analyse répétée des événements, construction du modèle, temps total de `dynamicDiscover`, optimiseur, rendu, transitions et états explorés. Le callback synthétique des scripts de benchmark ne remplace pas ce profilage métier. Aucun profil issu d’un snapshot personnel ni aucune mesure iPhone n’a été réalisé; cette qualification reste ouverte.


### Seconde série appariée V3.4 / candidate

Le run [52422389740](https://github.com/Keryas777/losp-roster-service/actions/runs/52422389740) a refait la comparaison avec neuf répétitions chaudes et une chauffe, sur le même runner Node 22. Cette série, antérieure au compactage 16 bits, est conservée à côté de la première car les runners et les temps bruts diffèrent :

| Cas | V3.4 médiane | Candidate médiane | Facteur | Transitions; profondeur; paliers |
|---|---:|---:|---:|---:|
| A | 5,913 ms | 2,882 ms | ×2,05 | 80; 6; 4 |
| B | 349,374 ms | 51,940 ms | ×6,73 | 656; 32; 40 |
| C | 6 895,330 ms | 311,041 ms | ×22,17 | 1 200; 7; 21 |
| D | 2,191 ms | 1,950 ms | ×1,12 | 25; 26; 13 |
| E | 23 493,991 ms | 848,739 ms | ×27,68 | 1 200; 2; 6 |

Les empreintes exactes A–E de la même révision sont passées dans le run [52422389730](https://github.com/Keryas777/losp-roster-service/actions/runs/52422389730). B, C et E restent bornés par les limites; cela ne prouve pas l’optimum. E à 10 000 transitions a pris 7 803,936 ms, profondeur 16, 48 paliers et RSS de processus froid 797,9 MB. La comparaison appariée avant/après des IDs de roster montre ensuite que le compactage garde les sorties exactes avec un temps à 10 000 transitions de 6 384,853 ms sur son propre runner; les facteurs ne sont pas multipliés entre séries.


### Cache borné dans le callback réel de `dynamicDiscover`

Le workflow [52552379504](https://github.com/Keryas777/losp-roster-service/actions/runs/52552379504), job « Actual event-analysis and strategic-model callback on public synthetic input », a exercé directement `discoverDynamicStrategyOptions` dans `strategy-search-runtime.js`. Le jeu d’entrée public est synthétique : 140 objectifs, 4 événements et 24 personnages, sans données personnelles et sans appel de service. Trois répétitions Node 22 ont été faites par budget.

Le test compare le cache désactivé et activé dans le même runtime et rejette tout résultat stratégique différent. Les empreintes de stratégies sont identiques dans chaque paire; les nœuds, états, profondeurs et nombres de stratégies sont identiques à budget égal.

| Budget | Nœuds / états / profondeur / stratégies | Temps total off → on | `dynamicDiscover` off → on | Analyse événement off → on | Hits / misses du cache actif | Heap après GC off → on |
|---:|---|---:|---:|---:|---:|---:|
| 1 200 | 1 200 / 50 / 3 / 2 | 172,527 → 102,184 ms (×1,69) | 156,533 → 85,022 ms | 77,880 → 6,820 ms (×11,42) | 44 / 4 | 7,89 → 8,74 MB |
| 5 000 | 5 000 / 175 / 12 / 3 | 564,192 → 318,841 ms (×1,77) | 503,929 → 265,529 ms | 230,595 → 6,927 ms (×33,28) | 184 / 4 | 8,30 → 8,91 MB |
| 10 000 | 6 047 / 193 / 12 / 3 | 654,953 → 388,223 ms (×1,69) | 585,316 → 320,172 ms | 261,800 → 7,757 ms (×33,75) | 224 / 4 | 8,50 → 8,96 MB |

Le RSS après GC reste voisin dans ces séries (157,68–159,32 MB); ce n’est pas une mesure de pic et ce n’est pas une qualification mobile. Le coût heap observé du cache est de 0,46 à 0,61 MB. Il réduit le temps d’analyse, sans réduire la mémoire dans cette mesure. Le cache reste borné à quatre signatures de reçus par identité de roster et s’efface avec le snapshot, le roster et les objets source.

Ce résultat valide un gain de calcul sur un callback synthétique fidèle au runtime. Il ne démontre ni l’équivalence d’un roster personnel, ni une profondeur supplémentaire à temps constant, ni la stabilité thermique ou mémoire sur iPhone. La prochaine ablation compare les profondeurs atteintes avec un temps plafond identique.


## Cache capacity sweep — 30 December 2026

The benchmark now sweeps one, two, and four receipt signatures through the real discoverDynamicStrategyOptions callback. This is the existing 6-event / 48-character synthetic cascade, maxStates=24, four node budgets, three repeats, with exact strategy JSON equality required against cache-off at each budget.

| Node budget | Cache off | Cap 1 | Cap 2 | Cap 4 | Search result |
| ---: | ---: | ---: | ---: | ---: | --- |
| 5,000 | 522.8 ms | 291.3 ms | 273.2 ms | 278.8 ms | 5,000 nodes, depth 3, 1 tier |
| 10,000 | 973.4 ms | 557.0 ms | 562.5 ms | 571.4 ms | 10,000 nodes, depth 23, 3 tiers |
| 15,000 | 1,013.0 ms | 619.8 ms | 637.7 ms | 622.5 ms | 11,202 nodes, depth 23, 3 tiers |
| 20,000 | 1,016.4 ms | 628.6 ms | 622.9 ms | 615.6 ms | 11,202 nodes, depth 23, 3 tiers |

Cap 1 produced the same exact strategies, node counts, explored states, and depths as caps 2 and 4. All three capped modes reported zero evictions, so this fixture does not exercise receipt-signature churn. Cache-on retained about 0.9–1.3 MiB more heap after GC than cache-off; reducing the cap did not measurably lower memory. Cache width is therefore left at four by default until a churn-heavy fixture demonstrates a memory benefit. The cache remains a compute optimization, not a memory optimization or a proven depth increase.

The run also confirms this scenario plateaus at 11,202 transitions even when the budget rises from 15,000 to 20,000. It remains incomplete (searchComplete=false) and reaches no target. A larger cascade is the next search-depth probe. All inputs are synthetic; no personal roster or service calls were used.


## Larger cascade and equal-time capacity — 30 December 2026

The synthetic generator now admits an 8-event / 72-character input while preserving its prior 6 / 48 defaults for ordinary preview fixtures. The real event-analysis and strategic-model callback ran with two repeats, node budgets 5,000–20,000, frontier caps 24 and 48, and cache-off / cache cap 1 / cache cap 4. Exact strategy output remained equal at every matched budget and frontier cap.

With a 24-state cap, cache cap 1 at 15,000 nodes took 834 ms, explored 15,000 transitions and 161 distinct states, reached depth 13 and two tiers. Cache-off at 10,000 nodes took 991 ms, explored 112 states, reached depth 4 and one tier. That is 50% more transitions, 44% more states, and 3.25× the best sequence depth in about 16% less elapsed time. The 48-state cap produced the same search results.

At 20,000 nodes, both cache modes stopped at 16,393 transitions and depth 28, reached three tiers but no target, and remained incomplete. This points to a depth or frontier/search-shape limit rather than a need for a larger node budget. Cache cap 1 and cap 4 both had zero evictions and similar results; this scenario still does not stress receipt-signature churn.

After GC, cache-on used roughly 1.2–1.9 MiB more heap than cache-off across the 10k–20k runs. The speed gain enables deeper search under an equal wall-clock budget, while the heap increase remains a mobile risk. The cache is still not in the private V417 build pending iPhone measurement. Next probe: hold the transition budget fixed and extend maxDepth from 32 to 48. All inputs are synthetic and no personal data or service calls were used.


## Qualification appariée et limite de profondeur — 30 décembre 2026

Le run [52759176207](https://github.com/Keryas777/losp-roster-service/actions/runs/52759176207) a terminé le benchmark apparié V3.4/candidate et le callback métier synthétique dans le même workflow. Le benchmark principal utilise Node 22, un runner partagé et neuf répétitions chaudes après chauffe; les sorties de recherche observées restent identiques en nombres de transitions, états, profondeur, paliers et statut d’achèvement pour chaque cas.

| Cas | V3.4 → candidate (médiane chaude) | Gain | Transitions / états | Profondeur / paliers | RSS froid V3.4 / candidate |
|---|---:|---:|---:|---:|---:|
| A | 3,458 → 2,021 ms | ×1,71 | 80 / 32 | 6 / 4 | 61,5 / 61,3 MB |
| B | 232,134 → 38,871 ms | ×5,97 | 656 / 657 | 32 / 40 | 113,2 / 86,9 MB |
| C | 4 467,976 → 243,510 ms | ×18,35 | 1 200 / 1 201 | 7 / 21 | 216,7 / 170,7 MB |
| D | 1,508 → 1,277 ms | ×1,18 | 25 / 26 | 26 / 13 | 62,1 / 62,7 MB |
| E | 15 278,704 → 698,197 ms | ×21,89 | 1 200 / 1 201 | 2 / 6 | 380,2 / 304,2 MB |

A et D terminent; B, C et E restent bornés et tronqués. Dans le même run, le candidat E à 10 000 transitions prend 6 490,653 ms, parcourt 10 000 transitions, atteint une profondeur 16 et 48 paliers, avec un RSS froid de 630,6 MB. Face à V3.4 E à 1 200 transitions (15 278,704 ms, profondeur 2, six paliers, 380,2 MB), il parcourt 8,33 fois plus de transitions et atteint huit fois plus de paliers en 42,5 % du temps; le RSS froid monte de 66 %. Cela mesure un gain de capacité synthétique et un coût mémoire réel sur Node, pas un optimum, ni un budget mobile validé.

### Rappel métier sur le callback dynamicDiscover

Le job « Actual event-analysis and strategic-model callback on public synthetic input » du même run a exercé directement discoverDynamicStrategyOptions avec 140 objectifs, 8 événements et 72 personnages fictifs. L’empreinte des stratégies a été comparée dans chaque paire cache-on/cache-off à profondeur, budget et plafond d’états identiques.

À budget 20 000 et profondeur maximale 32, le cache cap 1 passe de 456 analyses manquées / 0 hits à 8 misses / 448 hits; il réduit le temps cumulé de dynamicDiscover de 1 090,109 à 710,186 ms et le temps total de 1 198,814 à 850,787 ms, avec mêmes 16 393 transitions, 166 états, profondeur 28 et trois paliers. Le heap après GC augmente de 8,92 à 10,47 MiB (+1,55 MiB). À 10 000, le temps total passe de 819,377 à 544,467 ms et le heap de 8,68 à 10,55 MiB. Le cache réutilise donc effectivement le résultat métier, mais il augmente le heap sur ces entrées.

Passer la profondeur maximale de 32 à 48 n’allonge pas la meilleure séquence trouvée: à 20 000, les recherches atteignent toujours profondeur 28 et trois paliers, sans cible, et restent incomplètes. Le nombre de transitions ne passe que de 16 393 à 16 958 (+565), sans amélioration stratégique observée. Le budget, les états retenus et la forme de la frontière limitent ce cas avant la profondeur configurée. Le plafond de profondeur 48 n’est donc pas retenu comme solution mobile sur cette preuve.

### Solveur CP-SAT relancé

Le job CP-SAT du run ci-dessus compare OR-Tools 9.14.6206 avec un puis quatre workers, sur des modèles synthétiques à horizon fini.

| Scénario | 1 worker | 4 workers | Qualité observée |
|---|---:|---:|---|
| A | 31,147 ms, OPTIMAL | 33,928 ms, OPTIMAL | 4 paliers / 4 actions; oracle concordant |
| B | 10 151,688 ms, FEASIBLE | 10 159,999 ms, FEASIBLE | 40 paliers; 15 contre 14 actions; optimum non prouvé |
| D | 399,213 ms, OPTIMAL | 406,713 ms, OPTIMAL | 13 paliers, 13 actions, 12 réclamations, 25 étapes |

La parallélisation à quatre workers n’apporte pas de gain dans les trois cas. B reste limité par le délai et n’a pas une séquence identique. Ce modèle ne reproduit toujours pas toute la découverte récursive de leviers à partir du roster simulé; il ne remplace donc pas le moteur dynamique. Sur D, le candidat JavaScript apparié prend 1,277 ms sur ce runner, ce qui confirme que cette formulation CP-SAT n’est pas adaptée au chemin navigateur actuel.

### Route privée active — contrôle du 30 décembre 2026

La version Cloudflare la plus récente lue dans l’API est V417 (c3004941-f4c4-4e96-9777-c3e6182aa25d), déployée à 100 % sous le déploiement 32ae5c63-e171-4bfb-9dea-aacf1fa77f58, annotée git:660fa7bf9054dc50ff43a6f3732e82fd4deccce5. La route d’administration Maddoxx reste protégée par l’accès privé OTP. Le Worker V3.5 bis actif contient le moteur JavaScript et son Web Worker; les bindings et la route existants n’ont pas été remplacés par la branche #326. L’essai du cache décrit ci-dessus reste expérimental et n’a pas été déployé. Aucun profil de roster personnel ni aucune mesure sur iPhone physique n’a été réalisé par ce run.

La recette privée est accessible ici: https://losp-roster-service.deliriousfan7.workers.dev/admin/events-planner/?maddoxxWorker=1&maddoxxProfile=1

Le workflow [52759176207](https://github.com/Keryas777/losp-roster-service/actions/runs/52759176207) a terminé avec succès pour les benchmarks JavaScript et dynamicDiscover, le job CP-SAT ainsi que les tests d’égalité des sorties contre V3.4. Les suites ciblées Chromium et WebKit sont vertes. La suite Worker/OAuth reste à 1 309/1 314, avec les cinq échecs historiques de collecte/budget (746–748 et 765–766); aucune régression Maddoxx n’y apparaît. La PR #326 reste ouverte en brouillon.
