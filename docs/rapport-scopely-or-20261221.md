# Explorateur Scopely — traçabilité de l’or et soldes personnels

## Conclusion

L’illustration résolue par le code Maddoxx de la PR 299 est
`ICON_SC_d7dd0bbc.png`. La fiche publique archivée de `SC`, les coûts
d’étoiles jaunes et une récompense de dimension obscure référencent la même
URL. Le référentiel universel conserve cette URL alors que le catalogue
historique porte `icon: null`.

Cette piste établit l’identité de la ressource et la provenance de l’image.
Elle ne fournit aucun solde détenu. Aucun endpoint public documenté examiné
ne garantit le solde d’or, et les archives d’inventaire déjà qualifiées ne
contiennent pas `SC`. Aucun montant personnel n’a été obtenu pendant cette
passe. Aucun collecteur ni comportement de production n’a été modifié.

## État de départ et périmètre

- `losp-roster-service/main` à `3820933dcbf70386823084df75504e88e4e614aa`.
- `msf/main` à `c6384b3dd223b19706e7f064c322b6e72d69fca4`.
- PR 299 fusionnée. PR 261 et 739 ouvertes en brouillon.
- Cloudflare a retourné la version `bea37d30-58ea-4da7-ae93-29438f3e91f4`
  à 100 %, déploiement `44cc029e-dc49-45ba-a654-a7ed192bc04f`, 33 bindings
  et 4 crons. Aucun changement de production.
- Les fichiers de résolution et la partition SC de main ont les mêmes SHA
  de blobs que ceux de la fusion 299.
- Branche de travail `work/scopely-gold-trace-20261221`. Ajouts limités à
  ce rapport, aux outils hors ligne et aux extraits publics de preuve.

## Illustration et objet d’origine

URL officielle
[https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png](https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png)

PNG RGBA de 128 × 128 pixels, HTTP 200 lors du téléchargement du 21 décembre.
SHA-256 `ddc73cace71b8ffc5b6f9b043acfdb5083d2a370a8f941471440b8db0e45e808`.
Le hash et les dimensions correspondent à `imageCheck` du référentiel.
Le suffixe `d7dd0bbc` appartient au nom du fichier. Son algorithme de
construction n’est pas établi.

Objet `data` de la réponse Scopely archivée pour l’or

```json
{
  "id": "SC",
  "name": "Gold",
  "description": "Gold is required to upgrade your character's level, abilities, and Star rank. Earn Gold in Campaign missions and Challenges.",
  "icon": "https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png"
}
```

Source `GET https://api.marvelstrikeforce.com/game/v1/items/SC`. La réponse
archivée contient `data` et `meta`. La copie JSON structurée, avec ses
métadonnées et les extraits comparatifs, figure dans
[le fichier de preuve](../tools/data/scopely-gold-trace-20261221.json).
Ce fichier conserve les valeurs JSON après lecture, sans prétendre
reproduire les octets ni l’espacement de la réponse HTTP initiale.

Le pointeur R2 exact est
`game-archive/v1/diff/latest/41114890320865930a2b60dc67c4673df8b5ce14d380b5434b91f4d201828919.json`.
Il indique le SHA-256 d’objet
`4d5da37784ced071bd6035156ced00303ca0649218c75e6e8f21617407f2128d`,
une conservation le 17 décembre à 17:57:10 heure de Paris et une vérification
le 21 décembre à 06:21:10. Le reçu correspondant indique `unchanged` et
reprend le chemin, la clé d’objet et le SHA du pointeur. Le connecteur a
fourni le JSON déjà décodé. Le hash de ses octets originaux n’a donc pas été
recalculé indépendamment dans cette passe. Les valeurs sont celles de la
réponse et du reçu archivés.

### Résolution dans Maddoxx

1. `src/event-planner-upgrade-costs.js` lit les définitions archivées
   `yellowStarTotalShards` et `yellowStarTotalCosts`. La fonction
   `yellowStarUpgradeCosts` repère `entry.item.id === "SC"` et calcule le
   coût à partir des quantités cumulées. Elle renvoie un coût identifié par
   `itemId: "SC"`, sans conserver l’icône du coût.
2. Dans `public/event-planner/app.js`, l’ouverture des ressources demande
   `resource=item-references` pour les identifiants absents. Les stratégies
   utilisent aussi `loadStrategyItemReferences`. Les résultats sont stockés
   dans `state.itemReferences`, une Map en mémoire.
3. `src/event-planner-api.js` contrôle l’accès et appelle
   `readPlannerItemReferences` avec `env.ASSETS` et le bucket existant.
   `src/event-planner-item-references.js` demande d’abord
   `readUniversalResourceBatch`. Pour une référence avec nom français, il
   renvoie `icon: ref.image`.
4. `src/msf-resource-reference.js` lit les assets statiques sous
   `/msf-reference/v1/`. `public/msf-universal-reference.js` calcule
   FNV-1a de `SC`, choisit `items-33.json` et normalise la propriété
   `image`. Le lecteur mémorise les promesses de lecture par partition.
   La normalisation contrôle le domaine officiel.
5. Le rendu de la ligne utilise
   `state.itemReferences.get(item.itemId)?.icon` et `addSafeImage` crée
   l’élément image avec cette URL. La vue de stratégie peut aussi consulter
   le catalogue historique en secours. Pour `SC`, son icône est nulle.

Le chemin de secours du serveur consulte la fiche R2
`/game/v1/items/SC` si la référence universelle manque ou ne contient pas
de nom français. Il ne faut donc pas attribuer systématiquement chaque
affichage à un appel direct de Scopely. Ici, la partition publiée possède le
nom français et l’image attendus. La validation iPhone rapportée par le
propriétaire et le chemin de code concordent. Aucun enregistrement réseau de
cette session iPhone n’était disponible pour prouver les octets effectivement
chargés par ce navigateur.

Le fichier `public/msf-reference/v1/items-33.json` marque pour `SC`
`identityBasis: archived-game-id`, `sources.gameItemArchive` et
`sources.characterGear`, ainsi que les clés de localisation
`resources/ID_SC_NAME` et `resources/ID_SC_DESCRIPTION`. Ces indicateurs
identifient les familles d’entrée du générateur. Ils ne donnent pas à eux
seuls l’ordre exact d’écriture du champ image. Le générateur
`tools/build-msf-universal-reference.py` copie les URL officielles
`icon` vers `image` et signale les divergences.

## Cartographie des sources

| Source | Données concernant SC | Nature |
| --- | --- | --- |
| `GET /game/v1/items/SC` | `data.id`, `name`, `description`, `icon` | Définition du jeu |
| `GET /game/v1/upgradeData/yellowStarTotalCosts` | `data["6"][0]` contient `item.id=SC` et `quantity=500000` | Coût cumulé de rang, pas un stock |
| `GET /game/v1/dds/dd_id_insanity_event_card_info_09/A2` | `data.rewards.allOf` contient `SC`, quantité de récompense 9000000 | Récompense, pas un stock |
| `GET /game/v1/items/HC` | `id=HC`, nom Power Cores, autre URL d’image | Définition des noyaux |
| `GET /game/v1/items/ISO8-TIER-0-CURRENCY` | Identifiant et image des ions T1 | Définition des ions |
| `GET /player/v1/inventory` | `data: ItemQuantity[]` si autorisé | Inventaire personnel exposé, présence de SC non garantie |

Les quantités de coût et de récompense sont publiques et proviennent des
réponses archivées. Les comparaisons portent sur les objets `item`, pas sur
une quantité détenue. Le catalogue des dimensions obscures du dépôt MSF
reprend également l’objet de récompense et sa provenance. Cette copie
applicative ne constitue pas un nouvel endpoint Scopely.

Les deux premiers endpoints publics ont été lus dans R2 avec contrôle du
lien pointeur/reçu. La fiche SC était stockée le 17 décembre et vérifiée le
21 décembre. Les coûts étaient stockés le 27 novembre et vérifiés le
18 décembre. La récompense A2 a été stockée et vérifiée le 21 décembre.
Les chemins, SHA d’objets et dates sont conservés dans le fichier de preuve.

### Paramètres et autorisations

L’[OpenAPI officielle](https://developer.marvelstrikeforce.com/beta/msf-api.json)
consultée le 21 décembre indique le serveur
`https://api.marvelstrikeforce.com`. Le chemin `items/{itemId}` exige
`itemId`. Les paramètres documentés comprennent `lang`, `urls`,
`itemFormat`, `statsFormat`, `pieceInfo`, `pieceDirectCost`,
`pieceFlatCost`, `subPieceInfo` et `quantityFormat`. Les valeurs par
défaut pertinentes sont `lang=en`, `urls=full` et `itemFormat=object`.
La requête archivée identifiée est sans query string dans son reçu.

Les routes `/game/v1` acceptent un jeton d’application valide, y compris
issu du flux client credentials, avec l’en-tête API prévu par Scopely.
Aucun scope personnel n’est requis pour la définition SC. L’inventaire
personnel exige le consentement OAuth `m3p.f.pr.inv`. Il accepte notamment
`itemType`, `since`, `page`, `perPage`, `lang`, `urls`,
`itemFormat` et `quantityFormat`. Aucun filtre monnaie n’est documenté.
Sans `itemType`, la documentation annonce tous les objets d’inventaire
exposés. Cela ne garantit pas la présence des monnaies dans cet inventaire.

La liste des routes GET personnelles et des schémas de cette OpenAPI ne
fournit aucune route nommée wallet, balance ou currency. Le schéma
`ItemQuantity` peut décrire une récompense ou une ligne d’inventaire.
L’interprétation de `quantity` dépend donc du contexte de la réponse.
`meta.hashes` concerne les données non personnelles et n’est pas un solde.

## Structures internes

Le [rapport antérieur](scopely-resource-investigation.md) repose sur les
tables IL2CPP v31 extraites de WebGL 10.5.0. Il établit les noms déclarés
suivants, sans corps de méthode désassemblé.

| Élément | Preuve disponible | Limite |
| --- | --- | --- |
| `UniversalCurrencyManager` | Type présent, membres `IsPlayerEntitled`, `Enabled`, `PurchasingEnabled` relevés | Aucun portefeuille ni appel réseau établi |
| `UniversalCurrency` | Nom signalé dans les investigations antérieures | Structure et champs non confirmés dans cette passe |
| `UniversalResourceData` | `UnityEngine.Rendering.Universal.UniversalResourceData` concerne le rendu | Aucun lien démontré avec les monnaies du joueur |
| `GetCurrencyItemFromType` | Déclaré par `ShellTopBar`, avec `ShowCurrencyType` | Le type déclarant ne prouve pas l’entrée ni la source des données |
| `UpdatePlayerBalances` | Déclaré par `Seasons.SeasonsManager` avec les méthodes de conversion et de mise à jour des ressources source et cible | Appelant, paramètres effectifs et corps non établis |
| `TopBarCurrencyItem` | `UpdateValue` et `AmountAsInt` relevés | Représentation d’affichage, source du montant inconnue |

La proximité des noms dans `SeasonsManager` rend plausible une mise à jour
liée aux conversions saisonnières. Elle ne démontre ni que cette méthode
charge le portefeuille initial, ni que `SC` est sa clé. Aucun lien d’appel
vérifié ne relie `UniversalCurrencyManager`, `UpdatePlayerBalances` et
l’objet `data` de la fiche SC. La source initiale, les messages après dépense
ou récompense et l’identifiant interne du solde restent non identifiés.

Le framework JavaScript fourni est un chargeur Unity. La recherche des noms
cités dans ce fichier n’a pas donné de corps de méthode. Les fichiers
`msf-10.5.0.data.gz` et `msf-10.5.0.wasm.gz` étaient indisponibles dans
l’environnement de cette mission. Le rapport antérieur reste la source des
constats de métadonnées. Le nouvel outil hors ligne permet de relire les
types, champs, propriétés et noms de méthodes si le fichier data est fourni.
Il ne reconstitue pas les appels ou les requêtes réseau.

## Qualification personnelle et OAuth

Le [rapport de qualification R2](qualification-scopely-r2-2026-12-20.md)
a examiné 12 réponses originales d’inventaire et 16 288 lignes. Aucune
occurrence exacte de SC, HC ou des deux identifiants d’ions examinés n’y
était présente. Cette conclusion porte sur ces archives et ne prouve pas
une impossibilité universelle. Le collecteur autorisé utilise le scope
`m3p.f.pr.inv` et les filtres de types existants. L’absence de ligne reste
un état inconnu, jamais un solde nul.

L’ouverture du site officiel a atteint le formulaire de code Scopely.
La connexion n’a pas été menée à terme. Le connecteur de messagerie ne
fournissait pas de référence opaque permettant une transmission sécurisée
du code à ce navigateur. Aucun code n’a été conservé dans les livrables.
Aucune réponse réseau du jeu authentifié ni quantité affichée simultanément
n’a été observée. Le navigateur disponible ne fournit pas de capture réseau
exploitable dans son interface. Aucun solde réel n’a donc été comparé.

Les sessions OAuth tierces existantes ne sont pas assimilables à la session
du client de jeu. Aucun endpoint autorisé exposant le solde SC n’a été
confirmé. Il n’y a pas de preuve de concept personnelle à publier. Un
éventuel mécanisme interne du jeu ne serait exploitable par un tiers
qu’après confirmation d’une route et d’un scope officiellement autorisés.
Même réserve pour HC et les ions ISO-8.

## Chaîne de traçabilité

| Maillon | Statut | Preuve |
| --- | --- | --- |
| Image officielle | Confirmé | Téléchargement PNG, SHA et dimensions concordants |
| Objet JSON de l’image | Confirmé | `data` de la fiche SC et objets des coûts/récompenses |
| Endpoint Scopely | Confirmé | Reçu R2 du chemin exact `/game/v1/items/SC` |
| Identifiant monnaie | Confirmé pour les définitions, coûts et récompenses | `SC` dans les trois familles |
| Structure interne | Hypothèse à vérifier | Types IL2CPP et noms de méthodes, sans corps ni appels |
| Source du solde personnel | Non identifiée | Inventaires archivés sans SC, aucune route garantie |
| Accès au solde par OAuth existant | Non démontré | Scope inventaire documenté, solde absent des preuves disponibles |

## Reproduction

Depuis une copie de la branche, avec Node récent et Python 3

```sh
node tools/trace-scopely-gold.mjs
curl --fail --location --output /tmp/ICON_SC_d7dd0bbc.png \
  https://assets.marvelstrikeforce.com/imgs/ICON_SC_d7dd0bbc.png
node tools/trace-scopely-gold.mjs /tmp/ICON_SC_d7dd0bbc.png
python3 tools/inspect-scopely-currency-metadata.py /chemin/local/msf-10.5.0.data.gz
```

Le premier outil utilise le lecteur universel réel, compare le catalogue,
la partition, les objets publics de coût et de récompense, et vérifie le
chemin de rendu. L’argument PNG facultatif contrôle la signature, les
dimensions et le SHA. Il n’accède à aucun compte. Il a réussi avec l’image
officielle téléchargée. Le second outil lit les métadonnées IL2CPP v31
locales et ne lance pas le jeu. Son parseur a été vérifié sur une fixture
synthétique, faute du fichier data original disponible.

Les outils n’effectuent aucune écriture R2, aucun appel personnel et aucun
déploiement. Aucun nouveau Worker ni service payant n’a été créé.
