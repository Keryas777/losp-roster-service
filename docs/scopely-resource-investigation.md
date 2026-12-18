# Exploration des ressources Scopely

## Sources et limites

L’inventaire global reste la source privilégiée. Les sept filtres sont
consultables séparément. La présence d’une ligne et de sa quantité ne démontre
pas que toutes les monnaies du jeu sont exposées. Une quantité absente ou
nulle dans le JSON reste inconnue, tandis que le nombre zéro reste zéro.
Les doublons sont conservés sans addition.

La vue Ressources travaille sur les réponses déjà chargées. Le bouton R2
consulte uniquement les références de jeu indexées, avec contrôle du reçu
et de l’empreinte des octets. L’absence de référence indexée ne démontre
pas l’absence d’un objet dans le jeu. Les noms archivés n’ont pas de langue
garantie. Les boutons français et anglais demandent explicitement les
références publiques à `/game/v1/items/{itemId}` avec `lang`. Ils utilisent
le verrou et le budget journalier du collecteur existant. Une réponse 429
interrompt la recherche. En cas de verrou occupé, la page réessaie pendant au plus deux minutes par lot et permet l’annulation. Les quantités personnelles ne sont jamais envoyées
à cette route Scopely. Les résultats restent en mémoire et l’export CSV
est déclenché localement par le propriétaire.

L’explorateur conserve les autorisations existantes. La collecte automatique
personnelle reste limitée aux alliances approuvées par la campagne LoSP.
La lecture d’archives déjà autorisées et la collecte directe de l’outil
restent soumises à leurs contrôles distincts. La présence dans le registre
OAuth n’autorise pas à étendre le périmètre automatique.

## Analyse statique du client 10.5.0

Les fichiers fournis portent une extension gzip, mais leurs signatures
indiquent ici JavaScript, UnityWebData et WebAssembly déjà décompressés.
Le conteneur UnityWebData contient un fichier de métadonnées IL2CPP version 31
et un bundle UnityFS version 8. Le décodage des blocs LZ4 du bundle et
l’inspection des chaînes des métadonnées permettent de relever notamment
`UniversalCurrencyManager`, `UniversalCurrency`, `UniversalResourceData`,
`GetCurrencyItemFromType`, `GetResourceCount`, `UpdatePlayerBalances` et
`PlayerPortraitItemData`. Ces noms décrivent des structures ou méthodes
internes. Ils ne donnent aucune valeur personnelle ni la preuve d’une route
publique. Les recherches littérales des identifiants de monnaies complets
SC/HC et ISO-8 ne suffisent pas à établir un solde. Les chaînes courtes SC
et HC sont trop fréquentes pour être probantes. Le framework et le WASM ne
fournissent pas de solde dynamique authentifié. Aucun client n’a été exécuté
et aucun mécanisme d’authentification n’a été contourné.

## Qualification des catégories

Les préfixes constatés dans l’échantillon sont des regroupements de recherche,
pas des valeurs documentées de `itemType`. Les noms et les éventuelles
propriétés `characterId`, `noInv` et `noDeco` sont conservés lorsqu’un
référentiel officiel les fournit. La spécification Item décrit notamment
`noInv` et `noDeco`. Un nom ou un préfixe seul ne prouve pas l’usage métier.
Pour les références sans reçu R2 valide, utiliser la recherche explicite
Scopely ou laisser la signification indéterminée.

## Exploitation future

Les identifiants et quantités réellement fournis peuvent alimenter une
présentation des ressources et le rapprochement avec les coûts officiels
d’amélioration. Les soldes absents ne sont pas estimés à partir des prix,
des récompenses ou des références de catalogue. Aucune modification du moteur
Maddoxx n’est nécessaire pour cette investigation.
