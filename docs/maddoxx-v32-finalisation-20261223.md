# Maddoxx V3.2 — qualification privée du 23 décembre 2026

## État et périmètre

La PR service 319 et la PR MSF 804 restent en brouillon. Le candidat part du commit
`bda85a26d33b9085fd70c65c2211f24081fcda34`, après le correctif technique
`36a7dcd45de221a829e22015185820b7843247b8`. Les PR 261 et 739 sont hors périmètre.
Aucune fusion ni publication Cloudflare n’a été effectuée. Le contrôle initial de
Cloudflare indique V408 à 100 %, version `5163ef03-ce13-4fd8-a9d4-355665cc0b8f`,
commit `75b87aaf0f089532a5b5f07ee03ad3aa7a8bd5d1`, 33 bindings et 4 crons.

## Couverture des archives

Treize dernières archives personnelles ont été lues, soit 538 instances de
postes, 48 identifiants d’événements et 153 lignes distinctes
(événement, source, index et description). Le même catalogue de référence donne
128 lignes interprétées sur le parent et 143 sur le candidat. Il reste 10 lignes
sans interprétation sémantique fiable. Ce décompte ne mesure ni les actions
réalisables ni tous les comptes existants. 91 instances n’ont pas de scoring
exploitable dans cette réponse de liste. Les données de détail peuvent différer.

Le script `scripts/audit-maddoxx-archives.mjs` fonctionne hors réseau avec un
catalogue et des archives JSON explicitement fournis. Le rapport détaillé est
privé. `analysisVisible` indique la présence d’une action ou d’une ligne non
interprétée dans le résultat du moteur, sans valider le rendu visuel. Les lignes
non interprétées restent à examiner dans la fiche. Une faisabilité inconnue
n’est pas une interprétation inconnue.

La ligne restante du premier corpus est `6b2ae14d673e3566cac9cf72:2`,
« Combattre avec des personnages Incroyable Avenger ». Dans la liste brute,
la ligne porte `cap: 1`, `methods: [{description, points: 1}]` et
`rewardTier: 4`. Elle ne fournit pas d’identifiant de trait. Le nom français
ne permet pas de choisir sûrement entre les traits Avengers distincts du
catalogue. Ne pas imposer une correspondance supposée. Un détail anglais
officiel pourrait lever l’ambiguïté via
`/player/v1/events/6b2ae14d673e3566cac9cf72?lang=en&objRewards=full`.
L’occurrence peut avoir expiré. Aucun appel n’a été effectué pour cette vérification.

Les autres lignes non résolues concernent Fatalis à 7 étoiles, un Acolyte de
Fatalis, Avengers I.A., Héritage de Fatalis, la salle des dangers, un texte de
fragments d’orbe et trois descriptions absentes. Le rapport privé distingue
les sujets non résolus, formes non reconnues et textes absents. Aucune règle
spécifique à un événement n’est ajoutée.

## Récompenses et sources

Sur 124 lignes plafonnées distinctes, 26 portent une structure de récompenses
dans les archives de liste et 98 n’en portent pas. Une absence dans la liste
ne prouve pas une absence chez Scopely. Les identifiants et quantités ne sont
utilisés que lorsqu’ils sont présents. Les points de phase sont séparés des
objets directs et des récompenses de paliers. Les objets au choix ou premium
ne sont pas des gains garantis.

La liste utilise `eventInfo=full`. Le chemin existant de détail utilise
`objRewards=full`, avec son plafond de 12 fiches et trois requêtes simultanées.
Aucun appel supplémentaire Scopely n’a été effectué. La recherche d’illustrations
réutilise les archives officielles existantes, dans la limite déjà configurée.
Une référence peut avoir un nom sans illustration. Le moteur essaie désormais
la référence archivée dans ce cas. L’icône de
`DIMENSIONAL_ARENA_ENERGY` reste inconnue dans la réponse d’item vérifiée,
et ne doit pas être remplacée par une icône supposée. Les détails absents
restent inconnus. La liste brute contient parfois une icône officielle même
quand le catalogue d’items local ne possède pas encore la référence.

Les noms, quantités et identifiants des ressources doivent être vérifiés avant
d’associer une récompense à un objectif. Une récompense de palier partagée ou
une alternative ne doit pas être attribuée plusieurs fois.

## Périodes et échéances

Le registre d’objectifs conserve l’échéance effective la plus proche et retire
uniquement l’occurrence terminée. Une date de réinitialisation ne se déduit pas
du seul libellé hebdomadaire. Une répétition observée n’établit pas à elle seule
un calendrier futur.

Le script `scripts/audit-maddoxx-recurrence.mjs` compare le snapshot public
des séries de courte durée. Sur 22 occurrences candidates, 21 paires adjacentes
de même nom et durée ont été trouvées, dont 8 signatures identiques et 13
différentes. Les séries parallèles empêchent d’assimiler chaque différence à
une rotation démontrée. Pour Incursion dimensionnelle, les occurrences
`6b298fcdef2f52abeb9614f5` et `6b2ae14d673e3566cac9cf78` soutiennent
une répétition conditionnelle. Pour Briseur de volontés, les descriptions de
personnages diffèrent entre séries archivées. La filiation exacte et les futures
conditions restent à confirmer. Les projections conditionnelles n’ajoutent
pas d’actions futures dans À faire.

## Économie

Les coûts sont payés avant tout crédit de récompense. Les crédits confirmables
sont identifiés par objectif ou palier et crédités une seule fois. Les points
futurs du scénario de référence ne financent pas une dépense actuelle. Les
seuils de paliers doivent être atteints dans la séquence explicitement simulée.
Les soldes inconnus ne financent aucune dépense. Les montants nets et les coûts
bruts restent séparés par ressource. Le solde manuel réel ne change pas.

Le classement reprend les coefficients existants et utilise la pression nette
par ressource après vérification de la capacité initiale. La recherche reste
bornée et son ordre peut manquer une séquence possible. Les gains conditionnels,
les alternatives, les gains futurs non confirmés et les récompenses dont la
réclamation n’est pas établie ne financent pas la séquence. Le résultat ne
constitue pas une garantie d’optimalité. Le joueur conserve ses choix.

## Cloudflare et prévisualisation

Une lecture de télémétrie sur 24 h, filtrée sur V408 et
`/admin/events-planner`, a retourné 4 observations, CPU médian 4 ms,
p95 9 ms, maximum 9 ms et durée médiane 470 ms. Cet échantillon ne démontre
ni l’authentification ni la représentativité. Le p99 n’est pas exploitable.
Les pointes CPU observées sur d’autres routes ne permettent pas d’en identifier
la fonction responsable. Aucune mesure Cloudflare V3.2 n’existe. Le modèle
`standard` et les bindings sont visibles dans les réglages, mais la lecture
des abonnements a été refusée faute de permission de facturation. Les quotas
et le coût marginal restent à confirmer. Les simulations locales précédentes
ne remplacent pas une comparaison authentifiée équivalente.

### Prévisualisation envisagée

Une prévisualisation doit être un Worker distinct, sans route de production,
sans cron et avec une application Access dédiée, protégée par PIN et limitée
au propriétaire. Vérifier également l’audience, l’émetteur, la signature et
l’identité dans le Worker. Ne pas exposer les assets directement sur un autre
hôte. Réutiliser les fonctions de vérification Access existantes avec une
audience propre. Les sessions OAuth et les cookies liés à l’origine de
production ne fonctionnent pas automatiquement sur une autre origine.

Ne pas lier le Worker de prévisualisation aux objets durables ou aux buckets
de production en écriture. Les chemins actuels de session, cache et soldes
peuvent écrire. Une copie isolée de données personnelles autorisées, expurgée
des jetons et en lecture seule, permettrait la qualification du moteur, mais
ne démontre pas à elle seule une connexion OAuth sur la nouvelle origine.
Pour conserver OAuth, vérifier avec le fournisseur la possibilité d’un
callback distinct et des sessions isolées avant de choisir cette architecture.
Aucun nouveau collecteur, cron ou appel automatique.

Avant toute création distante, confirmer les quotas et l’absence de frais,
la disponibilité du PIN et de l’audience Access, l’isolation des données et
la configuration OAuth. Tester localement les refus sans identité, avec mauvaise
audience et autre compte, les accès directs aux assets, l’absence d’écriture et
les routes de production. Présenter le choix vérifié au propriétaire et obtenir
son autorisation explicite. Aucun déploiement privé ou public n’a été effectué.

## Qualification

Suite ciblée locale 226/226. Suite générale locale 1 282/1 287 contre
1 275/1 280 sur le parent. Les mêmes cinq échecs historiques de
`tests/game-differential-sync.test.mjs` concernent les rayons DD9, la reprise
d’enqueue et les budgets différentiels. Le [workflow navigateur](https://github.com/Keryas777/losp-roster-service/actions/runs/51333101454)
a réussi sous Chromium et WebKit aux largeurs 320, 375, 390 et 430 px sur le
commit `bc5e7c5cbbf9ada0816279cf53822aa58c5d20a9`. Les captures V3.2 sont
désormais incluses dans les artefacts du workflow suivant. Une émulation WebKit
ne remplace pas la validation physique iPhone.

## Dernier contrôle de production

Une publication extérieure à cette mission a remplacé V408 par V410 à 100 %.
Le déploiement `2aae3e7c-2508-4ca5-aefe-6f7f1cf89ba3` utilise
`71fc040a-0d17-45f6-bd2b-23a2c9ee50ee`, annoté
`git:1fafb55dcae33e491ce73eebbe62ff51a360f0b7` (fusion de la PR 322,
relative à l’Explorateur Scopely). Les PR 320 à 323 sont distinctes du candidat
Maddoxx. Les différences entre les commits de production V408 et V410 concernent
l’Explorateur et ses tests et documents. Le contrôle compte 33 bindings et 4 crons.
Aucune publication n’a été déclenchée par cette mission. Ne pas revenir à V408
sans décision du propriétaire.

Aucune observation de la route `/admin/events-planner` sur V410 n’a été
retournée par la requête de télémétrie sur 24 h. Les chiffres V408 ci-dessus
correspondent à quatre observations, sans preuve d’authentification. Aucun
profilage de fonction ni mesure authentifiée V3.2 sur Cloudflare n’est disponible.

## Comparaison locale complémentaire

Trois exécutions par version, médiane des durées totales en millisecondes.
Le scénario séquentiel utilise les deux événements de la fixture, sans roster
personnel ni trafic réseau. Il ne représente pas une charge simultanée.

| Utilisateurs simulés | Parent durée / CPU | Candidat durée / CPU |
| --- | ---: | ---: |
| 50 | 75,1 / 145,1 | 57,4 / 90,5 |
| 100 | 114,0 / 141,9 | 116,4 / 147,9 |
| 300 | 357,7 / 381,4 | 277,0 / 296,1 |
| 500 | 565,9 / 760,9 | 483,3 / 613,8 |
| 1 000 | 1 046,0 / 1 315,6 | 957,8 / 1 209,7 |

Ces valeurs sont sensibles à la machine et ne permettent pas de conclure à une
réduction du CPU Cloudflare. Aucun appel réseau, R2 ou Scopely dans ce banc.

Le [dernier workflow navigateur](https://github.com/Keryas777/losp-roster-service/actions/runs/51333801792)
a réussi et conserve les captures V3.2. Le workflow général a reproduit cinq
échecs historiques de collecte différentielle. Les suites ciblées et les
contrôles de collecte ont réussi.

## Addendum — contrôle du 25 décembre 2026

Le dernier audit global conservé dans ce dossier comptait 153 lignes distinctes et 143 interprétées sur le candidat d’alors. Les tests de classification ajoutés depuis couvrent désormais les sept formulations identifiables du relevé : Incroyable Avenger, Fatalis à 7 étoiles, Acolyte de Fatalis, Avengers I.A., Héritage de Fatalis, salle des dangers et fragment d’orbe. Les traits d’équipes sont résolus par appartenance complète; les trois lignes dont la description source est vide restent indécidables. L’audit des 153 lignes n’a pas été relancé sur son corpus privé complet : aucun nouveau total interprété n’est affirmé.

Le cache R2 public game-archive/v1/events-daily/current.json a été relu. Sa révision au 25 décembre 2026 (166 événements; updatedAt 00:26:44 UTC) contient des descriptions complètes pour les événements actifs Incursion dimensionnelle et Briseur de volontés. Il ne contient pas les paliers de récompenses détaillés. Le différentiel R2 des matériaux, actualisé à 13:25 UTC, ne contient pas DIMENSIONAL_ARENA_ENERGY; son illustration reste inconnue. Les informations de récompenses non présentes dans les archives ne sont pas reconstituées. Aucun appel Scopely n’a été effectué.

La qualification financière séquentielle passe dans la suite ciblée : coûts débités avant les reçus, et seuls les reçus confirmés financent les étapes suivantes. Elle reste une qualification sur données synthétiques, sans solde de compte ni séquence réelle.

Le contrôle CI du commit candidat 2f04cbe3467ef7b51ff5a4a8986531d7a19b8a2c donne 493/493 tests du planificateur réussis, tests mobiles Chromium/WebKit réussis et validation de fiabilité réussie. La suite générale donne 1 284/1 289 : les cinq échecs historiques portent sur les rayons DD9, la reprise d’enqueue et les budgets différentiels.

La prévisualisation privée est déployée sur maddoxx-v32-preview.deliriousfan7.workers.dev, version 9a21f363-5342-4db5-9804-edd46f25838d, à 100 %. Son accès Cloudflare Access n’autorise que le propriétaire par code OTP, avec une session de quatre heures. Le Worker possède zéro binding et zéro cron; ses données de démonstration sont synthétiques, sans OAuth Scopely, inventaire ni soldes de compte. Le contrôle navigateur a atteint la page Access; le rendu authentifié et l’iPhone physique restent à valider par le propriétaire.

La production n’a pas changé : V410, version 71fc040a-0d17-45f6-bd2b-23a2c9ee50ee, à 100 %, 33 bindings et quatre crons. Aucun changement de forfait ni abonnement n’a été effectué. La PR #319 et la PR MSF #804 restent ouvertes en brouillon.
