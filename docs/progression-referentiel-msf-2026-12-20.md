# Progression du référentiel universel MSF

## Sources et portée

Les archives R2 des onze routes `game/v1/upgradeData` documentées dans
`tools/msf-progression-paths.mjs` et de `game/v1/iso8Abilities` alimentent
la référence. Les pointeurs et reçus ont été contrôlés. Les empreintes SHA-256
sémantiques des douze réponses JSON concordent après suppression des champs
variables `meta.asOf` et `meta.hashes`. Le connecteur restitue du JSON décodé.
L’exporteur avec binding R2 contrôle également les octets originaux.

Les 20 identifiants présents dans les coûts sont reliés à 165 occurrences.
Trois identifiants auparavant connus uniquement par leur clé de localisation
sont confirmés par une définition de coût. Leurs illustrations officielles
sont désormais référencées. Leur décodage graphique reste à contrôler.
`iso8FuseCosts` n’a pas été retrouvé au chemin archivé examiné. Aucun coût
de fusion n’est déduit de cette absence.

## Interfaces

`createUniversalReferenceReader` expose `progression(rule)` pour une table,
`progression()` pour le document complet et `iso8Abilities()` pour les
descriptions et icônes ISO-8 disponibles dans l’archive. Les descriptions
de cette dernière source sont en anglais. Le lecteur ne traduit pas leur texte.
Les données sont chargées à la demande.

Les entrées de coût utilisent `item` comme identifiant de ressource. Une
quantité absente reste absente. `xpReward` décrit l’expérience d’un module,
pas une quantité détenue. Les tables dont le nom contient `Total` restent
cumulatives. Les autres tables conservent leur structure et leurs niveaux
d’origine. Une entrée de coût ne constitue pas un solde personnel.

`resource(id)` ajoute `progressionUses` depuis un index inverse compact.
Chaque usage contient la table et le chemin exact de la valeur. L’explorateur
affiche les premiers usages dans le détail de la ressource. Les autres restent
accessibles par le lecteur. Le chargement de l’index est partagé et son absence
ne bloque pas les références existantes.

Maddoxx peut exploiter les tables de coûts, prérequis, étoiles et XP. Le Codex
peut exploiter les capacités ISO-8. Les moteurs de ces modules restent inchangés.

## Reproduction

Utiliser `readVerifiedProgressionDefinition(bucket,path)` de
`tools/msf-reference-archive-extract.mjs` avec un binding R2 autorisé et un
chemin de `PROGRESSION_PATHS`. Cette fonction lit une définition à la fois,
vérifie le reçu, la rétention et le SHA-256 des octets. Enregistrer chaque
résultat sous le dernier segment du chemin suivi de `.json` dans un répertoire
privé. Ne jamais utiliser un chemin joueur.

```sh
node tools/build-msf-progression-reference.mjs /chemin/prive public/msf-reference/v1
node --test tests/msf-progression-reference.test.mjs tests/msf-universal-reference.test.mjs
```

Le générateur exige toutes les sources attendues, vérifie les empreintes
sémantiques et préserve les noms localisés déjà établis. Comparer les
modifications et les divergences avant publication. Le fichier d’index ne
contient aucune donnée personnelle.
