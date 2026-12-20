# Qualification complémentaire Scopely par les archives R2

## Méthode

Lecture seule des manifestes privés `player-extras` et de leurs réponses originales par le connecteur Cloudflare autorisé. Aucun appel Scopely supplémentaire, aucune modification des archives, aucun jeton ni solde personnel publié. Les résultats ci-dessous sont agrégés.

## Résultats du 20 décembre 2026

- 12 manifestes d’inventaire et 12 réponses originales, 16 288 lignes au total.
- 12 empreintes SHA-256 vérifiées, aucune empreinte manquante ou différente.
- Deux instantanés annoncent chacun 1 424 lignes et contiennent chacun 1 424 lignes, 1 423 identifiants distincts et un doublon conservé.
- Pour chacun de ces deux instantanés, les métadonnées indiquent une page avec `perPage=10000` et `perTotal=1424`. Le collecteur a enregistré une requête fournisseur par instantané. Les durées enregistrées étaient 2 095 ms et 5 144 ms.
- La recherche récursive des chaînes exactes SC, HC, ISO8-TIER-0-CURRENCY et ISO8-TIER-1-A-CURRENCY dans les lignes des 12 réponses ne trouve aucune occurrence. Aucun nombre des lignes dans l’intervalle de référence 648 760 000 à 648 780 000 n’y figure. Ce constat est limité aux archives examinées.
- Les quantités d’inventaire restent distinctes des soldes personnels. L’identité du compte de référence n’a pas été rapprochée par pseudonyme.

## Limites

Cette qualification confirme l’intégrité des données réellement archivées et le fonctionnement antérieur du collecteur en une requête pour ces instantanés. Elle ne démontre pas une collecte en direct depuis l’interface privée après publication, ni l’identité du compte correspondant à une capture donnée. Les soldes personnels restent à qualifier via une route autorisée qui les expose.

## Publication

La correction de pagination a été fusionnée par la PR 294 et publiée par le déploiement contrôlé 69. Les modifications ultérieures sont conservées sur main. Au moment du contrôle, Cloudflare indiquait la version 2af7442e-1364-4f81-8c0b-2a5653693df4 à 100 %, 33 bindings et quatre crons. Le déploiement 70 est également signalé réussi par GitHub Actions. L’UUID actif observé ne correspond pas à celui du journal du déploiement 70.

## Reproduction

Lister les préfixes de `roster-batches/v1/player-extras/` dans le bucket autorisé, lire les manifestes `personal-inventory/self/latest.json`, puis vérifier les pages et SHA-256 indiqués. Comparer les lignes originales avec `perTotal` et compter séparément les identifiants distincts. Ne publier ni les préfixes privés ni les quantités.
