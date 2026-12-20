# Référentiel universel MSF

## Organisation

Les données publiques versionnées se trouvent dans `public/msf-reference/v1`.
Les 64 partitions d’objets et les 16 partitions de personnages utilisent le
hachage FNV-1a des identifiants ASCII. Le lecteur charge chaque partition à la
demande et la réutilise. Le Worker emploie la liaison d’assets existante et
l’explorateur conserve son accès autorisé aux archives R2 en secours. Aucun
solde, identifiant de compte, jeton ou quantité détenue ne figure dans ces
fichiers. Les quantités des recettes sont des coûts statiques.

`public/msf-universal-reference.js` expose le lecteur, la normalisation, les
libellés dérivés et l’expansion des recettes directes. `characterGear(id)`
retourne les paliers et les six emplacements ordonnés sous forme de paires
identifiant et niveau requis. `resource(id)` renvoie une référence normalisée.
Les rôles des équipements proviennent des emplacements et des recettes
documentés. Un même objet peut être équipable et servir d’ingrédient.
Les filtres tiennent compte de ces deux usages. Les coûts directs et les
coûts à plat sont deux représentations alternatives.
L’expansion ne les additionne jamais. Les feuilles sans preuve de matériau
élémentaire et les cycles sont signalés séparément.

Maddoxx pourra lire les emplacements et appeler l’expansion avec le lecteur
comme fonction de résolution. Le Codex pourra lire noms, descriptions,
illustrations et relations. Aucun moteur de ces modules n’est modifié ici.

## Sources et qualification

Les fiches de jeu archivées fournissent les pièces, statistiques et coûts
directs ou à plat. Les listes de personnages donnent les associations
`starItems`, et les fiches avec `costumes=full` donnent les associations de
costumes. Les fichiers de localisation officiels sont indiqués dans
`localization-sources.json`. Les clés et tables effectivement utilisées sont
conservées par objet. Les fichiers téléchargés sont vérifiés par le MD5 présent
dans leur nom officiel. Le lien vers une clé de localisation seule constitue
un candidat tant que l’identifiant n’a pas été confirmé par une définition
de jeu. Un libellé construit depuis le personnage associé est explicitement
signalé comme dérivé. Le sens exact de PD demeure non confirmé.

Les URL d’images proviennent des champs de jeu et restent limitées au domaine
officiel. Un contrôle réseau et un décodage ont été réalisés sur les URL
associées aux inventaires étudiés et aux références antérieures. Le champ
`imageCheck` décrit ce contrôle ponctuel. Il ne garantit pas la disponibilité
future ni une vérification visuelle de chaque image.

## État du jeu de données

18 781 entrées sont présentes, dont 15 804 identifiants observés dans les
définitions de jeu et 2 977 candidats issus de clés de localisation.
12 634 entrées disposent d’un nom français et anglais. 10 702 ont une URL
d’image officielle référencée. 9 372 pièces disposent d’un coût direct et
d’un coût à plat. 527 personnages ont 20 paliers de six emplacements.
Les 1 305 URL contrôlées ont été décodées, avec une vérification visuelle
séparée pour les quatre ressources signalées. Les autres URL n’ont pas été
testées systématiquement. Les liens de personnage ne prouvent pas à eux seuls
la nature d’un objet PD.

## Mise à jour reproductible

Les exports doivent provenir des archives de jeu autorisées. Le module
`tools/msf-reference-archive-extract.mjs` lit les pointeurs et reçus,
contrôle leur cohérence, la rétention et le SHA-256 du contenu avant
d’extraire les définitions. Il ne lit aucun chemin de joueur et n’écrit rien.
L’export peut être organisé en fichiers `gear-*.json`, `costumes-*.json` et
`star-links.json` dans un répertoire de travail privé. Chaque appel doit
respecter le budget de sous-requêtes de l’environnement utilisé.

Le manifeste de localisations est la réponse archivée de
`/game/v1/localizations/{tableId}`, avec ses URL et sa provenance.
`tools/download-msf-localizations.py` accepte `--manifest` et `--output`.
Le générateur accepte ensuite `--input`, `--output` et, si disponibles,
`--evidence` et `--image-checks`. L’option `--inventory` sert uniquement
aux mesures locales et n’est pas nécessaire à la génération. `--metrics`
écrit les résultats de mesure à l’emplacement choisi.

```sh
python3 tools/download-msf-localizations.py --manifest /chemin/prive/localization-manifest.json --output /chemin/prive
python3 tools/build-msf-universal-reference.py --input /chemin/prive --output public/msf-reference/v1 --metrics /chemin/prive/metrics.json
node --test tests/msf-universal-reference.test.mjs
```

Comparer les partitions et les divergences avant une publication contrôlée.
Une mise à jour des archives R2 ne modifie pas automatiquement le snapshot
versionné. Les correspondances ponctuelles continuent d’utiliser le cache
bilingue existant. Les données originales et la politique de rétention des
archives restent inchangées.
