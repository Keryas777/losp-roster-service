# Explorateur des données Scopely

L’outil privé `/admin/scopely-explorer` est servi par le Worker existant. Il exige Cloudflare Access et l’adresse propriétaire configurée par `PERSONAL_EVENT_LAB_ADMIN_EMAIL`. Il ne crée ni Worker, ni base, ni archive de réponses nouvelles.

## Références et couverture

Le catalogue compare le manuel LoSP du 5 novembre 2026 à l’OpenAPI Scopely beta 0.2.1 (`https://developer.marvelstrikeforce.com/beta/msf-api.json`). La version actuelle du schéma décrit 26 routes GET `/player/v1`. Toutes figurent dans `SCOPELY_PLAYER_ENDPOINTS`; les routes obtenues seulement du manuel restent explicitement étiquetées comme telles. L’ancien alias `/player/v1/alliance/applications` reste visible, mais désactivé car son chemin n’est pas confirmé par l’OpenAPI actuel. La route confirmée est `/player/v1/alliance/recruiting/applications`.

Les 26 routes actuellement listées par l’OpenAPI sont :

| Famille | Routes |
| --- | --- |
| Profil | `/card`, `/timeheists/{itemId}/tcp` |
| Roster | `/roster`, `/roster/applicant/{applicantId}`, `/roster/member/{memberId}`, `/roster/requester/{requesterId}` |
| Inventaire | `/inventory`, `/itemWishlist` |
| Équipes | `/squads`, `/squads/applicant/{applicantId}`, `/squads/member/{memberId}`, `/squads/requester/{requesterId}` |
| Événements | `/events`, `/events/{eventId}` |
| Offres | `/offers` |
| Alliance | `/alliance/card`, `/alliance/{allianceId}/card`, `/alliance/members`, `/alliance/{allianceId}/members`, `/alliance/recruiting/applications` |
| Historique alliance | `/alliance/history`, `/alliance/history/{allianceHistoryMode}`, `/alliance/history/{allianceHistoryMode}/{historyId}` |
| Fiches liées | `/card/member/{memberId}`, `/card/applicant/{applicantId}`, `/card/requester/{requesterId}` |

Le manuel ajoute les routes de recrutement, de candidature et d’invitation. Elles restent visibles, identifiées comme « manuel », et bloquées tant que le chemin et l’autorisation ne sont pas confirmés dans l’OpenAPI Scopely actuel. Les endpoints non-GET du manuel — révocation Scopely, revendication de code, invitation et action d’alliance — ne sont jamais appelés.

## Inventaire et ressources

`GET /player/v1/inventory` accepte un `itemType` facultatif. L’absence de ce paramètre demande l’inventaire sans filtre de type. Les options documentées exposées sont `GEAR`, `ISOITEM`, `SHARD`, `RS`, `COSTUME`, `CONSUMABLE` et `ABILITY_MATERIAL`, en plus de « Sans filtre ». L’explorateur conserve les appels filtrés et sans filtre comme variantes distinctes afin qu’ils puissent être comparés.

Les paramètres de format (`itemFormat`, `statsFormat`, `pieceInfo`, `quantityFormat`, `eventInfo`, `objRewards`, `eventType`, `charInfo`, `war`, `traitFormat`, `urls`) sont exposés selon la route et validés côté Worker. Les listes sans paramètre dans l’OpenAPI (fiches joueur, membres d’alliance, candidatures) sont appelées sans filtres ajoutés. Les variantes de `pieceInfo` et `charInfo` respectent les enums propres à chaque route; l’historique utilise `part` par défaut et permet `none`, `part` ou `full` pour les URLs. `eventType` expose les treize valeurs enum documentées et « Sans filtre ». Le paramètre `lang` reste une chaîne de code langue. Les données absentes ne sont jamais converties en zéro.

Chaque réponse paginée est demandée séquentiellement par lots de deux pages au plus. Une réponse individuelle est limitée à 2 Mo et chaque lot à 4 Mo. Si la collecte s’interrompt à la limite du lot, les pages reçues restent consultables et le bouton d’exploration reprend à la page suivante. L’OpenAPI ne fixe pas de maximum `perPage`; 100 est la limite locale par page de cet outil. Les pages, compteurs, marqueurs `asOf`, doublons d’identifiant, taille reçue et éventuelle page terminale sont consignés. Sans total annoncé par Scopely, un terminateur vide ne prouve pas la complétude : la réponse reste marquée « non confirmée ». Un filtre `since` reste différentiel. Aucune collecte partielle n’est présentée comme exhaustive.

Les offres personnelles (`m3p.f.pr.buy`) suivent `meta.refreshAt`; les nouvelles requêtes sont bloquées jusqu’à la prochaine fenêtre et jamais émises en arrière-plan. Le Worker conserve uniquement un marqueur de prochaine requête autorisée, pas le contenu des offres.

## Accès, identité et consentement

Le sélecteur lit uniquement les enregistrements du coffre OAuth durable existant, pour les sessions captain et planner. Il ne consulte pas le répertoire public. Une session enregistrée représente une connexion, sans garantie qu’il s’agisse d’une personne distincte. Un nom et une alliance ne sont affichés que lorsqu’une archive personnelle ou une association cryptographique vérifiée les fournit. À défaut, le compte reçoit un libellé générique.

Le statut « accès local actif » signifie que le jeton enregistré n’a pas expiré selon le coffre. Il ne constitue pas une confirmation en ligne de Scopely. Un jeton expiré peut encore être renouvelable lors d’une exploration explicite. Un coffre illisible ou expiré est indiqué comme indisponible. Les compteurs de consentements sont indépendants des statuts OAuth.

Pour le compte du propriétaire connecté dans le même navigateur, le cookie de session vérifié et le coffre OAuth suffisent. Aucun consentement supplémentaire n’est demandé. Pour les autres sessions, les quatre familles personnelles déjà consultables par l’administrateur dans Archives R2 (équipes, inventaire, souhaits, événements) restent accessibles en lecture seule avec le scope correspondant. Ce droit ne permet aucun appel Scopely. Le consentement spécifique du titulaire reste nécessaire pour une nouvelle collecte directe de son compte. Le partage de roster ne vaut pas autorisation de consulter l’inventaire.

Le consentement supplémentaire ne requiert pas le scope de profil et ne déclenche aucun appel Scopely. Il expire au plus tard sous 30 jours et peut être révoqué. Un refus explicite est conservé sans données personnelles supplémentaires afin d’empêcher un retour automatique à la lecture des archives dans cet explorateur. Un nouvel accord remplace ce refus. Le serveur vérifie le lien cryptographique avec la session à chaque accès.

Les secrets sont retirés récursivement avant la réponse HTTP; les champs métier inconnus sont gardés. Les endpoints utilisent `GET` uniquement. Les réponses et pages utilisent `private, no-store`, ne sont pas écrites dans GitHub Pages, dans un fichier public ou dans un stockage permanent. La page efface ses réponses au changement de compte, à l’expiration, à la révocation et à la fermeture.

## Représentations

- **Vue originale** : enveloppes Scopely, champs métier inconnus, objets, tableaux et métadonnées, après expurgation serveur.
- **Vue normalisée** : projection existante quand le Worker en possède une.
- **Comparaison** : champs conservés, transformés ou ignorés par cette projection. Les significations inconnues restent des hypothèses.
- **Recherche globale** : champs, identifiants, texte, nombres exacts ou approximatifs, intervalles. Les correspondances indiquent la route, le chemin JSON, le parent, le type et la date; une égalité numérique ne prouve pas une identité de ressource.

La consultation du cache lit d’abord les archives personnelles R2 existantes et encore valides. Les sources sont identifiées avec leur date, leur complétude, le nombre de lignes et la taille chargée. Les pages des archives personnelles se chargent par lots de deux. Le roster personnel R2 et les instantanés d’alliance associés par preuve cryptographique sont distingués. En l’absence de source R2, certains caches normalisés du planificateur peuvent être consultés en lecture seule. La disponibilité d’un cache normalisé ne garantit pas celle du JSON original.

La liste, le statut, le consentement et les lectures du cache ne renouvellent aucun jeton et n’appellent pas Scopely. Une exploration explicite peut renouveler l’accès OAuth. La consultation des archives reste possible avec un accès local expiré si le coffre durable et les scopes restent valides et si le droit de lecture correspondant est présent. Les réponses affichées restent en mémoire, avec une limite de 16 Mo de JSON par page ouverte et un bouton pour les effacer. La limite est une estimation de taille sérialisée, pas de mémoire JavaScript réelle. Une campagne est annulable.

## Tests

`tests/admin-scopely-explorer.test.mjs` couvre les 26 routes OpenAPI exactes, les filtres, les scopes, le consentement, l’isolation des comptes, l’expurgation, les champs inconnus, l’inventaire sans filtre, la pagination, l’absence d’appel Scopely en mode cache, la cadence des offres et la recherche imbriquée.

`tests/admin-scopely-explorer.browser.spec.mjs` exécute le parcours mobile sur Chromium et WebKit. Il vérifie la sélection autorisée, l’exclusion des identités non connectées, la recherche numérique, la navigation dans le JSON, le cache sans nouvel appel Scopely, le consentement, la révocation et l’absence de débordement horizontal.
