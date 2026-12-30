# Maddoxx — Moteur de calcul V1.1 bis

## Rapport cumulatif d’avancement — 29 décembre 2026

### État vérifié

- Dépôt : Keryas777/losp-roster-service.
- PR #326 : ouverte, en brouillon, non fusionnée. Branche dédiée work/maddoxx-calculation-engine-v10-20261228, base work/maddoxx-v34-dynamic-planner.
- Tête vérifiée avant ce rapport : 17131491005eb31f025cf6d7c6da54b0c4f74f7f. Les commits de documentation postérieurs feront avancer cette tête.
- Worker de production losp-roster-service : version 54cb7903-438a-4343-a527-97712b20c436 à 100 %, confirmé dans Cloudflare le 29 décembre. Les bindings sont toujours au nombre de 33 et les crons au nombre de quatre.
- PR #327, V415, V3.5, collecte Scopely, OAuth et R2 n’ont pas été modifiés par ce chantier.
- Aucune dépense, modification d’offre ou transmission de donnée personnelle à une infrastructure tierce.

### Acquis V1.0 et V1.1 conservés

Les candidates JavaScript, l’oracle, les corpus A–E, les essais négatifs, l’instrumentation opt-in, les mesures historiques et les documents V1.0/V1.1 restent intacts.

Les deux séries de benchmarks appariés historiques sont conservées séparément. La série acceptée la plus récente indiquait V3.4 → candidate : A ×2,05; B ×6,73; C ×22,17; D ×1,12; E ×27,68. Ce sont des mesures Node sur runner, pas une qualification iPhone. Les scénarios B, C et E étaient tronqués par les limites de recherche et n’ont pas d’optimum démontré.

La représentation adaptative des IDs de lignes reste activée. La réduction des ArrayBuffers observée à budget égal demeure d’environ 50 % à 10 000 transitions; le RSS Node demeure variable et n’est pas assimilé à la mémoire de Safari.

### Web Worker navigateur — candidat effectif

Une candidate expérimentale est intégrée à la page de planification, activée uniquement avec le paramètre URL maddoxxWorker=1. Elle utilise :

- strategy-search.worker.js pour l’exploration récursive asynchrone.
- strategy-search-client.js pour le pont de découverte et l’annulation.
- optimizeDynamicStrategicPlanAsync pour conserver le même ordre de recherche que le moteur synchrone et publier un instantané après chaque couche.
- Des deltas de roster au lieu du renvoi complet du roster à chaque demande.
- Des identifiants de recherche pour ignorer les messages d’une ancienne requête.
- Une annulation qui termine le Worker et abandonne les découvertes en attente.

La découverte métier dépend encore de closures du planificateur. Elle est donc exécutée sur le thread principal via un pont asynchrone. La candidate cède maintenant la main entre l’analyse de chaque événement et interrompt ces analyses coopératives à l’annulation. Le calcul d’un événement individuel et la construction du modèle restent synchrones. Cette architecture réduit fortement le travail de recherche sur le thread principal, mais n’autorise pas encore à affirmer que le thread principal ne peut jamais subir une tâche longue.

Le budget initial peut être choisi parmi 1 200, 2 500, 5 000 et 10 000 transitions. Les résultats provisoires s’améliorent pendant une même recherche. Changer ce budget relance actuellement la recherche après annulation; le sous-arbre n’est pas encore repris entre deux budgets. Le coût de transfert et la durée du véritable callback métier ne sont pas encore mesurés sur iPhone.

Contrôles automatisés : le test du planificateur est passé à 514/514; le test de la route authentifiée a confirmé que les modules JavaScript sont servis; le workflow Chromium/WebKit a réussi. Le test Worker/OAuth reste à 1 305/1 310, avec les cinq échecs historiques de synchronisation DD9 et de budgets. Ces résultats automatisés ne constituent pas une recette physique iPhone.

### Recherche progressive

Le prototype async conserve la frontière courante et publie le meilleur chemin valide après chaque profondeur, puis continue à explorer jusqu’au budget fixé. Un test différentiel confirme une sortie finale identique à l’optimiseur synchrone sur une cascade synthétique, tout en vérifiant la réception de snapshots intermédiaires.

C’est une recherche progressive à budget fixe, pas encore une recherche extensible sans redémarrage. L’élargissement du faisceau et la reprise persistante seront qualifiés séparément avant d’être présentés comme acquis.

### Premier noyau Rust/WebAssembly mesuré

Un noyau expérimental Rust calcule par lots le vecteur numérique de classement des états : paliers atteints, objectifs atteints, nombre d’événements bénéficiaires, réclamations en attente, valeur économique, dépenses et profondeur. Il ne fait ni découverte métier, ni transition, ni recherche, et n’est pas intégré au moteur de production.

Workflow [52491144147](https://github.com/Keryas777/losp-roster-service/actions/runs/52491144147) : tests Rust natifs réussis, compilation wasm32-unknown-unknown réussie, égalité exacte des vecteurs JavaScript/WASM sur 4 000 états, 12 événements et 288 seuils.

| Mesure synthétique | JavaScript | Rust/WASM |
|---|---:|---:|
| Médiane | 1,796 ms | 0,643 ms avec copie TypedArray |
| P95 | 2,511 ms | 1,140 ms avec copie TypedArray |
| Maximum | 2,511 ms | 1,140 ms avec copie TypedArray |
| Initialisation WASM | — | 3,083 ms |
| Taille du module | — | 24 472 octets |
| Mémoire linéaire | — | 1 114 112 octets |

Le calcul WASM seul a une médiane de 0,592 ms. Le résultat inclut le transfert TypedArray et reste un microbenchmark synthétique. Il ne démontre aucun facteur d’accélération globale du planificateur. Le module et le résultat brut sont conservés comme artefacts du workflow pendant 14 jours.

### Profilage métier et mémoire

Le profil opt-in de production n’a pas encore été exploité sur un snapshot personnel. Aucun nouveau snapshot n’a été collecté. La candidate d’instrumentation de l’application peut résumer les appels de découverte, les réanalyses d’événements et le modèle construit, mais il reste à séparer sur un scénario métier représentatif le coût des fonctions synchrones appelées dans le pont Worker.

Les mesures RSS, heap et ArrayBuffers restent des mesures Node lorsque le runtime est Node. Aucun chiffre Safari n’est affiché ou inféré.

### Prévisualisation privée

Aucune nouvelle prévisualisation n’a été créée et aucun lien n’est disponible. Le compte Cloudflare contient déjà un Worker maddoxx-v32-preview et une application Access propriétaire; ils n’ont pas été modifiés. V415 et sa route n’ont pas servi de laboratoire.

La création d’un Worker ou d’un hôte séparé reste suspendue à la vérification d’un plafond de dépense réellement bloquant ou à la confirmation que l’usage additionnel restera dans un forfait sans coût. La lecture Cloudflare du profil/abonnement de facturation a échoué à répondre lors des tentatives de qualification; aucun déploiement n’a été effectué sur la base d’une simple supposition de gratuité. Un laboratoire statique synthétique protégé par Access reste à préparer dans une infrastructure dont l’absence de frais peut être vérifiée.

### Calcul distant

Les pages officielles Cloudflare vérifiées le 29 décembre indiquent que les Workers Free ordinaires sont limités à 10 ms CPU par requête; Durable Objects sont disponibles sur Free avec SQLite, 100 000 requêtes/jour et 13 000 GB-s/jour. Le tarif précise que les 128 MB sont facturés pour la durée murale active et qu’un dépassement sur Free peut faire échouer des opérations. Le plafond de 30 secondes CPU par invocation est documenté par défaut; l’augmentation à cinq minutes doit être qualifiée pour le compte et le forfait réellement disponibles.

Sources officielles :

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

Ces plafonds publiés ne démontrent pas les droits effectifs du compte connecté ni la marge disponible après consommation des autres services LoSP. Aucun Durable Object, binding, Queue, Workflow ou Container n’a été créé. Aucun test distant n’a été lancé.

### Recette iPhone — protocole préparé

1. Ouvrir le lien privé seulement après disponibilité d’une prévisualisation protégée et vérifier le domaine Access.
2. Choisir le scénario synthétique A, budget 1 200; noter le premier chargement et le premier calcul.
3. Rejouer A sans recharger, pour mesurer le chaud.
4. Essayer B, C, D cascade, puis E, avec 1 200 puis 5 000 transitions.
5. Pendant la recherche, faire défiler, changer d’onglet, revenir, puis annuler.
6. Lancer une recherche, changer rapidement le palier et confirmer que l’ancienne réponse ne remplace pas la nouvelle.
7. Répéter trois fois les recherches froides/chaudes; copier le relevé de chaque exécution.
8. Noter les rechargements Safari, chauffe, baisse de fluidité, délai de reprise et mémoire uniquement si Safari fournit effectivement une mesure.
9. Ne pas utiliser de données personnelles dans cette première passe.
10. Transmettre les relevés bruts avant toute conclusion sur la compatibilité iPhone.

Une exécution iPhone physique n’a pas été réalisée par ce chantier.

### Axes non qualifiés

Aucun résultat n’est encore produit pour V1.0 appariée à la V1.1 dans ce nouvel environnement, Rust natif en benchmark intégré, WASM SIMD, tables de transposition, dominance mathématiquement sûre, Branch and Bound, capitalisation des recherches, calcul parallèle, GPU, précompilation MSF, ou infrastructures distantes. Ces axes restent ouverts; le microbenchmark WASM ne les remplace pas.

Les 152 réponses brutes de la consultation multi-IA ne se trouvent pas dans le dépôt. Le registre conserve une consolidation des familles, sans prétendre avoir archivé ces textes originaux.

### Reprise exacte

- Branche de travail : work/maddoxx-calculation-engine-v10-20261228.
- PR #326 : ouverte, brouillon, non fusionnée.
- Worker de production vérifié : V415, 54cb7903-438a-4343-a527-97712b20c436, 100 %, 33 bindings, 4 crons.
- Candidate Worker : modules et tests sous public/event-planner/lib/strategy-search-* et tests/event-planner/strategy-worker-client.test.js.
- Prototype Rust/WASM : experiments/maddoxx-v11-bis/rank-kernel/; workflow maddoxx-v11-bis-rust-wasm.yml.
- Dernier artefact mesuré : workflow 52491144147.
- Suites terminées : Event planner 514/514, Chromium/WebKit réussi, fiabilité des collectes réussi, Worker/OAuth 1 305/1 310 avec cinq échecs historiques.
- Aucun déploiement de prévisualisation; aucune recette iPhone.
- Prochaine action recommandée : mesurer la découverte métier véritable, puis préparer le laboratoire synthétique privé sans accès aux API personnelles; débloquer le déploiement seulement après vérification de la garantie 0 €.


## Addendum — 30 décembre 2026

### Mesure du vrai rappel métier `dynamicDiscover`

Le run [52785694212](https://github.com/Keryas777/losp-roster-service/actions/runs/52785694212) utilise huit événements, 72 lignes de roster synthétiques, `maxStates=24`, jusqu’à 20 000 transitions et deux répétitions par cas. Aucune donnée personnelle n’a été utilisée. Les sorties de stratégies sont comparées exactement entre l’analyse sans cache et l’analyse avec cache au même budget.

| Budget | Analyse | Temps total médian | Appels de découverte | Événements réanalysés | Temps d’analyse événementielle | Temps de découverte |
|---:|---|---:|---:|---:|---:|---:|
| 10 000 | Sans cache | 693 ms | 35 | 280 | 227 ms | 642 ms |
| 10 000 | Cache, capacité 1 | 473 ms | 35 | 8 | 11 ms | 418 ms |
| 20 000 | Sans cache | 1 131 ms | 59 | 472 | 362 ms | 1 036 ms |
| 20 000 | Cache, capacité 1 | 799 ms | 59 | 8 | 12 ms | 688 ms |

Au budget 20 000, le cache réduit le temps total de 29 % et les réanalyses de 472 à 8, sans changer les stratégies retournées. La recherche reste tronquée; le meilleur résultat synthétique atteint trois paliers et n’atteint pas le palier cible. Ce benchmark quantifie le coût métier, pas une mesure iPhone.

Les capacités 2, 4 et 8 n’ont apporté aucun hit supplémentaire par rapport à la capacité 1 dans ces scénarios. Leurs mesures mémoire sont proches et varient d’un essai à l’autre. Le défaut de production reste inchangé à 4 : les scénarios synthétiques n’établissent pas que le roster et les reçus réels auront le même nombre de signatures répétées.

### Noyau Rust/WASM au budget de beam actuel

Le run [52784839758](https://github.com/Keryas777/losp-roster-service/actions/runs/52784839758) teste le classement exact de 12 événements et 288 paliers. Les vecteurs JavaScript et WASM concordent. Les temps médians incluent la copie TypedArray côté WASM :

| États classés | JavaScript | WASM avec copie | Lecture |
|---:|---:|---:|---|
| 24 | 0,281 ms | 0,025 ms | gain relatif élevé, environ 0,256 ms par appel |
| 256 | 0,218 ms | 0,084 ms | environ ×2,6 |
| 1 024 | 0,878 ms | 0,335 ms | environ ×2,6 |
| 4 000 | 2,348 ms | 0,930 ms | environ ×2,5 |

L’initialisation WASM mesurée sur ce run vaut 0,312 ms; le module fait 24 472 octets et sa mémoire linéaire 1 114 112 octets. À la largeur courante de 24 états, le gain d’un appel est trop petit pour justifier une intégration immédiate, et l’expérience n’inclut ni transitions récursives ni `dynamicDiscover`. Le noyau reste une piste pour de larges frontiers; le moteur de production conserve JavaScript.

### Coordination et version privée

La PR #327 a déployé le Worker et le moteur JavaScript optimisé depuis `d4f026bbc13696e3d79a85d58c6527de8aaa9dca`. Le blob de `strategy-optimizer.js` est identique dans les deux branches (`0d489dfd9b066195aa111c87ca1b6ccd9686a129)); le déploiement n’a pas modifié la PR #326.

Cloudflare sert maintenant V418 (`5076fd2e-b573-475b-b600-ee9093b2f24c`) à 100 %. Le contrôle post-déploiement a vérifié la santé, la protection de `/admin/events-planner`, les 33 bindings et les quatre crons. V417 reste dans l’historique pour retour arrière. La recette physique sur iPhone reste nécessaire pour qualifier la fluidité avec les données et événements réels du propriétaire.
