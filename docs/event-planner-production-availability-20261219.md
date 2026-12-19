# Disponibilité des événements personnels Maddoxx

## Incident du 19 décembre 2026

À 16:26:49–16:26:57 UTC, les journaux Cloudflare de la version
`05912a90-d9d7-4740-98ef-5b3f9180cf39` montrent des réponses 502
pour les routes personnelles FR et EN, y compris dans le Durable Object.
Le statut de connexion ne garantit pas la disponibilité de cette liste.

Une comparaison ponctuelle en production, sur le compte de référence déjà
autorisé, a reproduit la requête précédente et la requête corrigée. Seuls
les agrégats ont été conservés dans le journal privé de qualification.

| Requête | HTTP | Lignes | Métadonnées de pagination | Résultat |
| --- | --- | --- | --- | --- |
| FR et EN sans page explicite | 200 | 109 par langue | `perTotal` seul | `incomplete-pagination` |
| FR et EN avec `page=1&perPage=10000` | 200 | 109 par langue | `page=1`, `perPage=10000`, `perTotal=109` | complet |

Les réponses observées ne contenaient pas `asOf`. Les identifiants étaient
valides et uniques. Le rejet de la pagination provoquait les 502, puis le
masquage des événements dans l’interface. La comparaison réelle a été
exécutée après le déploiement contrôlé de la PR #277, workflow
[50513263423](https://github.com/Keryas777/losp-roster-service/actions/runs/50513263423),
version Cloudflare `d37884cf-793c-4509-ab27-b8b9d2734522`.

## Correction

La première page est demandée explicitement. Les pages suivantes suivent
la taille effective annoncée. Les vérifications de total, d’unicité et de
cohérence restent actives. Les caches complets v1 récents peuvent être lus
dans la même session et la même langue. Une erreur transitoire peut conserver
une sélection complète de moins de quinze minutes, avec sa date de collecte.
Un refus d’accès invalide les caches concernés. L’actualisation demande
explicitement une nouvelle collecte, limitée à une demande par dix secondes
et par langue. Aucun catalogue public n’est substitué aux données personnelles.

La qualification ponctuelle et son déclencheur ont été retirés après la
comparaison. Les journaux de succès ne contiennent que langue, nombre de
pages et total.

## Validation

Les tests ciblés couvrent la forme réellement observée, la migration des
caches, les changements de session, les refus d’accès et les données
incomplètes. Les tests navigateur couvrent le chargement, l’actualisation,
le rechargement, les objectifs et les parcours de planification.
Les cinq échecs de la suite globale concernant les rayons DD9 et le budget
partagé étaient présents sur la base de comparaison.

La validation physique reste à effectuer sur iPhone avec le compte connecté.
Vérifier la liste après rechargement, les objectifs, le plan individuel,
le plan global et l’absence d’opportunités inéligibles.
