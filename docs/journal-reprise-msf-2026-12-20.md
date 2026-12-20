# Journal de reprise MSF — 20 décembre 2026

## Point de sauvegarde

Base `3c6ae04361a042b35e7fe3f1a5db9fe6927c8f74` sur main. Les PR 284 et 285
sont fusionnées. Le déploiement contrôlé 65 a réussi sur cette base.
Cloudflare indiquait la version `ca70af6d-4338-47c6-b285-528c9572db83` à 100 %,
33 bindings et quatre crons. Recontrôler ces valeurs avant toute publication.
Le dépôt msf était sur `aeeac83d2b0dbd2e4a6388f2245e8b643fe13c90`. Les autres
chantiers restent inchangés.

L’environnement précédent est encore accessible sous `/tmp/msf-resume`.
Les 23 fichiers de code, tests, données et documentation comparés à main
avaient les mêmes empreintes Git. Les modifications du vieux clone local
`losp` correspondent à une base antérieure, déjà dépassée par main.
Les exports privés et fichiers de travail ne sont pas publiés. Les sources
statiques de progression sont conservées sous contrôle dans le référentiel
versionné et les exports vérifiés restent dans les archives R2 autorisées.

## Acquis

- Référentiel et lecteur commun dans `public/msf-universal-reference.js`,
  classification dans `public/scopely-resource-types.js`.
- Génération et localisations dans `tools/build-msf-universal-reference.py`
  et `tools/download-msf-localizations.py`.
- Progression dans `tools/build-msf-progression-reference.mjs`,
  `tools/msf-progression-paths.mjs`, `tools/msf-reference-archive-extract.mjs`.
  Onze tables et les capacités ISO-8 archivées ont été extraites. Les 20
  identifiants de coûts ont 165 usages indexés. Les coûts de fusion ISO-8
  restent indisponibles dans l’archive examinée.
- Audit reproductible dans `tools/audit-msf-universal-coverage.mjs`.
  Résultats agrégés dans `docs/qualification-couverture-msf-2026-12-20.md`.
  Les critères de nom localisé, nom archivé, identité confirmée et candidat
  restent séparés. Aucune quantité détenue individuelle n’est publiée.
- Intégration de l’explorateur dans `public/admin-scopely-explorer.js`.
  Le lecteur expose les usages de progression sans appel Scopely.
- Tests ciblés progression, références et couverture réussis. Cinq échecs
  historiques de la suite globale demeuraient présents sur les tests DD9 et
  de budgets différentiels.

## Suite

Terminer la qualification privée de l’explorateur via Cloudflare Access,
avec la procédure normale autorisée. Vérifier les noms, images, détails de
progression, recherche, filtres, export privé et JSON originaux sur un inventaire
archivé, sans collecte directe supplémentaire. Ne conserver aucun code de
connexion ni aucune donnée personnelle dans GitHub.

Examiner les améliorations de couverture réellement possibles depuis les
archives autorisées avant de demander de nouvelles collectes. La signification
de PD et les soldes personnels restent non démontrés. Ne pas modifier les
moteurs Maddoxx et Codex. L’analyse des trois fichiers Unity WebGL reste
suspendue. Sauvegarder chaque avancée qualifiée dans cette branche.
