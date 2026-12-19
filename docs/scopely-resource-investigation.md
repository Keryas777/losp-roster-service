# Exploration Scopely et client MSF 10.5.0

## Périmètre et preuves

Référence de départ 532b74dd765c5bd5b2e8699e93a24e5284b7ede8, PR 267–269. Les réponses personnelles restent dans les archives privées existantes. Aucun solde ne peut être déduit d'un catalogue, d'un coût, d'une récompense ou d'un nom de fichier.

Les fichiers fournis portent une extension gzip mais leurs signatures sont celles de fichiers déjà décompressés. Les scripts `tools/inspect-msf-client.py` et `tools/inspect-msf-unityfs.py` inspectent les copies locales sans exécuter le client. Le second requiert liblz4. Aucun binaire du jeu n'est publié ici.

| Fichier | SHA-256 |
| --- | --- |
| framework.js | fe355449318734f471ef44af956d72087b8b130a8d6312697b4262800f539331 |
| data | 8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d |
| wasm | afc7ca7391af7c5d3ef5526cf150b4c1cd64b46c92f31c97934ca72f10f1666a |

## Analyse du client

Le framework JavaScript de 611 740 octets contient le chargeur Unity, les accès mémoire et les ponts WebAssembly. Il ne contient pas les noms recherchés du portefeuille. Le WASM MVP de 89 487 105 octets contient 1 194 types, 741 imports, 230 536 fonctions définies, 842 exports, une table, une mémoire, des segments d'éléments et 55 249 segments de données. Le code compilé occupe 78 250 662 octets. L'absence de noms lisibles dans le WASM ne prouve pas l'absence de logique correspondante.

Le conteneur UnityWebData inclut data.unity3d, les listes d'assemblages et d'initialisation, boot.config, global-metadata.dat et les ressources Unity par défaut. UnityFS v8, Unity 6000.0.67f1, contient 973 blocs LZ4 et 21 entrées de fichiers pour 127 464 636 octets décompressés. Le scan des blocs ne retrouve pas les identifiants complets PD_DEADPOOL_5 ou ISO8-TIER-0-CURRENCY. Les occurrences isolées de PD_ dans les données graphiques ne sont pas une preuve de ressource.

Les métadonnées IL2CPP v31 donnent les tables de 31 688 types, 234 835 méthodes, 249 045 champs et 40 622 propriétés. Les index permettent de rattacher les méthodes et propriétés aux types déclarants. Les noms de certains champs sont obfusqués. Les relations suivantes viennent des tables, sans désassemblage des corps de méthodes.

- `Seasons.SeasonsManager` déclare `UpdatePlayerBalances`, `UpdateSourceResourceBalance`, `UpdateTargetResourceBalance` et `GetCurrencyConversionModels`. Ce regroupement relie la mise à jour des soldes au mécanisme de conversion des ressources saisonnières au niveau des noms et du type déclarant.
- `ShellTopBar` déclare `GetCurrencyItemFromType`, `ShowCurrencyType`, `GetSkinCurrencyIdFromTopBarCurrencyType` et des méthodes d'affichage de monnaies de mode. `TopBarCurrencyItem` déclare `UpdateValue` et la propriété `AmountAsInt`. Ces éléments indiquent une représentation d'affichage, sans établir le protocole de mise à jour.
- `UniversalCurrencyManager` expose notamment `IsPlayerEntitled`, `Enabled`, `PurchasingEnabled`. Les métadonnées ne donnent pas ici la structure complète des soldes ou une route HTTP.
- `ShellPlayerPortraitSettingsMgr` expose `UnlockedAvatarHashSet`, `UnlockedFramesHashSet`, `PreviewAvatarId` et `PreviewFrameId`, et déclare `SetAvatar` et `SetFrame`. Les portraits et cadres ont des ensembles de déblocage distincts.
- `UnityEngine.Rendering.Universal.UniversalResourceData` concerne les textures et cibles de rendu. Son nom ne démontre aucun lien avec les monnaies MSF.

Les signatures et classes sont des indices statiques. La source exacte des soldes, leur sérialisation, les appels effectifs et les chemins réseau restent à établir. Aucun client authentifié n'a été exécuté.

## Ressources et catalogue

L'inventaire fourni compte 1 421 lignes, 1 420 identifiants uniques et 980 identifiants dans l'union des sept filtres. Sur les 440 supplémentaires, recherche des pointeurs différentiels R2 par chemin exact, contrôle du reçu, de l'identifiant et de la période de conservation.

| Préfixe | Identifiants | Références R2 exactes retrouvées | Sans pointeur différentiel validé |
| --- | ---: | ---: | ---: |
| PD | 370 | 94 | 276 |
| FRAME | 61 | 2 | 59 |
| PERK | 5 | 0 | 5 |
| PLAYERICON | 4 | 0 | 4 |

Les 94 références PD ont toutes un nom, un characterId, noInv=true et noDeco=true. Exemple PD_DEADPOOL_5 porte le nom Deadpool, characterId Deadpool et une icône ICON_PD_DEADPOOL_5. Les deux cadres référencés ont noDeco=true. La sélection officielle des portraits du jeu distingue avatars et cadres, voir https://marvelstrikeforce.com/en/updates/release-notes-7-1-0. L'interprétation de PD comme portrait de profil est fortement étayée par ces observations. Le développement littéral du sigle PD et la signification du suffixe numérique ne sont pas explicitement établis. Les autres 276 restent à vérifier individuellement. Les cinq identifiants PERK_BW évoquent un avantage Battleworld, avec fonction précise à confirmer. Un pointeur absent ne démontre pas l'absence de l'objet dans les anciens reçus ou dans le jeu.

Les noms R2 existants restent de langue indéterminée. La documentation officielle prévoit lang pour les fiches et des liens CSV par langue dans les catégories de localisation. Ces fichiers de traduction ne sont pas systématiquement archivés. Les enrichissements non sauvegardés ne sont pas récupérables à partir des seules captures. Les recherches explicites fr/en conservent désormais la réponse JSON de jeu, la langue et la date dans le même compartiment R2. L'index de références complète l'archive existante pour les recherches manuelles que celle-ci ne sauvegardait pas. Les références expirent après 30 jours. Aucun identifiant de compte ni quantité personnelle n'est écrit dans cet index. La consultation R2 est prioritaire et les résultats valides sont réutilisés sans nouvel appel au fournisseur.

## Portefeuille et accès

SC et HC identifient l'or et les noyaux. ISO8-TIER-0-CURRENCY et ISO8-TIER-1-A-CURRENCY sont les deux références d'ions déjà confirmées. La forme des autres identifiants ISO-8 est reconnue pour la recherche, sans supposer un solde ni l'existence de chaque niveau. Les noms des méthodes de conversion et d'affichage sont compatibles avec une gestion interne de monnaies distincte des lignes d'inventaire. Cela ne démontre pas un portefeuille API accessible.

La référence OpenAPI et le manuel des endpoints documentent /player/v1/inventory, /player/v1/card, /player/v1/events et /game/v1/items/{itemId}. L'inventaire fournit des ItemQuantity pour les lignes exposées. La fiche de jeu décrit des objets, des coûts et des récompenses. La carte décrit le profil. Aucune route documentée examinée ne garantit les soldes de toutes les monnaies. Aucune route privée non documentée n'a été appelée. Les quantités manquantes restent inconnues ou non exposées et les doublons ne sont pas additionnés.

## Autres modules et Maddoxx

Les archives /game/v1/characters et leurs expansions donnent les personnages, capacités, statistiques, costumes et équipements. /game/v1/upgradeData fournit des courbes et prérequis, dont XP, étoiles et ISO-8. Les événements et leurs objectifs décrivent des récompenses et conditions. Les racines raids, dds, pickYourPoisons et survivalTowers décrivent des modes et leurs nœuds. Les champs varient selon les expansions. Ces familles sont déjà prises en charge par les collecteurs existants.

Pour Maddoxx, réutiliser les identifiants, les coûts directs et plats, les prérequis et les récompenses déjà archivés. Une contrainte de faisabilité monétaire n'est certaine que si un solde personnel daté est effectivement exposé. Les coûts ou récompenses ne doivent jamais être présentés comme des possessions. Aucun changement au moteur Maddoxx.

## Explorateur

Le filtre de fonction distingue inventaire, monnaie, progression, cosmétique, avantage de mode et fonction indéterminée. Les classifications fondées sur les préfixes sont signalées comme telles. La vue conserve les lignes et provenances, distingue zéro, inconnu et non exposé, et exporte l'état de quantité. Les recherches de nom restent explicites, sous les contrôles d'accès, verrou et budget existants. Les résultats personnels restent en mémoire ou dans les archives privées autorisées.
