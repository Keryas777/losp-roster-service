# Explorateur Scopely — récupération exhaustive

## Reprise

Base examinée 196ce2b5e49b2c7664d4d2fba3571479368a52d0, après la PR 293. Les référentiels, collecteurs et règles d’autorisation existants sont conservés.

Le Worker limitait chaque lot à deux pages de 100 par défaut. L’interface ne poursuivait pas automatiquement les lots. La consultation des archives ne lisait également que deux pages à la fois. Les 400 lignes observées peuvent résulter de deux lots de deux pages. La limite visuelle et la recherche transversale étaient également distinctes de la récupération.

## Correction

L’interface enchaîne les lots de deux pages jusqu’à la fin annoncée par le fournisseur. Ce découpage conserve les protections de durée, de taille et de sous-requêtes du Worker. La taille demandée est configurable et commence à 10 000, valeur déjà utilisée par le collecteur automatique. Elle est réduite en cas de refus de taille ou de réponse trop volumineuse. Le maximum accepté par Scopely reste à mesurer en production.

Les pages sont accumulées sans déduplication des lignes originales. Les métadonnées et les numéros de page sont contrôlés. Un changement d’instantané entraîne une reprise bornée. Les réponses sans total annoncé restent non confirmées. Les erreurs temporaires sont réessayées avec respect de Retry-After. Une annulation conserve les réponses déjà reçues dans la page.

Les archives sont parcourues automatiquement dans le même manifeste R2. La recherche parcourt toutes les réponses originales chargées. Le CSV inclut les lignes sans identifiant et leur JSON original. Un export JSON privé couvre également toutes les routes chargées. La pagination visuelle reste indépendante.

## Qualification

Tests automatisés de pagination sur 1, 100, 400, 1 424, 2 000, 5 000 et 10 000 lignes, avec recherche d’une valeur présente sur la dernière page, conservation des doublons et des valeurs inconnues, vérification des changements de métadonnées et des archives. Les résultats des workflows et du déploiement sont consignés dans le journal de reprise associé à la publication.

## Reproduction

`node --test tests/scopely-pagination.test.mjs tests/admin-scopely-explorer.test.mjs tests/player-extras-archive.test.mjs`

`BROWSER=chromium node tests/admin-scopely-explorer.browser.spec.mjs`

`BROWSER=webkit node tests/admin-scopely-explorer.browser.spec.mjs`

La validation avec un compte réel exige une session Cloudflare Access et une autorisation OAuth existante. Aucune quantité personnelle ne doit figurer dans le dépôt.
