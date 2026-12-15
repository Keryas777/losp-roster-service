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

Le sélecteur reprend les joueurs du répertoire LoSP et les rosters publics de toutes les alliances, avec le repli R2 privé déjà utilisé pour les effectifs invités. Un nom connu reste une identité sans association OAuth. Une session captain ou planner apparaît selon son identifiant de session cryptographique, sans rapprochement de pseudonyme. Le titulaire autorise l’exploration depuis sa session personnelle après validation de son profil `/player/v1/card`; cette permission propre à l’outil ne modifie pas ses scopes et ne révoque aucune autorisation Scopely existante. Le consentement expire au plus tard sous 30 jours et peut être révoqué.

Le chargement du répertoire, des statuts de session et du cache utilise uniquement `cache-access`; il ne renouvelle pas de jeton et n’appelle pas Scopely. Une collecte en direct est déclenchée uniquement après action explicite. Pour chaque campagne, le Worker vérifie Cloudflare Access, le consentement de l’outil, la session OAuth propre au compte sélectionné et le scope Scopely réellement accordé. Les données d’un autre joueur restent bloquées, y compris son roster partagé : l’explorateur n’utilise jamais le jeton d’un compte pour consulter les données personnelles d’un autre. Le partage du roster et les scopes d’alliance restent visibles comme autorisations distinctes, mais ne remplacent pas le consentement individuel de l’outil.

Les secrets sont retirés récursivement avant la réponse HTTP; les champs métier inconnus sont gardés. Les endpoints utilisent `GET` uniquement. Les réponses et pages utilisent `private, no-store`, ne sont pas écrites dans GitHub Pages, dans un fichier public ou dans un stockage permanent. La page efface ses réponses au changement de compte, à l’expiration, à la révocation et à la fermeture.

## Représentations

- **Vue originale** : enveloppes Scopely, champs métier inconnus, objets, tableaux et métadonnées, après expurgation serveur.
- **Vue normalisée** : projection existante quand le Worker en possède une.
- **Comparaison** : champs conservés, transformés ou ignorés par cette projection. Les significations inconnues restent des hypothèses.
- **Recherche globale** : champs, identifiants, texte, nombres exacts ou approximatifs, intervalles. Les correspondances indiquent la route, le chemin JSON, le parent, le type et la date; une égalité numérique ne prouve pas une identité de ressource.

La consultation du cache ne lance aucun appel Scopely, y compris aucun renouvellement OAuth : le Worker peut uniquement lire le jeton d’accès existant s’il n’a pas expiré, sans l’utiliser auprès de Scopely. Les archives brutes autorisées sont montrées comme archives; un cache normalisé seul indique explicitement que la réponse originale n’a pas été conservée. L’action d’exploration est toujours déclenchée explicitement et affiche les endpoints sélectionnés, le maximum de requêtes prévu, l’avancement et les limitations. La campagne est annulable.

## Tests

`tests/admin-scopely-explorer.test.mjs` couvre les 26 routes OpenAPI exactes, les filtres, les scopes, le consentement, l’isolation des comptes, l’expurgation, les champs inconnus, l’inventaire sans filtre, la pagination, l’absence d’appel Scopely en mode cache, la cadence des offres et la recherche imbriquée.

`tests/admin-scopely-explorer.browser.spec.mjs` exécute le parcours mobile sur Chromium et WebKit. Il vérifie la sélection autorisée, le blocage d’une identité non liée, la recherche numérique, la navigation dans le JSON, le cache sans nouvel appel Scopely, le consentement, la révocation et l’absence de débordement horizontal.
