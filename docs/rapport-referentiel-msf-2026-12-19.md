# Référentiel commun MSF et Explorateur Scopely

## Reprise

La branche principale examinée est `9eb9e0aec80e9629cc88c015ebe699eabe9fbd46`.
La PR 270 est fusionnée. Le déploiement contrôlé 58 a réussi sur ce SHA.
Cloudflare indiquait la version `4f1c0563-2fb2-4d25-acb0-93e7c11fc7a6` à 100 %,
33 bindings et quatre crons. L’application Access de `/admin` existait avec
une politique. Les autres PR ouvertes ont été laissées intactes.

Le rapport privé V341 et la cartographie V333 ont été retrouvés. Les scripts
d’analyse Unity existants ont été conservés. Le framework fourni porte une
extension gzip mais contient du JavaScript déjà décompressé, de SHA-256
`fe355449318734f471ef44af956d72087b8b130a8d6312697b4262800f539331`.
Les pièces DATA et WASM de cette conversation sont indisponibles. Les
résultats IL2CPP et UnityFS du rapport V341 sont des résultats antérieurs.
Aucune nouvelle analyse de ces deux fichiers n’est revendiquée.

## Architecture

Le modèle partagé se trouve dans `public/scopely-resource-types.js`.
`src/msf-resource-reference.js` réunit le catalogue LoSP déjà utilisé par le
planificateur et les références publiques vérifiées dans les archives R2.
L’interface `readResourceReference` ne reçoit aucune quantité personnelle.
La lecture réutilise les pointeurs, reçus, contrôles SHA-256 et délais de
conservation existants. Les réponses localisées explicitement en français et
anglais proviennent du cache existant. Le nom sans langue déclarée reste
identifié comme nom archivé. Les traductions LoSP conservent leur provenance.

Les relations directCost et flatCost représentent des coûts statiques. Les
références imbriquées sont reprises lorsque leur identifiant est fourni.
Le classement par préfixe reste indicatif. Une image n’est affichée que si
une URL HTTPS du domaine officiel est présente dans la référence. Une image
absente produit un emplacement neutre. Aucun solde ni donnée de compte
n’est publié dans le modèle.

Aucun nouvel espace de stockage n’est créé. Les archives de jeu existantes
et leur synchronisation différentielle assurent la persistance et la
réactualisation dans les limites de rétention. Les références manquantes
restent inconnues. Le cache ponctuel conserve sa durée de 30 jours.
Le modèle constitue une interface logique commune. Il ne garantit pas une
couverture exhaustive du catalogue officiel.

## Audit des archives

Une lecture des manifestes personnels complets encore valides a fourni
16 245 lignes et 2 742 identifiants distincts dans 12 manifestes.
Aucune quantité par joueur ni identité de compte n’est incluse dans ce rapport.
Les métadonnées des pointeurs de jeu et de leurs reçus ont été rapprochées
par identifiant exact. Trois recherches ont retourné HTTP 404. La couverture
ci-dessous est une mesure des métadonnées accessibles, avant validation
des octets par le lecteur de production. Elle peut donc dépasser la couverture
effectivement lisible après contrôle de rétention et de SHA-256.

| Mesure | Catalogue LoSP initial | Après rapprochement des métadonnées |
| --- | ---: | ---: |
| Références distinctes, catalogue et archives réunis | 15 | 1 294 |
| Noms français explicitement étiquetés | 15 | 15 |
| Noms anglais explicitement étiquetés | 13 | 13 |
| Noms archivés sans langue déclarée | 0 | 1 294 |
| Illustrations officielles référencées | 4 | 1 294 |
| Références avec coût direct | 0 | 8 |
| Identifiants d’inventaire nommés | 4 / 2 742 | 1 278 / 2 742 |
| Lignes d’inventaire nommées | 43 / 16 245 | 9 526 / 16 245 |

La couverture des identifiants est de 46,61 % et celle des lignes de 58,64 %.
Les noms archivés peuvent coexister avec les noms localisés. Les étiquettes
françaises du catalogue LoSP sont des traductions LoSP, pas nécessairement
des libellés officiels Scopely.

| Catégorie indicative | Références |
| --- | ---: |
| Monnaies | 10 |
| Entraînement | 4 |
| Équipement | 338 |
| Capacités | 69 |
| Fragments | 110 |
| ISO-8 | 108 |
| Étoiles rouges | 379 |
| Cosmétiques | 275 |
| Indéterminée | 1 |

La classification dépend parfois du préfixe et ne constitue pas une preuve
de fonction. Les 8 coûts directs sont des références de fabrication
observées dans les données examinées. Aucune couverture complète des recettes,
origines, restrictions ou récompenses n’est établie.

## Quatre identifiants signalés

| Identifiant | Nom archivé | Illustration |
| --- | --- | --- |
| CONSUMABLE_XPLVL20 | L1 Training Module | Icône officielle référencée |
| GEAR_GREEN_BIO_MAT_B2 | X-Rays | Icône officielle référencée |
| GEAR_BLUE_SKILL_MAT_C3 | Improved Confidential Dossiers | Icône officielle référencée |
| GEAR_GREEN_DAMAGE_MAT | S.T.R.I.K.E. Tactics Manual | Icône officielle référencée |

Le catalogue LoSP fournit « Module d’entraînement N1 » pour le premier.
Les trois autres noms français n’ont pas été établis dans les sources
examinées. L’interface montre le nom archivé et rend les détails accessibles.
La présence d’une URL ne prouve pas sa disponibilité réseau sur chaque mobile.

## Identifiants supplémentaires

Les 440 identifiants de la cartographie précédente ont été rapprochés.
Les 94 références PD et les deux cadres déjà établis sont conservés.
Les 344 autres restent sans pointeur validé dans cette cartographie.
Le développement littéral de PD et la signification des suffixes ne sont
pas démontrés. Les indicateurs characterId, noInv et noDeco étayent
l’interprétation de portrait probable. Les quantités dupliquées ne sont
jamais additionnées. La cartographie détaillée est remise séparément en privé.

## Explorateur

Le rapprochement R2 démarre après chargement d’un inventaire, pour les
références distinctes. Il ne déclenche aucun appel Scopely. Les recherches
localisées explicites restent disponibles avec les contrôles existants.
La liste est paginée par 100 lignes, avec illustrations différées, quantité
sur une ligne et détails dépliables. Les filtres portent sur la catégorie,
la sous-catégorie, le texte et la quantité. Une provenance commune apparaît
au niveau de l’inventaire. Les réponses originales et l’export privé restent
accessibles. Les données personnelles restent en mémoire de la page.

Les fonctions de lecture commune pourront être utilisées par Maddoxx et
le Codex après qualification de leurs propres intégrations. Leurs moteurs,
les collecteurs, les règles OAuth et les crons sont inchangés.

## Portefeuille et client Unity

Les routes documentées examinées restent inventaire, fiche de joueur,
fiches de jeu et coûts. Aucun portefeuille exhaustif autorisé n’a été
démontré. Un coût ou une récompense ne constitue pas un solde. Une valeur
absente reste inconnue. Les noms de méthodes IL2CPP du rapport V341
ne démontrent aucun endpoint dynamique accessible.

L’inspection actuelle du framework confirme sa signature et son empreinte.
Les formats UnityWebData, UnityFS, IL2CPP et WASM sont décrits dans le rapport
V341. Les fichiers DATA et WASM doivent être fournis de nouveau pour une
nouvelle analyse structurelle. Aucun client authentifié n’a été exécuté.

## Reproduction et qualification

Le script `tools/audit-msf-resource-reference.mjs` produit uniquement des
agrégats à partir de preuves publiques autorisées et d’un fichier privé
d’effectifs par identifiant. Les deux entrées restent hors du dépôt.

```sh
node tools/audit-msf-resource-reference.mjs --evidence /chemin/prive/evidence.jsonl --inventory /chemin/prive/inventory-counts.jsonl
node --test tests/*.test.mjs tests/event-planner/*.test.js
```

Le lecteur de production vérifie les reçus, la date et l’empreinte des octets
R2. Le transport d’audit utilisé ici interprète le JSON et ne permet pas de
recalculer cette empreinte sur les octets originaux. Les résultats d’audit
sont donc une borne de disponibilité des métadonnées. Le nombre de divergences
entre réponses localisées n’est pas établi. Aucun nouveau nom français n’a
été inventé.

La suite locale a donné 1 155 réussites sur 1 160 tests. Les cinq échecs
étaient identiques à ceux de la référence locale 1 152 sur 1 157.
Les tests ciblés de références et d’autorisation ont réussi. Les tests
Chromium et WebKit ont réussi dans le workflow mobile GitHub 50553067657
après relance du test WebKit affecté par une erreur réseau du planificateur.
La PR 279 a été fusionnée au SHA 2a517f536bd842c3ee0edd57f19255531fd67aef.
Le déploiement contrôlé 59 a réussi avec la version Cloudflare
a2efd5c3-6ef6-4418-b96b-5431d9d65550. Une session Access est nécessaire
pour vérifier les données privées en production.

L’explorateur est accessible à
https://losp-roster-service.deliriousfan7.workers.dev/admin/scopely-explorer
après authentification Access. La validation physique Safari iPhone reste
à effectuer par le propriétaire. Vérifier particulièrement les quatre
ressources, l’absence de défilement horizontal, la recherche, les filtres,
l’export et la consultation des JSON originaux.
