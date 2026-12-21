# MSF — Soldes monétaires personnels

## Résultat

Au 20 décembre 2026, aucune source autorisée fournissant les soldes personnels d’or ou de noyaux n’a été démontrée. La documentation et les archives examinées établissent l’existence de références de monnaies et de quantités de récompense. Elles ne prouvent pas les avoirs du joueur. Aucun changement de production n’a été effectué.

## État initial vérifié

- `losp-roster-service` : main `d45f706fd62300ed4e1c72cee7b4d64c272b1bec`, PR [#298](https://github.com/Keryas777/losp-roster-service/pull/298) fusionnée.
- `msf` : main `9da1a24ba3bd1dca7118d8e28e5f605f009def13`.
- Cloudflare, version 388, dernier déploiement observé à 100 % : `20319d03-672a-485d-b6c0-636c1ef986a4`. 33 bindings et 4 crons constatés. Cette version est postérieure à la référence fournie. Le lien exact entre cette version et un SHA source n’a pas été établi.
- Aucune modification de Worker, de scope, de collecteur, de politique Access ou de données R2.

## Sources et acquis réutilisés

- [Rapport d’exploration du client](../scopely-resource-investigation.md) et [rapport du référentiel](../rapport-final-explorateur-referentiel-msf-2026-12-20.md).
- [Qualification R2 précédente](../qualification-scopely-r2-2026-12-20.md) et [précisions de périmètre](https://github.com/Keryas777/losp-roster-service/commit/e91d8a9d8a01027c9dc957d7fad2a8b26652d262). Les 12 inventaires et 16 288 lignes déjà qualifiés n’ont pas été rescannés.
- [OpenAPI officielle beta 0.2.1](https://developer.marvelstrikeforce.com/beta/msf-api.json) consultée directement. Relevé des routes et champs disponibles dans `tools/investigations/openapi-audit-20261220.json`. La lecture textuelle via le moteur de consultation a couvert 14 765 des 14 809 lignes numérotées. Les 44 lignes manquantes limitent l’exhaustivité du relevé automatique.
- Manuel fourni du 5 novembre 2026, sections inventaire, fiche joueur et schémas. Code existant `src/captain-scopes.js`, `src/player-card.js`, `src/admin-scopely-explorer.js`.
- Fichier framework fourni, 611 740 octets, SHA-256 `fe355449318734f471ef44af956d72087b8b130a8d6312697b4262800f539331`. Texte JavaScript déjà décompressé malgré l’extension. Aucune occurrence des noms `UniversalCurrencyManager`, `UniversalCurrency`, `GetCurrencyItemFromType`, `UpdatePlayerBalances` ou `GetCurrencyConversionModels`. Les occurrences de deux lettres ne sont pas probantes.
- Les métadonnées IL2CPP citées dans le rapport précédent rattachent `UpdatePlayerBalances` à `Seasons.SeasonsManager`. Les corps de méthodes et leur source réseau n’ont pas été établis. `UniversalResourceData` appartient au rendu Unity. Aucun nouveau désassemblage n’a été entrepris.
- Les fichiers `msf-10.5.0.data.gz` et `msf-10.5.0.wasm.gz` étaient indisponibles dans l’espace de travail. Leurs empreintes et analyses antérieures proviennent du rapport existant.

## Interfaces examinées

| Source | Accès documenté | Sens des données |
| --- | --- | --- |
| `GET /player/v1/inventory` | OAuth personnel `m3p.f.pr.inv` | `data: ItemQuantity[]`, quantités d’objets exposés. Absence de preuve de solde pour SC/HC dans les archives qualifiées. |
| `GET /player/v1/card` | OAuth personnel `m3p.f.pr.pro` | Profil, progression et puissance. Aucun portefeuille dans les champs documentés de PlayerCard. |
| `GET /player/v1/events` | OAuth personnel `m3p.f.pr.act` | Progression et récompenses. Une quantité de récompense ne représente pas un solde. |
| `GET /player/v1/offers` | OAuth personnel `m3p.f.pr.buy` | Offres et choix, achats antérieurs et disponibilité. Aucun solde démontré. |
| `GET /game/v1/items/{itemId}` | Jeton d’application autorisé | Définition d’objet, coûts et récompenses sans solde personnel. |
| Routes d’alliance | Scopes et relations appropriés | Profils, membres et historiques. Aucun droit établi de lire le portefeuille d’un membre. |

`quantityFormat` est un paramètre de format. Il ne garantit pas la présence d’une monnaie dans l’inventaire. `ItemQuantity` peut décrire `item`, `oneOf`, `allOf`, `chanceOf`, `quantity` et les paramètres associés. Le contexte de la route détermine le sens de la quantité. Aucun endpoint nommé portefeuille n’a été identifié dans les routes relevées.

## Contrôle complémentaire R2

Lecture seule du dernier manifeste complet disponible par compte et famille, sous `player-extras`. Aucun inventaire relu. Les résultats agrégés sont les suivants.

| Famille | Comptes avec manifeste retenu | Pages lues | Lignes de tableau racine |
| --- | ---: | ---: | ---: |
| Événements personnels | 12 | 12 | 1 267 |
| Équipes personnelles | 12 | 12 | 0 |
| Liste de souhaits personnelle | 9 | 9 | 95 |
| Équipes partagées | 8 | 8 | 0 |

Les compteurs de lignes ne comptent que les tableaux à la racine de `data`. Les données imbriquées des équipes ont également été parcourues. Zéro dans cette colonne ne signifie pas absence d’équipes. Aucune erreur de lecture signalée.

Les identifiants SC, HC et ISO8-TIER-0-CURRENCY apparaissent dans les événements à l’intérieur de structures de récompense. Aucun chemin de champ contenant les termes balance, currency, wallet, resource, economy ou entitlement n’a été relevé par ce scan. Les occurrences de récompenses ne sont pas des avoirs.

Le scan ne couvre pas toutes les réponses historiques ni les offres non archivées. Les catégories racines R2 ne comportaient pas d’archive dédiée de portefeuille dans les préfixes examinés. Les archives de référence OAuth contenaient des événements et des éléments de santé/qualification.

## État des monnaies

| Monnaie | État du solde personnel |
| --- | --- |
| Or (SC) | Non retrouvé. Identifiant confirmé, récompenses observées. |
| Noyaux (HC) | Non retrouvé. Identifiant confirmé, récompenses observées. |
| Ions ISO-8 | Non retrouvé comme solde. Deux identifiants de référence connus, dont un observé en récompense. |
| Crédits de promotion et de boutique | Non retrouvé. |
| Guerre, raid, arène, Creuset cosmique | Non retrouvé. |
| Monnaies événementielles | Non retrouvé comme solde. Les récompenses d’événements ne suffisent pas. |
| Énergies | Non retrouvé. Aucun solde contemporain qualifié. |

Les valeurs d’écran fournies sont historiques et arrondies. Elles n’ont pas servi de quantités exactes. Aucune quantité inconnue n’est remplacée par zéro.

## Observation du client officiel — reprise du 21 décembre

Une nouvelle tentative a utilisé le parcours officiel Play on Web et le code reçu par Gmail, avec l’autorisation explicite du propriétaire. Après la validation, le navigateur est revenu sur le site MSF. Le client a affiché « Your browser does not support WebGL ». La fermeture de l’alerte et un unique rechargement ont reproduit la même erreur.

Le jeu n’a pas atteint l’écran principal. Les boutiques et soldes affichés n’ont pas pu être ouverts ou comparés. Aucune réponse réseau contenant un solde n’a été observée. Le navigateur disponible expose les journaux de console, sans capture des corps réseau dans son interface. Aucun achat ni dépense n’a été déclenché. Aucun secret ni code n’a été écrit dans les fichiers de ce chantier. Les onglets temporaires ont été fermés.

Ce blocage concerne l’environnement utilisé. Il ne prouve pas qu’aucune source de soldes n’existe chez Scopely. L’accessibilité à une application tierce reste indéterminée.

## Observateur local préparé

`tools/investigations/observe-wallet.mjs` ouvre Chrome avec Playwright dans un contexte temporaire. La connexion et la navigation restent manuelles. L’outil écoute les réponses JSON et trames WebSocket textuelles sur les domaines MSF, en mémoire, et affiche uniquement les paires candidates SC/HC et quantités entières avec un chemin expurgé. Il ignore les chemins d’authentification, les paramètres d’URL, les corps bruts et les routes hors domaine. Il ne crée ni HAR ni fichier de session. Chrome peut utiliser un profil temporaire pendant son exécution.

Sur un ordinateur disposant de Chrome avec WebGL fonctionnel, installer Playwright dans un répertoire temporaire, placer les deux fichiers de l’observateur dans ce répertoire, puis exécuter `node observe-wallet.mjs`. Se connecter manuellement au site officiel et ouvrir les écrans en lecture seule. Entrée dans le terminal termine l’observation. Ne pas rediriger la sortie vers un fichier partagé. Les données affichées sont des candidats à confronter à l’écran et à leur contexte.

L’observateur couvre uniquement les JSON HTTP avec longueur annoncée inférieure à 4 Mio et les trames WebSocket textuelles de taille limitée. Il ignore les formats binaires, les domaines externes, les champs inconnus non associés à SC/HC et les requêtes sans longueur annoncée. Les segments de route non reconnus sont masqués. Un résultat vide ne démontre aucune absence de solde. Une source repérée dans le client nécessite encore une autorisation tierce indépendante. Les tests sur données synthétiques réussissent, sans qualification sur un client de jeu réel.

## Conclusion et suite

1. Or automatique via OAuth LoSP : non démontré.
2. Noyaux automatiques via OAuth LoSP : non démontré.
3. Autres soldes accessibles : aucun vérifié dans ce chantier.
4. Reproductibilité sur plusieurs comptes : non démontrée.
5. Intégration dans Maddoxx : l’infrastructure existante pourrait transporter des données si une route autorisée est confirmée. Aucune intégration de soldes n’est justifiée à ce stade. L’observation réseau reste à réaliser dans un environnement compatible WebGL.

Conserver les soldes inconnus dans Maddoxx. Une éventuelle source interne observée dans le client ne serait exploitable que si Scopely autorise explicitement l’accès tiers. Une demande de documentation au fournisseur pourrait préciser l’existence d’un scope ou d’une route appropriée. Aucun changement de scope n’a été fait.

## Reproduction

- `tools/investigations/audit-openapi-wallet.mjs` lit un fichier OpenAPI local sans accès réseau. Exécution avec `node tools/investigations/audit-openapi-wallet.mjs msf-api.json`.
- Tests synthétiques avec `node --test tools/investigations/audit-openapi-wallet.test.mjs`.
- Tests synthétiques de l’observateur avec `node --test tools/investigations/observe-wallet.test.mjs`.
- `tools/investigations/scan-r2-noninventory.js` est une fonction asynchrone à exécuter dans le connecteur Cloudflare autorisé, avec `cloudflare`, l’identifiant du compte et le nom du bucket en paramètres. Elle ne retourne que des compteurs et chemins de champs. Les résultats peuvent varier avec la rétention et les nouveaux relevés.
