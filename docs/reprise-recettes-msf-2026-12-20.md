# Reprise des recettes MSF — 20 décembre 2026

## État sauvegardé

La branche part de main `3c6ae04361a042b35e7fe3f1a5db9fe6927c8f74`. Les PR 281 à 285 sont fusionnées. Les rapports du référentiel universel, de progression et de couverture sont dans docs. Aucun fichier Unity n’a été ouvert.

Cloudflare signale la version `ca70af6d-4338-47c6-b285-528c9572db83` à 100 %, numéro 370. Les quatre crons et les bindings existants ont été consultés en lecture seule.

## Analyse des recettes du snapshot

Les 64 partitions d’objets et les 16 partitions de personnages du SHA de départ contiennent 18 781 entrées, 527 personnages, 10 540 paliers et 63 240 emplacements. Les 9 381 identifiants distincts d’emplacement sont présents. 9 372 ont une recette directe et une recette à plat. Les neuf autres sont des objets de base ou des références à vérifier.

Les recettes directes contiennent 35 867 relations. Une expansion naïve des seuls coûts directs diffère des coûts à plat pour 7 990 recettes. Les matériaux intermédiaires ne disposent pas tous de leur recette dans le snapshot. Les objets des archives `/game/v1/items/{id}` peuvent contenir ces recettes manquantes. La première vérification en lecture seule a confirmé des coûts intermédiaires pour deux matériaux mystiques.

## Suite

Exploiter les pointeurs et reçus R2 des objets intermédiaires, contrôler les empreintes sémantiques et conserver la provenance. Vérifier les écarts avec les coûts à plat avant de publier. Prévoir une expansion multi-équipements sans double comptage. Tester sur les données du snapshot et vérifier les workflows avant publication. Aucun appel Scopely n’est nécessaire pour cette recherche.

La qualification privée du navigateur reste soumise à une session Cloudflare Access valide. Aucun code de connexion ne doit être enregistré.
