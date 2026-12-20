# Qualification de la couverture MSF — 20 décembre 2026

## Périmètre et méthode

Mesure du snapshot versionné `public/msf-reference/v1` sur les effectifs agrégés
des 12 manifestes privés accessibles lors de l’audit. Aucun identifiant de
compte ni quantité détenue individuelle ne figure dans ce rapport. Les lignes
sont des occurrences d’inventaire, jamais des quantités d’objets possédés.

Le script `tools/audit-msf-universal-coverage.mjs` produit les agrégats globaux et
par catégorie. Les fichiers d’inventaire restent privés. Les données de
référence sont lues localement et aucun appel Scopely n’est effectué.

```sh
node tools/audit-msf-universal-coverage.mjs --inventory /chemin/prive/inventory-counts.jsonl
node --test tests/msf-universal-coverage.test.mjs
```

## Résultats

| Mesure | Identifiants | Lignes |
| --- | ---: | ---: |
| Référence présente | 2734 | 16195 |
| Identifiant confirmé dans une définition de jeu | 2627 | 15394 |
| Candidat de localisation seul | 107 | 801 |
| Nom français, anglais ou archivé | 1506 | 10542 |
| Nom avec identifiant de jeu confirmé | 1399 | 9741 |
| Nom français explicite | 856 | 6926 |
| Nom anglais explicite | 856 | 6926 |
| Nom français avec identifiant de jeu confirmé | 749 | 6125 |
| Nom anglais avec identifiant de jeu confirmé | 749 | 6125 |
| URL officielle référencée | 1294 | 9552 |
| Décodage antérieur enregistré | 1294 | 9552 |
| Description disponible | 413 | 2259 |
| Propriétés structurelles disponibles | 2444 | 13779 |
| Coût direct disponible | 18 | 28 |
| Usage dans les tables de progression | 8 | 91 |
| Champs requis par le statut UI présents | 290 | 1909 |
| Statut UI partiel | 2444 | 14286 |
| Sans référence exploitable selon le statut UI | 8 | 50 |

Dénominateurs communs, 2742 identifiants uniques et 16245 lignes.
Les libellés de personnage dérivés ne sont pas comptés comme traductions
officielles. Les noms archivés sans langue sont comptés séparément des noms
explicitement localisés. Une clé de localisation seule ne confirme pas
l’identifiant du jeu. Le statut UI vérifie certains champs de présentation,
sans garantir la présence des coûts, restrictions ou relations exhaustifs.

Les mesures précédentes annonçaient 1 278 noms sur 2 742. Les définitions de
nom et de qualification diffèrent de celles de cet audit. Les trois identifiants
confirmés par les coûts de progression avaient déjà des noms. Aucun gain de
couverture des noms n’est attribué à cette seule modification.

## Par catégorie

| Catégorie | Identifiants | FR confirmé | EN confirmé | Images décodées auparavant | Description | Coût direct | Usage progression |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Entraînement | 4 | 4 | 4 | 4 | 4 | 0 | 4 |
| Équipement | 352 | 351 | 351 | 351 | 1 | 18 | 0 |
| Capacités | 69 | 69 | 69 | 69 | 69 | 0 | 4 |
| Fragments | 215 | 215 | 215 | 110 | 215 | 0 | 0 |
| Cosmétiques | 1308 | 4 | 4 | 275 | 11 | 0 | 0 |
| ISO-8 | 106 | 106 | 106 | 106 | 106 | 0 | 0 |
| Étoiles rouges | 673 | 0 | 0 | 379 | 0 | 0 | 0 |
| Indéterminé | 8 | 0 | 0 | 0 | 0 | 0 | 0 |
| Modes | 7 | 0 | 0 | 0 | 7 | 0 | 0 |

Les catégories peuvent provenir de conventions de préfixe. Le décodage
enregistré indique un contrôle antérieur des octets, sans vérification visuelle
exhaustive ni garantie de disponibilité actuelle sur mobile.

## Progression

Onze tables archivées relient 20 identifiants à 165 occurrences. Huit de ces
identifiants apparaissent dans le périmètre d’inventaires mesuré. Les usages
conservent leurs chemins et les quantités présentes. Les coûts cumulés,
les récompenses XP et les soldes personnels restent distincts. Les coûts de
fusion ISO-8 absents de l’archive examinée restent inconnus.

Les moteurs Maddoxx et Codex restent inchangés. Les tables et capacités ISO-8
sont accessibles par le lecteur partagé à la demande. Les 18 coûts directs
du tableau concernent uniquement le périmètre d’inventaire mesuré.

## Ressources signalées

| Identifiant | Français | Anglais | Provenance |
| --- | --- | --- | --- |
| CONSUMABLE_XPLVL20 | Module d’entraînement N 1 | L1 Training Module | Localisation consumables, archive de jeu |
| GEAR_GREEN_BIO_MAT_B2 | Rayons X | X-Rays | Localisation gear, archive de jeu |
| GEAR_BLUE_SKILL_MAT_C3 | Chemises confidentielles perfectionnées | Improved Confidential Dossiers | Localisation gear, archive de jeu |
| GEAR_GREEN_DAMAGE_MAT | Manuel tactique du S.T.R.I.K.E. | S.T.R.I.K.E. Tactics Manual | Localisation gear, archive de jeu |

Les quatre références graphiques ont un contrôle de décodage enregistré.
Le manuel tactique porte notamment les statistiques dégâts 67 et concentration
1 dans la référence archivée. Le module fournit de l’XP d’entraînement.
