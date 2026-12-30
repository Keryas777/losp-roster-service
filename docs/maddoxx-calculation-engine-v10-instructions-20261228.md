# MADDOXX — MOTEUR DE CALCUL — V1.0

BENCHMARK, ACCÉLÉRATION ET QUALIFICATION D’UNE ARCHITECTURE DE SIMULATION STRATÉGIQUE RÉCURSIVE HAUTE PERFORMANCE

## 1. Création d’un chantier indépendant

Ce chantier constitue une nouvelle branche de développement du projet Maddoxx, consacrée exclusivement à l’intelligence computationnelle, aux performances et à l’architecture d’exécution du moteur de planification stratégique.

Il doit être conduit indépendamment du chantier principal Maddoxx V3.5, qui poursuit les corrections fonctionnelles, ergonomiques et graphiques.

Les deux chantiers devront néanmoins rester compatibles et préparer leur convergence ultérieure.

Ne pas recommencer les travaux fonctionnels déjà réalisés.

Ne pas modifier prématurément le moteur de production.

La priorité absolue de ce nouveau chantier est :

Permettre à Maddoxx d’effectuer des simulations stratégiques dynamiques et récursives complexes en quelques secondes, sans bloquer l’interface utilisateur, sans sacrifier la profondeur de recherche et sans générer de dépenses supplémentaires.

## 2. Contexte et références techniques

Dépôts concernés :

- Keryas777/losp-roster-service.
- Keryas777/msf.

Consulter l’intégralité de la documentation technique existante concernant Maddoxx, son moteur de planification, le référentiel universel MSF et les infrastructures LoSP.

Dernière version connue :

- Maddoxx V3.4.
- Cloudflare Worker V414.
- Version Cloudflare : 6a7beb1b-44e5-4826-b8c7-14801031d621.
- Commit déployé : dffaa1cd392cdf31ffd72fc15de3c9dd69098abc.
- PR #325 ouverte, en brouillon et non fusionnée.
- Dernier commit documentaire communiqué : b7c9f38.
- 33 bindings Cloudflare.
- Quatre crons.
- 509/509 tests du planificateur réussis.
- 1 300/1 305 tests généraux réussis.
- Cinq échecs historiques indépendants.
- Budget supplémentaire : 0 €.

Vérifier impérativement l’état réel des dépôts, des branches, des PR, des déploiements et de la documentation avant toute intervention.

Archiver intégralement les présentes instructions.

## 3. Problème constaté lors de la recette physique

Le propriétaire a effectué une recette réelle sur iPhone le 28 décembre 2026.

Les problèmes suivants ont été constatés :

- Environ 30 secondes pour déplier la section Planification.
- Plusieurs dizaines de secondes pour changer de palier visé.
- Blocage complet de l’interface pendant les calculs.
- Impossibilité d’utiliser confortablement le moteur de planification.

La V3.4 constitue un acquis fonctionnel important, mais ses performances actuelles sont incompatibles avec une utilisation réelle.

Le moteur de simulation récursif est actuellement exécuté de manière synchrone dans le navigateur.

Ne pas considérer que le simple déplacement de ce moteur vers un Web Worker constitue une résolution suffisante.

Un Web Worker peut améliorer la fluidité de l’interface sans réduire significativement la durée totale des calculs.

La mission porte prioritairement sur l’accélération réelle des simulations.

## 4. Conservation intégrale de l’intelligence du moteur

Conserver et développer les capacités existantes :

- Simulation dynamique des états successifs.
- Découverte récursive de nouvelles améliorations.
- Exploitation des actions gratuites.
- Exploitation des ressources déjà détenues.
- Calcul des coûts réels.
- Prise en compte des six slots d’équipement.
- Déduction des pièces déjà équipées.
- Actualisation des états simulés des personnages.
- Calcul des points générés dans plusieurs événements.
- Détection de tous les paliers atteints.
- Récompenses directes.
- Récompenses de paliers.
- Réclamations intermédiaires.
- Réinvestissement des récompenses.
- Cascades entre événements.
- Mutualisation des actions compatibles.
- Comparaison de chemins concurrents.
- Évaluation stratégique des personnages.
- Gestion des échéances.
- Gestion des ressources inconnues.
- Respect des contraintes financières.
- Isolation des données personnelles.

Ne pas transformer le moteur récursif en simple calculateur statique pour améliorer artificiellement les performances.

Ne pas limiter arbitrairement le nombre de personnages, d’événements ou de possibilités étudiées.

## 5. Rappel du fonctionnement attendu

Le moteur doit pouvoir :

1. Examiner le roster, l’inventaire et les événements personnels.
2. Identifier les actions gratuites et les améliorations actuellement réalisables.
3. Simuler une action.
4. Déduire ses coûts.
5. Actualiser le roster simulé.
6. Calculer les points générés dans tous les événements concernés.
7. Identifier l’intégralité des nouveaux paliers atteints.
8. Déterminer les récompenses obtenues.
9. Simuler leur réclamation lorsque nécessaire.
10. Ajouter les ressources obtenues à l’inventaire simulé.
11. Redécouvrir les améliorations désormais accessibles.
12. Comparer les nouvelles possibilités.
13. Répéter récursivement ce processus.

La découverte des possibilités doit être dynamique.

Une amélioration initialement inaccessible doit pouvoir devenir une candidate après l’obtention de nouvelles ressources.

Le moteur ne doit pas se limiter à réordonner une liste d’améliorations constituée au début de la simulation.

## 6. Audit approfondi du moteur actuel

Analyser le code réel de la V3.4.

Identifier précisément les opérations responsables des lenteurs.

Instrumenter notamment :

- Chargement et préparation des données.
- Normalisation des événements.
- Interprétation des objectifs.
- Construction des candidats.
- Parcours du roster.
- Calcul des coûts.
- Vérification des prérequis.
- Construction des états simulés.
- Copie des structures de données.
- Calcul des transitions.
- Recherche des paliers atteints.
- Intégration des récompenses.
- Redécouverte des candidats.
- Évaluation stratégique.
- Déduplication des états.
- Comparaison des chemins.
- Tri des résultats.
- Sérialisation des données.
- Actualisation de l’interface.
- Recalculs déclenchés par les interactions.

Distinguer le temps réellement consacré aux calculs du temps consacré au chargement, à la préparation des données et au rendu graphique.

Identifier les fonctions les plus coûteuses et leur fréquence d’exécution.

Ne pas se contenter d’hypothèses théoriques.

## 7. Établissement d’une référence de performances

Construire un benchmark reproductible de la V3.4 avant toute optimisation.

Mesurer notamment :

- Temps total de simulation.
- Temps avant le premier résultat exploitable.
- Temps moyen par transition.
- Nombre de transitions par seconde.
- Nombre d’états explorés.
- Profondeur réellement atteinte.
- Nombre de candidats examinés.
- Nombre de recalculs.
- Consommation mémoire.
- Temps de préparation des données.
- Temps de restitution des résultats.
- Durée de blocage du thread principal.
- Temps de changement de palier.
- Temps de réouverture de la planification.

Distinguer les résultats à froid et à chaud.

Réaliser plusieurs exécutions par scénario.

Communiquer les médianes, percentiles 95 et valeurs maximales lorsque les mesures le permettent.

Ne pas présenter une exécution exceptionnellement rapide comme représentative.

## 8. Constitution d’un corpus de benchmark

Construire plusieurs scénarios reproductibles, de complexité croissante.

Scénario A — Simple

- Un événement.
- Quelques objectifs.
- Quelques améliorations possibles.
- Aucune cascade importante.

Scénario B — Intermédiaire

- Plusieurs événements simultanés.
- Actions mutualisées.
- Plusieurs paliers accessibles.
- Réinvestissements limités.

Scénario C — Complexe

- Roster complet.
- Inventaire volumineux.
- Nombreux événements actifs.
- Nombreuses améliorations concurrentes.
- Cascades entre événements.

Scénario D — Cascade profonde

- Plus de dix améliorations successives.
- Réclamations intermédiaires.
- Découverte de nouvelles améliorations après chaque récompense.
- Réinvestissements multiples.
- Exploration de plusieurs chemins concurrents.

Scénario E — Cas extrême

- Nombre élevé de personnages admissibles.
- Nombreuses ressources communes.
- Nombreux événements simultanés.
- Forte combinatoire.
- Cascades longues.
- Plusieurs stratégies concurrentes.

Scénario F — Données personnelles réelles

Utiliser, lorsque cela est possible, les données personnelles existantes du propriétaire, provenant exclusivement des mécanismes déjà autorisés.

Ne pas déclencher de nouvelle collecte Scopely uniquement pour constituer le benchmark.

Distinguer systématiquement :

- Données réelles.
- Données historiques.
- Données anonymisées.
- Données synthétiques.
- Scénarios reconstruits.

Ne jamais présenter un scénario synthétique comme une validation sur données réelles.

## 9. Cas de référence : Casse d’Annihilus

Le propriétaire a décrit une expérience réelle de progression récursive dans l’événement Casse d’Annihilus.

Plusieurs passages au niveau 110 ont permis d’obtenir des composants G21.

Ces composants ont permis de terminer de nouvelles améliorations G21.

Les nouvelles améliorations ont débloqué d’autres paliers, fournissant à leur tour de nouveaux composants.

Cette cascade a permis de dépasser une dizaine d’améliorations G21 et d’atteindre le palier 64.

Ce comportement constitue un cas de référence fonctionnel pour le moteur.

Chercher à reproduire cette logique avec les archives disponibles.

En l’absence de snapshot personnel historique suffisant, construire un scénario synthétique équivalent et documenter explicitement cette limite.

## 10. Optimisation algorithmique

Étudier et expérimenter les optimisations pertinentes avant d’envisager une migration complète du moteur.

Notamment :

- Préindexation des personnages.
- Préindexation des objectifs.
- Préindexation des ressources.
- Préindexation des coûts.
- Préindexation des paliers.
- Index inversés ressources vers améliorations.
- Index inversés actions vers objectifs.
- Index inversés personnages vers événements.
- Calcul incrémental.
- Mise à jour différentielle des états.
- Réutilisation des coûts déjà calculés.
- Réutilisation des résultats intermédiaires.
- Réduction des copies de structures.
- Structures de données compactes.
- Déduplication efficace.
- Détection des états dominés.
- Élagage justifié des chemins inutiles.
- Exploration prioritaire des chemins prometteurs.
- Réutilisation des chemins déjà explorés.

Lorsqu’une récompense fournit une nouvelle ressource, identifier prioritairement les améliorations réellement concernées par cette ressource.

Éviter de recalculer systématiquement l’intégralité du roster après chaque transition lorsque cela n’est pas nécessaire.

Les optimisations doivent préserver la correction des résultats.

## 11. Comparaison des algorithmes de recherche

Étudier la pertinence des différentes méthodes de recherche pour ce problème.

Notamment :

- Beam Search.
- Best-First Search.
- Recherche heuristique.
- Recherche de type A* lorsque pertinente.
- Branch and Bound.
- Programmation dynamique lorsque applicable.
- Recherche multiobjectif.
- Frontières de Pareto.
- Méthodes hybrides.
- Approfondissement progressif.
- Recherche parallèle.

Ne pas imposer une méthode simplement parce qu’elle est théoriquement intéressante.

Comparer leur comportement réel sur le corpus de benchmark.

Évaluer simultanément :

- Vitesse.
- Qualité des solutions.
- Profondeur des cascades.
- Consommation mémoire.
- Capacité à découvrir des chemins initialement peu prometteurs.
- Risque d’écarter une cascade importante.

Préserver les coefficients stratégiques déjà validés par le propriétaire.

## 12. Réexamen des limites actuelles

La V3.4 utilise actuellement les limites suivantes :

- 24 états conservés par niveau.
- 1 200 transitions.
- Profondeur maximale de 32.
- Cinq résultats.

Évaluer leur pertinence réelle.

Identifier les situations dans lesquelles elles empêchent la découverte de solutions importantes.

Étudier des limites adaptatives en fonction :

- De la complexité du problème.
- Du nombre de candidats.
- Du temps de calcul disponible.
- De la mémoire disponible.
- Des performances de l’environnement.
- De la qualité des solutions déjà découvertes.

L’objectif est d’augmenter, si possible, la capacité d’exploration tout en réduisant la durée des calculs.

Ne pas réduire ces limites uniquement pour obtenir de meilleurs chiffres de performances.

## 13. Pré-calcul universel mutualisé

Identifier toutes les opérations indépendantes du joueur.

Étudier leur préparation anticipée au niveau du référentiel universel MSF.

Cela peut notamment concerner :

- Les coûts unitaires d’amélioration.
- Les recettes d’équipement.
- Les composants nécessaires.
- Les prérequis.
- Les relations entre ressources et améliorations.
- Les traits des personnages.
- Les équipes.
- Les spécialisations.
- Les conditions des objectifs.
- Les relations entre actions et objectifs.
- Les seuils des événements.
- Les récompenses.
- Les dépendances entre ressources.
- Les évaluations stratégiques universelles.

Étudier la production d’artefacts précalculés, versionnés et réutilisables par l’ensemble des joueurs.

Privilégier les infrastructures existantes :

- GitHub Actions.
- GitHub Pages.
- Cloudflare R2.
- Référentiel universel MSF.
- Mécanismes de publication déjà opérationnels.

Ne pas créer de référentiel parallèle contradictoire.

Les données personnelles doivent rester séparées des données universelles.

## 14. Architecture locale JavaScript optimisée

Construire et mesurer une version optimisée du moteur JavaScript existant.

Conserver autant que possible les acquis techniques et les interfaces existantes.

Cette version constituera une référence de comparaison pour les autres architectures.

Ne pas considérer JavaScript comme intrinsèquement insuffisant avant d’avoir mesuré les performances d’une implémentation correctement optimisée.

## 15. Architecture Web Worker

Étudier et prototyper l’exécution du moteur dans un Web Worker JavaScript natif.

Évaluer :

- Temps réel de calcul.
- Fluidité de l’interface.
- Coût de transfert des données.
- Sérialisation.
- Consommation mémoire.
- Annulation des recherches.
- Restitution progressive.
- Compatibilité iOS Safari.
- Compatibilité Android Chrome.
- Compatibilité PWA.
- Compatibilité avec les navigateurs intégrés, notamment Discord.

Distinguer explicitement :

- Accélération du calcul.
- Suppression du blocage de l’interface.

Ne pas confondre Web Worker et Cloudflare Worker.

## 16. Architecture WebAssembly

Étudier la pertinence d’une implémentation WebAssembly pour les parties réellement coûteuses du moteur.

Envisager notamment Rust ou une autre technologie appropriée si les benchmarks le justifient.

L’interface principale doit rester compatible avec l’architecture statique HTML, CSS et JavaScript vanilla de LoSP.

Comparer :

- Temps de compilation et d’initialisation.
- Temps de calcul.
- Consommation mémoire.
- Coût des échanges JavaScript/WebAssembly.
- Taille des artefacts.
- Maintenabilité.
- Compatibilité mobile.
- Complexité de déploiement.

Ne pas entreprendre une réécriture complète sans démonstration préalable d’un bénéfice significatif.

## 17. Architecture de calcul distante

Étudier sérieusement la possibilité de déporter les calculs personnalisés en dehors du téléphone.

Ne pas limiter l’investigation aux technologies actuellement utilisées par LoSP.

Examiner notamment :

- Cloudflare Workers.
- Cloudflare Workflows.
- Cloudflare Queues.
- Cloudflare Durable Objects.
- GitHub Actions.
- Services de calcul serverless gratuits.
- Hébergements gratuits de services de calcul.
- Autres infrastructures pertinentes.
- Architectures hybrides.

Pour chaque solution, vérifier les conditions et quotas réellement applicables à la date de l’étude.

Utiliser prioritairement les documentations officielles.

Évaluer :

- Puissance de calcul disponible.
- Durée CPU autorisée.
- Durée totale d’exécution.
- Mémoire.
- Concurrence.
- Latence réseau.
- Temps de démarrage.
- Restrictions d’utilisation.
- Quotas gratuits.
- Persistance.
- Sécurité.
- Confidentialité.
- Disponibilité.
- Maintenabilité.
- Risques de facturation.
- Capacité de montée en charge.

Ne pas supposer qu’un calcul distant est automatiquement plus rapide.

Mesurer les performances de bout en bout, depuis la demande du joueur jusqu’à l’affichage du résultat.

## 18. Protection des infrastructures Cloudflare existantes

LoSP a déjà rencontré des dépassements de limites CPU Cloudflare, notamment des erreurs 1102.

Ne pas transférer directement le moteur actuel vers le Worker de production sans qualification préalable.

Préserver intégralement :

- Les 33 bindings existants.
- Les quatre crons.
- Les collectes Scopely.
- Les services OAuth.
- Les services de roster.
- Les autres fonctionnalités LoSP.
- Les archives R2.
- Les mécanismes de fiabilisation des collectes.

Ne pas compromettre les services existants pour accélérer Maddoxx.

Toute expérimentation distante doit être isolée et disposer de limites de sécurité explicites.

## 19. Architecture hybride

Étudier une architecture combinant éventuellement :

- Pré-calculs universels distants.
- Préparation des données personnelles.
- Calculs personnalisés locaux ou distants.
- Cache des résultats.
- Recherche approfondie asynchrone.
- Restitution immédiate des résultats déjà disponibles.

Déterminer quelles opérations doivent être réalisées :

- Une seule fois pour tous les joueurs.
- Une fois par événement.
- Une fois par actualisation du référentiel.
- Une fois par actualisation du roster.
- Une fois par modification de l’inventaire.
- Une fois par modification des préférences.
- À la demande du joueur.

Éviter toute répétition inutile des calculs.

## 20. Anticipation des simulations

Étudier la possibilité de préparer les recommandations avant que le joueur ouvre la section Planification.

Les simulations pourraient notamment être déclenchées, lorsque cela est pertinent, après :

- Une actualisation du roster.
- Une actualisation de l’inventaire.
- Une modification des soldes manuels.
- Une modification significative des événements.
- Une modification des objectifs.
- Une modification des préférences stratégiques.

Ne pas déclencher systématiquement des calculs coûteux inutiles pour des joueurs inactifs.

Étudier les mécanismes de regroupement, de temporisation et de priorisation.

Le joueur doit pouvoir retrouver immédiatement les résultats déjà disponibles lorsqu’ils restent valides.

## 21. Mutualisation des calculs entre paliers

Actuellement, la sélection d’un autre palier peut entraîner plusieurs dizaines de secondes d’attente.

Étudier la possibilité d’explorer un ensemble de chemins réutilisables pour plusieurs objectifs.

Un changement de palier visé devrait, lorsque cela est possible :

- Interroger les résultats déjà calculés.
- Sélectionner les chemins pertinents.
- Réutiliser les états intermédiaires.
- Compléter la recherche existante si nécessaire.

Ne pas recommencer intégralement la simulation pour chaque palier si les travaux précédents peuvent être réutilisés.

Conserver la priorité stratégique du palier sélectionné.

## 22. Cache personnalisé et persistance R2

Étudier la conservation des résultats de simulation dans les infrastructures existantes, notamment Cloudflare R2.

L’objectif est de permettre au joueur de retrouver ses recommandations sans recalcul complet, éventuellement depuis plusieurs appareils.

Définir des clés de cache tenant compte notamment :

- De l’identité OAuth du joueur.
- De la version du moteur.
- De la version du référentiel universel.
- Du roster.
- Des six slots d’équipement.
- De l’inventaire.
- Des soldes manuels.
- Des événements.
- Des progressions.
- Des récompenses.
- Des échéances.
- Des préférences stratégiques.
- Du périmètre de recherche.

Étudier les mécanismes d’invalidation, de déduplication et de suppression des résultats obsolètes.

Évaluer précisément les coûts et quotas de stockage et d’opérations R2.

Ne pas conserver indéfiniment des simulations devenues inutiles.

Ne jamais partager les données personnelles ou les résultats privés entre joueurs.

## 23. Recherche progressive et annulation

Étudier une restitution progressive des résultats.

Le moteur devrait pouvoir fournir rapidement une première stratégie exploitable, puis approfondir sa recherche.

Distinguer clairement :

- Résultat provisoire.
- Recherche en cours.
- Résultat approfondi.
- Recherche terminée.
- Recherche interrompue.
- Recherche limitée.

Permettre l’annulation d’une recherche devenue inutile.

Empêcher une ancienne simulation de remplacer les résultats d’une demande plus récente.

Éviter les recalculs concurrents redondants.

Ne pas présenter une stratégie provisoire comme un optimum démontré.

## 24. Benchmark comparatif des architectures

Produire un comparatif chiffré comprenant au minimum :

| Architecture | Temps total | Premier résultat | Fluidité | Mémoire | Qualité | Coût |
|---|---|---|---|---|---|---|
| JavaScript V3.4 | À mesurer | À mesurer | À mesurer | À mesurer | Référence | 0 € |
| JavaScript optimisé | À mesurer | À mesurer | À mesurer | À mesurer | À mesurer | À qualifier |
| JavaScript + Web Worker | À mesurer | À mesurer | À mesurer | À mesurer | À mesurer | À qualifier |
| WebAssembly | À mesurer | À mesurer | À mesurer | À mesurer | À mesurer | À qualifier |
| Calcul distant | À mesurer | À mesurer | À mesurer | À mesurer | À mesurer | À qualifier |
| Architecture hybride | À mesurer | À mesurer | À mesurer | À mesurer | À mesurer | À qualifier |

Ajouter toutes les architectures supplémentaires jugées pertinentes.

Construire des prototypes mesurables pour les solutions techniquement prometteuses.

Lorsqu’une solution ne peut pas être expérimentée, expliquer précisément pourquoi.

Ne pas inventer de résultats de benchmark.

## 25. Qualification de la qualité des solutions

Une architecture plus rapide n’est pas nécessairement meilleure si elle découvre moins de possibilités.

Comparer les résultats obtenus sur les mêmes scénarios.

Mesurer notamment :

- Nombre de paliers atteints.
- Nombre d’améliorations découvertes.
- Profondeur des cascades.
- Ressources consommées.
- Ressources obtenues.
- Valeur stratégique.
- Temps nécessaire à la réalisation des actions.
- Nombre de chemins pertinents découverts.
- Respect des contraintes.
- Exhaustivité des récompenses exploitées.

Pour les petits scénarios, utiliser si possible une recherche exhaustive comme oracle de référence.

Pour les scénarios complexes, distinguer la meilleure solution découverte d’un optimum mathématique démontré.

Toute dégradation de qualité doit être identifiée et documentée.

## 26. Objectifs de performances

Les objectifs souhaités par le propriétaire sont les suivants :

| Indicateur | Objectif |
|---|---|
| Ouverture de la planification | Moins de 200 ms |
| Réaction à un changement de palier | Moins de 200 ms |
| Premiers résultats exploitables | Moins de 2 secondes si possible |
| Simulation approfondie représentative | Moins de 5 secondes si possible |
| Navigation pendant les calculs | Fluide |
| Annulation d’une recherche | Réactive |
| Réouverture avec cache valide | Quasi instantanée |
| Capacité d’exploration | Au moins équivalente à la V3.4, idéalement supérieure |
| Budget supplémentaire | 0 € |

Ces valeurs constituent des objectifs de recherche et de qualification.

Ne pas falsifier les mesures pour déclarer ces objectifs atteints.

Ne pas confondre rapidité d’affichage d’un résultat en cache et rapidité réelle de calcul.

L’objectif principal reste l’accélération effective des simulations complexes.

## 27. Qualification de la montée en charge

Maddoxx est destiné à être utilisé par plusieurs alliances et potentiellement par une communauté plus importante.

Pour les architectures distantes ou hybrides, étudier au minimum les scénarios suivants :

- 1 joueur.
- 10 joueurs.
- 50 joueurs.
- 100 joueurs.
- 300 joueurs.
- 500 joueurs.
- 1 000 joueurs.

Distinguer utilisateurs actifs, utilisateurs simultanés et nombre de simulations.

Évaluer :

- Temps de réponse.
- Consommation CPU.
- Mémoire.
- Concurrence.
- Files d’attente.
- Opérations R2.
- Requêtes réseau.
- Quotas journaliers et mensuels.
- Risques de saturation.
- Coûts potentiels.

Privilégier les simulations de charge et les environnements isolés.

Ne pas générer artificiellement des centaines de requêtes Scopely.

Ne pas réaliser de tests agressifs sur les infrastructures de production.

## 28. Sécurité et confidentialité

Préserver intégralement les mécanismes d’authentification existants.

Utiliser les données personnelles exclusivement dans le cadre des autorisations déjà accordées.

Ne jamais exposer :

- Tokens OAuth.
- Secrets.
- Identifiants sensibles.
- Inventaires privés.
- Rosters privés.
- Résultats de simulation privés.

Ne pas transmettre les données personnelles à un service externe non autorisé.

Les expérimentations sur des infrastructures tierces devront utiliser des données synthétiques ou correctement anonymisées tant que leur utilisation avec des données personnelles n’a pas été explicitement validée.

Préserver Cloudflare Access et l’isolation du propriétaire.

## 29. Gestion des authentifications

Ne pas demander une nouvelle connexion directe au compte Scopely du propriétaire pour réaliser les benchmarks.

Privilégier :

- Les archives existantes.
- Les caches R2.
- Les données déjà collectées.
- Les mécanismes OAuth existants.
- Les fixtures de tests.
- Les données synthétiques.

Une difficulté d’authentification ne doit bloquer que l’opération qui nécessite effectivement cette authentification, jamais l’ensemble du chantier.

Si une qualification personnelle réelle nécessite une intervention du propriétaire, poursuivre tous les autres travaux et documenter précisément la vérification restante.

## 30. Budget et liberté technique

Budget supplémentaire autorisé : 0 €.

Ne souscrire aucun abonnement.

Ne modifier aucun forfait.

Ne déclencher aucune facturation.

Ne pas supposer qu’un service disposant d’une offre gratuite est automatiquement sans risque financier.

Étudier les mécanismes permettant de garantir ou de maîtriser strictement les dépenses.

Le propriétaire autorise l’étude et le prototypage de technologies différentes de celles actuellement utilisées par LoSP lorsque cela est nécessaire pour accélérer le moteur.

Cette liberté concerne le laboratoire de calcul.

Elle ne constitue pas une autorisation de refondre l’ensemble de la web-app LoSP, d’introduire un framework dans son interface ou de modifier son architecture générale.

## 31. Organisation indépendante des travaux

Créer une branche dédiée au chantier Moteur de calcul.

Utiliser une PR dédiée, initialement en brouillon.

Ne pas intervenir directement sur la branche principale.

Ne pas modifier les PR existantes sans nécessité et sans coordination.

Préserver notamment les PR #261, #319, #324, #325, #739 et #804, sous réserve de vérification de leur état réel.

Le chantier principal Maddoxx V3.5 poursuit indépendamment les corrections fonctionnelles et ergonomiques.

Ne pas mélanger ces corrections avec les expérimentations de performances.

Documenter les interfaces nécessaires à la convergence ultérieure des deux chantiers.

## 32. Développement effectif d’une solution candidate

Cette mission ne doit pas se limiter à une étude documentaire ou à un rapport théorique.

Après l’audit et les premiers benchmarks :

1. Identifier les architectures les plus prometteuses.
2. Construire les prototypes nécessaires.
3. Exécuter les benchmarks comparatifs.
4. Identifier les optimisations démontrées.
5. Développer une solution candidate fonctionnelle.
6. Vérifier la conservation de l’intelligence récursive.
7. Qualifier les performances.
8. Préparer son intégration dans Maddoxx.

Le propriétaire autorise la poursuite directe des expérimentations et du développement dans le périmètre défini.

Ne pas interrompre inutilement les travaux pour demander la validation de décisions techniques réversibles et sans conséquence financière.

En revanche, toute décision impliquant une dépense, une exposition de données personnelles à un nouveau service, une modification majeure de production ou un changement fonctionnel significatif doit être soumise au propriétaire.

## 33. Prévisualisation privée

Si une solution candidate suffisamment convaincante est obtenue, préparer une prévisualisation privée permettant au propriétaire de tester réellement les performances sur iPhone.

Privilégier une architecture isolée et compatible avec les mécanismes de prévisualisation existants.

Ne pas remplacer la V3.4 de production expérimentale ni perturber le chantier V3.5.

Ne pas fusionner prématurément les travaux.

Prévoir un retour arrière simple.

La validation physique sur iPhone reste indispensable.

Les tests Chromium et WebKit ne constituent pas une preuve suffisante des performances sur appareil réel.

## 34. Livrables attendus

Fournir au minimum :

- Audit détaillé du moteur V3.4.
- Cartographie des goulets d’étranglement.
- Instrumentation reproductible.
- Corpus de benchmark.
- Scripts de benchmark.
- Résultats bruts.
- Résultats synthétiques.
- Comparatif des algorithmes.
- Comparatif des architectures.
- Analyse des quotas et coûts.
- Analyse de la montée en charge.
- Analyse de sécurité.
- Prototypes fonctionnels.
- Optimisations démontrées.
- Solution candidate lorsque techniquement possible.
- Tests de non-régression.
- Documentation d’intégration.
- Documentation de retour arrière.
- Prévisualisation privée si réalisable.
- Point de reprise persistant.

Conserver également les résultats négatifs et les architectures écartées afin de ne pas recommencer inutilement les mêmes investigations.

## 35. Rapport final

Communiquer précisément :

- L’état initial vérifié.
- Les causes démontrées des lenteurs.
- La répartition des temps de calcul.
- Les optimisations réalisées.
- Les architectures effectivement testées.
- Les architectures écartées et leurs raisons.
- Les résultats avant et après optimisation.
- Les facteurs d’accélération mesurés.
- Les capacités d’exploration avant et après optimisation.
- Les différences éventuelles de qualité des solutions.
- Les performances à froid et à chaud.
- Les performances locales et distantes.
- Les coûts réels et potentiels.
- Les quotas disponibles.
- Les résultats des tests.
- Les commits et PR.
- Les éventuels déploiements privés.
- Les limites restantes.
- Les décisions nécessitant un arbitrage du propriétaire.
- La stratégie recommandée pour la convergence avec Maddoxx V3.5.

Distinguer systématiquement les performances mesurées, estimées et restant à qualifier.

## 36. Critères de réussite

Le chantier ne sera pas considéré comme réussi uniquement parce que l’interface ne se fige plus.

Il devra démontrer une amélioration réelle de la vitesse de simulation, tout en préservant la qualité et la profondeur de l’intelligence stratégique.

Une solution nécessitant toujours 30 secondes de calcul, mais exécutée en arrière-plan, ne constituera qu’un acquis intermédiaire.

Une solution plus rapide obtenue en supprimant des possibilités importantes de planification ne constituera pas une réussite.

L’objectif final est de disposer d’un moteur :

- Rapide.
- Dynamique.
- Récursif.
- Intelligent.
- Fiable.
- Évolutif.
- Compatible avec les smartphones.
- Capable de monter en charge.
- Économiquement viable.
- Sans coût supplémentaire dans le périmètre actuel.

Maddoxx doit devenir un véritable assistant stratégique capable de découvrir des opportunités que le joueur n’aurait pas nécessairement identifiées lui-même, sans lui imposer plusieurs dizaines de secondes d’attente à chaque interaction.

Commencer directement les travaux par la vérification de l’état réel des dépôts, l’audit du moteur existant et la constitution du benchmark de référence.

---

# MADDOXX — MOTEUR DE CALCUL V1.0 — COMPLÉMENT D’INVESTIGATION

Toutes les instructions précédentes restent applicables.

Le propriétaire souhaite élargir explicitement les investigations aux bibliothèques spécialisées dans l’optimisation combinatoire, la résolution sous contraintes et le calcul haute performance.

Étudier notamment :

- Google OR-Tools, particulièrement CP-SAT.
- HiGHS et SCIP.
- Python avec NumPy et Numba.
- Rust natif.
- Rust compilé en WebAssembly.
- Calcul parallèle sur plusieurs cœurs CPU.
- Calcul GPU, notamment CUDA et WebGPU lorsque pertinent.
- Ray et les architectures de calcul distribué.
- Google Colab comme environnement gratuit d’expérimentation.
- Kaggle Notebooks comme environnement complémentaire de benchmark.

Ne pas considérer cette liste comme exhaustive.

Étudier particulièrement la possibilité de représenter le problème Maddoxx sous la forme d’un problème d’optimisation combinatoire dynamique sous contraintes, intégrant les états successifs du roster, les coûts, les récompenses conditionnelles, les réclamations et les réinvestissements récursifs.

Construire des prototypes mesurables pour les technologies les plus prometteuses.

Comparer les performances à qualité de résultat équivalente, puis mesurer la capacité supplémentaire d’exploration offerte à temps de calcul identique.

Distinguer systématiquement :

- Accélération algorithmique.
- Accélération par compilation.
- Accélération matérielle.
- Parallélisation.
- Calcul distant.
- Pré-calcul.
- Mise en cache.

Ne pas confondre un environnement gratuit d’expérimentation avec une infrastructure gratuite de production.

Vérifier les quotas, les restrictions d’utilisation et la viabilité opérationnelle des solutions retenues.

Ne transmettre aucune donnée personnelle à une infrastructure tierce non autorisée.

Budget supplémentaire : 0 €.

L’objectif reste de rechercher une accélération majeure du moteur Maddoxx, idéalement d’un ordre de grandeur ou davantage, sans réduire son intelligence, sa profondeur de recherche ou la qualité de ses recommandations.

Ne pas se contenter de déplacer les calculs existants vers un autre environnement. Rechercher activement une meilleure manière de résoudre le problème.
