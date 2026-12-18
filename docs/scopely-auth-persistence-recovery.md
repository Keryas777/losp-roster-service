# Persistance des autorisations Scopely

## Incident et éléments vérifiés le 18 décembre 2026

Le fichier `roster-batches/v1/events-reference/config.json` est absent du bucket privé. Le code historique y enregistrait la sélection du compte niveau 110, constituée d'un identifiant de session opaque, de la tranche et de la date d'accord. Le jeton lui-même est dans le coffre chiffré `oauth-captains/v1/`. L'absence de sélection ne démontre ni expiration du jeton ni révocation Scopely.

La règle R2 « LoSP - Expiration rosters 7 jours » est active sur `roster-batches/v1/` (604 800 s). Une règle distincte cible `oauth-captains/v1/` à 365 jours. Aucune règle de suppression globale n'a été observée. Le domaine R2 géré est désactivé et aucun domaine personnalisé n'était déclaré. La PR #49 du 18 octobre prescrivait explicitement la règle de sept jours, sans preuve qu'elle ait elle-même créé la règle. La date de disparition fournie est compatible avec une expiration R2. Aucun journal de suppression ne permet d'établir la cause exacte.

L'inventaire R2 en lecture seule comptait 18 objets sous le préfixe du coffre et aucun sous le préfixe de référence historique. Ces objets ne prouvent pas que le compte recherché est encore autorisé. Aucun lien fiable permettant de sélectionner automatiquement le compte n'a été retrouvé. Le contenu des jetons n'a pas été exporté. Les heures de collecte rapportées et l'identité du compte restent à confirmer par le propriétaire dans l'administration.

### Vérification complémentaire de restauration

Le 18 décembre, l'administration de production a présenté deux autorisations actives portant le même nom et la même association MSF vérifiée. La lecture officielle de chaque fiche indique le niveau 110. Une lecture des événements avec la première autorisation a également répondu. La sélection historique ayant disparu, aucune preuve ne permet de déterminer laquelle des deux autorisations avait été choisie. Aucun choix n'a été enregistré en production. La collecte complète avec `eventInfo=full` et la présence de `objectiveEligibility` restent à vérifier après déploiement autorisé et sélection explicite.

La liste de sélection proposée par cette correction utilise le niveau lu dans la fiche déjà interrogée et affiche la date du dernier renouvellement lorsqu'elle est connue. Le serveur vérifie à nouveau le niveau et le scope au moment du choix. Cette date aide à distinguer les entrées sans prouver leur sélection historique.

## Architecture et inventaire

| Données | Emplacement | Durée / comportement |
| --- | --- | --- |
| Collectes et index dérivés | `roster-batches/v1/` | R2 7 jours, selon dernière écriture. Les preuves et index expirés peuvent être reconstruits depuis les sources autorisées. |
| Autorisations capitaines | `oauth-captains/v1/{hash}` | AES-GCM, AAD liée à la clé, validation applicative et règle R2 365 jours. |
| Autorisations du planificateur | `oauth-captains/v1/planner/{hash}` | Même coffre et coordinateur, scopes distincts. Désormais incluses dans le renouvellement horaire. |
| Référence événements | `oauth-reference/v1/events.json` | Sélection opaque privée, sans jeton. Tombstone lors de la désactivation. |
| Santé de la référence | `oauth-reference/v1/events-health.json` | Rapport technique agrégé, remplacé quotidiennement. |
| Audit et preuves de liaison | `oauth-audit/v1/`, `oauth-account-links/v1/` | Métadonnées privées, distinctes des jetons. Vérifier les obligations de purge et de révocation pour ces métadonnées. |
| Sessions historiques | `oauth-sessions/v1/` | Prototype 24 h, non utilisé par le parcours durable. |
| Couverture | `oauth-coverage/v1/` | Données dérivées, distinctes du coffre. Vérifier les TTL effectifs selon les collecteurs. |

Les fonctionnalités Maddoxx, l'explorateur et les collectes invitées réutilisent les autorisations du coffre. Les index d'alliance ne sont pas une preuve d'identité permanente. L'état fonctionnel individuel des 18 objets n'a pas été établi par l'inventaire des clés. Les catégories exactes, autorisations et échéances doivent être vérifiées dans le Worker avec accès administrateur.

Le manuel fourni mentionne une conservation maximale de 30 jours pour les données récupérées. Vérifier séparément les conditions applicables aux autorisations et chaque copie de données de jeu. Le renouvellement des jetons ne renouvelle aucune donnée de jeu. La durée de 365 jours du coffre est une limite technique glissante, sans garantie du fournisseur ni prolongation du consentement.

## Migration et restauration

1. Vérifier les règles de cycle de vie réelles du bucket, y compris les règles globales et les préfixes parents. `oauth-reference/v1/` doit rester hors des règles d'expiration des collectes. Conserver la règle des sept jours. Aucun changement de production n'est inclus dans cette PR.
2. Après qualification et autorisation de déploiement, le contrôle quotidien migre une ancienne sélection encore présente et associée à un coffre valide. Une écriture conditionnelle protège une sélection ou désactivation concurrente. La lecture historique reste disponible pendant la transition.
3. Si la sélection a disparu, utiliser l'écran administrateur existant « Référence commune des objectifs » pour retrouver le compte connu. La sélection vérifie son niveau 110 via Scopely et son scope. Si le compte n'est plus connecté, le propriétaire doit autoriser à nouveau le compte voulu via le flux OAuth existant. Ne jamais choisir automatiquement un autre compte.
4. Vérifier le rapport quotidien et la collecte réelle de `objectiveEligibility`, puis le planificateur. En l'absence de sélection, aucun identifiant d'événement éligible n'est inventé.
5. Retour arrière avant déploiement simple via la branche. Après déploiement, l'ancienne version ne lit pas le nouveau préfixe. Avant toute rétrogradation, prévoir une migration contrôlée de la sélection autorisée ou sa resélection après correction. Ne pas recopier durablement la configuration sous le préfixe temporaire.

## Renouvellement et surveillance

Le coordinateur Durable Object sérialise les opérations par session. Un marqueur privé d'intention, contenant uniquement l'empreinte du jeton, précède l'appel de renouvellement. Après succès, le remplacement R2 est atomique pour un objet et peut être réessayé trois fois avec le même résultat. Après interruption ambiguë, l'ancien jeton n'est pas réutilisé. Si le résultat a déjà été sauvegardé, le marqueur périmé est supprimé au prochain accès. Si le résultat est perdu, une nouvelle autorisation peut être nécessaire. Une transaction atomique entre Scopely et R2 n'est pas disponible.

Un refus explicite 473 conserve le coffre et permet une nouvelle tentative au prochain passage. `invalid_grant` entraîne la suppression locale. Un scope retiré est également traité comme une autorisation à renouveler. Aucune route supplémentaire de rafraîchissement n'est appelée. La surveillance quotidienne réutilise le cron existant, vérifie la sélection, le coffre, l'état de renouvellement et la fraîcheur des événements. Les alertes sont visibles dans l'écran administrateur et les journaux agrégés du Worker. Aucune notification externe supplémentaire n'est configurée.

## Qualification

Tests Node dans `tests/event-reference-persistence.test.mjs`, `tests/game-events-reference.test.mjs` et `tests/captain-persistence.test.mjs`. Ils simulent l'expiration à sept jours, la migration conditionnelle, la révocation, les statuts de santé, la rotation concurrente et interrompue, le statut 473, les rotations sur une longue période et le renouvellement des comptes du planificateur. Les tests utilisent des fournisseurs simulés. Une collecte réelle et une qualification du consentement doivent suivre le déploiement autorisé et, si nécessaire, la sélection par le propriétaire.

Références de politique à contrôler avant activation

- Manuel API interne, section Politique de collecte.
- https://legal.marvelstrikeforce.com/
- https://www.scopely.com/en/legal/tos

Le budget supplémentaire prévu est de 0 €. Ne pas ajouter de bucket, de cron ou de service payant.
