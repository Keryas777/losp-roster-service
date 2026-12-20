# Recettes MSF et reprise du 20 décembre 2026

## État récupéré

Main initial `3c6ae04361a042b35e7fe3f1a5db9fe6927c8f74`. PR 281 à 285 fusionnées. Les rapports du référentiel, de progression et de couverture sont conservés. Version Cloudflare observée avant ces travaux `ca70af6d-4338-47c6-b285-528c9572db83` à 100 %, numéro 370, quatre crons. Les moteurs Maddoxx et Codex, les collecteurs et OAuth restent inchangés.

## Recettes intermédiaires

Le snapshot contient 18 781 ressources, 527 personnages, 10 540 paliers et 63 240 emplacements. Parmi 9 381 identifiants distincts d’emplacement, 9 372 ont des coûts directs et à plat. La comparaison initiale donnait 7 990 divergences lors du développement des coûts directs.

Les archives R2 des routes `/game/v1/items/{id}` ont fourni 267 recettes intermédiaires supplémentaires. 276 objets ont été consultés en lecture seule, dont neuf sans coût direct. Les reçus et empreintes sémantiques V2 concordent. Les octets originaux ne sont pas exposés par le connecteur utilisé pour cette extraction. Les sources, dates et empreintes sont enregistrées avec chaque nouvelle recette. Aucun appel Scopely n’a été effectué.

Après intégration, les 9 372 coûts développés correspondent aux coûts à plat archivés. Le snapshot contient 9 639 recettes directes. Les liens de composants sont mutualisés dans les partitions existantes. Les noms et les illustrations n’ont pas été modifiés par cette opération.

## Reproduction

```sh
node tools/apply-msf-item-recipes.mjs tools/data/msf-item-recipe-evidence-20261220.json public/msf-reference/v1
node tools/audit-msf-recipe-graph.mjs
node --test tests/msf-recipe-graph.test.mjs tests/msf-universal-reference.test.mjs tests/msf-progression-reference.test.mjs
```

Le premier outil est idempotent. Il refuse les conflits et les ingrédients inconnus. Le lecteur R2 `readVerifiedItemRecipeDefinition` permet une nouvelle extraction avec contrôle des octets originaux, du reçu et de la rétention. Les données de preuve concernent uniquement des définitions de jeu.

Le lecteur partagé expose `expandResourceRecipes` pour agréger plusieurs besoins. Les recherches sont mutualisées. Les coûts à plat ne sont jamais additionnés aux coûts directs. Les cycles, références inconnues et quantités invalides restent signalés.

## Qualification et limites

L’audit de couverture de la PR 285 reste la référence pour les inventaires privés. Son périmètre comptait 2 742 identifiants et 16 245 lignes, distinct des 16 236 lignes de la campagne précédente. Les trois fichiers Unity sont exclus. La qualification privée du navigateur exige une session Cloudflare Access du propriétaire. La validation physique iPhone reste à réaliser.

L’explorateur est accessible à `https://losp-roster-service.deliriousfan7.workers.dev/admin/scopely-explorer` après authentification normale. Aucun code de connexion ne doit être conservé.
