# Explorateur Scopely — investigation des soldes personnels

## État au 22 décembre 2026

La provenance de l’illustration est acquise dans le [rapport précédent](rapport-scopely-or-20261221.md). Cette reprise exploite ses résultats et se concentre sur le portefeuille personnel. La récupération effective des soldes reste à qualifier. Aucune modification de production, de collecte ou d’OAuth. Aucun achat ni coût engagé.

## Éléments nouveaux et niveau de preuve

| Élément | Preuve et portée |
| --- | --- |
| `EB.Sparx.ResourcesAPI.FetchStatus(cb)` | Déclaration IL2CPP présente dans les métadonnées 10.5.0. Le type du rappel reste un indice numérique non résolu. |
| `EB.Sparx.ResourcesManager` | Déclare `_status`, `Fetch()`, `OnFetch(string, Hashtable)`, `OnResourceData(Hashtable)`, `UpdateResource(ResourcesStatus, object)`, `GetAmount(string): Int64` et `OnResourceChange`. |
| `EB.Sparx.ResourcesStatus` | Déclare `Types`, `GetResource(string): ResourcesType` et `GetAmount(string): Int64`. Le constructeur reçoit un type non résolu. |
| `EB.Sparx.ResourcesType` | Déclare `Name`, `_Amount`, `LastReportedAmount`, `get_Amount(): Int64`, `Internal_SetAmount(Int64)` et `EstimateAmount(): Int64`. Les types des champs non résolus sont conservés dans le fichier de preuves. |
| `Seasons.SeasonsManager.UpdatePlayerBalances` | Reçoit `conversionModels` de type-index 25372, identique au type de retour de `GetCurrencyConversionModels(Seasons.RetireResourcesData)`. Déclarations voisines `UpdateSourceResourceBalance(ResourcesType, Int32)` et `UpdateTargetResourceBalance(ResourcesType, Int64)`. Le corps des méthodes et leurs appelants ne sont pas établis. |
| `ShellTopBar` | Déclare `OnResourceChange(ResourcesStatus)` et `GetCurrencyItemFromType(TopBarCurrencyTypes): TopBarCurrencyItem`. Les valeurs d’énumération comprennent `CUR_SOFT`, `CUR_HARD` et des entrées ISO8. Leur correspondance exacte avec les identifiants publics reste à vérifier. |
| `UniversalCurrencyManager` | Les déclarations retrouvées concernent notamment l’éligibilité et les achats. Aucun portefeuille démontré par ces seules déclarations. Aucun type exact `UniversalCurrency` retrouvé dans le périmètre analysé. |

Les signatures extraites sont dans [scopely-currency-structures-20261222.json](data/scopely-currency-structures-20261222.json). La présence du même type dans deux signatures ne démontre pas un appel effectif. Aucun lien démontré entre `UpdatePlayerBalances` et la source initiale des soldes.

La chaîne littérale `/resources/fetch` existe dans les métadonnées. Son association avec `FetchStatus`, sa méthode HTTP, son hôte, ses paramètres, ses droits et son format de réponse restent inconnus. La chaîne `/resources/retireResources` existe également. Aucune de ces chaînes ne justifie une requête avec les identifiants privés du client.

## Traçabilité des soldes

| Maillon | Statut |
| --- | --- |
| Définitions publiques SC, HC et ISO-8 | Identifiants connus des travaux précédents. |
| Structures internes de ressources | Déclarations confirmées, sémantique et alimentation à vérifier. |
| SC ou HC vers CUR_SOFT ou CUR_HARD | Hypothèse à vérifier. |
| Réponse réseau contenant le solde réel | Non identifiée à ce stade. |
| Accès tiers par OAuth | Non démontré. L’API documente notamment l’inventaire avec le scope `m3p.f.pr.inv`. Un inventaire ou une récompense ne prouve pas un portefeuille. |
| Comparaison simultanée avec le jeu | Non réalisée à ce stade. |

La [spécification officielle](https://developer.marvelstrikeforce.com/beta/msf-api.json) décrit l’API tierce. Aucune route de portefeuille établie dans les routes examinées. Cette limite documentaire ne prouve pas une impossibilité générale.

## Sources locales et reproductibilité

Les trois fichiers Unity ont été retrouvés et lus dans une autre copie de travail. Le contenu de `data.gz` est déjà décompressé au format UnityWebData. Le fichier WASM est disponible. L’extraction ci-dessus porte sur les déclarations IL2CPP et ne constitue pas un désassemblage des corps de méthodes.

| Fichier | SHA-256 |
| --- | --- |
| framework | `fe355449318734f471ef44af956d72087b8b130a8d6312697b4262800f539331` |
| data | `8263126da3a767f42d3306d9f7045f98aeab8d5ff69014cf8a194ac1f88c2c2d` |
| wasm | `afc7ca7391af7c5d3ef5526cf150b4c1cd64b46c92f31c97934ca72f10f1666a` |

```bash
python3 tools/inspect-scopely-resource-models.py /chemin/vers/data
python3 tools/observe-scopely-balances.py --self-test
```

Le second script est un observateur local facultatif, sans requête forgée. Il examine les réponses JSON des domaines officiels dans un navigateur ouvert avec Playwright, après connexion manuelle. Il affiche seulement les paires identifiant et quantité candidates et un chemin filtré. Il ne conserve ni en-têtes, ni cookies, ni corps complets. Il peut aussi relever des coûts ou récompenses et manquer des formats binaires ou des structures différentes. Une égalité numérique seule ne suffit pas à prouver un solde. L’autotest local est réussi, le fonctionnement sur le jeu reste à vérifier.

Pour une exécution locale volontaire, installer Playwright et disposer de Chrome, puis lancer `python3 tools/observe-scopely-balances.py`. Se connecter uniquement dans la page officielle, ouvrir les boutiques sans acheter, puis saisir dans le terminal l’identifiant et la quantité affichée pour comparaison. Ne saisir aucun code ou mot de passe dans le terminal. `quit` termine l’observation. Ne pas partager de HAR brut. Les quantités et résultats restent dans le terminal local.

## Observation en direct

Connexion officielle amorcée sur le navigateur de travail. La validation par code est requise. L’observation réseau et la comparaison aux valeurs affichées restent à effectuer. Le navigateur disponible ne fournit pas d’interface d’inspection réseau dans ses capacités exposées. Le script local ci-dessus propose une voie indépendante, sous réserve d’une exécution sur un poste disposant de Chrome et Playwright. Aucune donnée d’authentification n’est enregistrée dans ce dépôt.
