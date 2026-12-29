# Maddoxx V3.5 bis — registre exhaustif de reprise

Date de reprise : 29 décembre 2026. Branche cible : `work/maddoxx-v35-data-ux`, PR #327. Ce registre suit les 51 sections V3.5 originales et les 108 sections V3.5 bis avec des IDs stables. Il indexe les sections et signale les sous-points à clôturer indépendamment; il ne reproduit pas encore mot pour mot les deux longs messages d’instructions. Ceux-ci restent les sources canoniques de la demande.

## État de preuve à l’ouverture

- Vérifié GitHub à la clôture de la passe : PR #327 ouverte, brouillon, non fusionnée; tête `a84e7b1265799a30c10e7e357b9ddd88d3639119`. PR #326 (moteur) reste ouverte/brouillon/non fusionnée, head `8bebbddff0602a01bb1f6abe05256253edce158f`.
- Vérifié Cloudflare : Worker `losp-roster-service`, V415 `54cb7903-438a-4343-a527-97712b20c436`, 100 %, deployment `e5b7b048-e9d0-457c-9620-e351735e2c13`, annotation `git:e953edb858cd4bd3c11ff654c0001512a9fd1e7b`; 33 bindings et 4 crons.
- CI final sur le code `a84e7b1265799a30c10e7e357b9ddd88d3639119` : planificateur #488 518/518 et différentiel 1/1; Chromium/WebKit #502 succès; collecte #180 succès; Worker/OAuth #1403 1 309/1 314. Les cinq échecs sont #746, #747, #748 (tâches DD9) et #765, #766 (budgets), mêmes familles historiques documentées. Le registre a ensuite été mis à jour en commit `61a355069fa476adaaf8991c20b19ff4bdd77a56`. Pas d’iPhone réel, pas de capture comparative inspectée.
- Causes de code établies : plusieurs variantes de portraits gardaient `object-fit:cover`, le texte des `.personal-action` sans image s’étendait à gauche sur toute la grille, et `renderTodo()` filtrait les objectifs par personnage pour progression mais parcourait encore `group.members` en entier pour les récompenses directes. Les changements CSS et récompenses sont enregistrés dans `f8b1ff35`, `09e441b2`, `33bf134d` et les tests associés `5a5205da`/`88195a5e`. L’unité générique « action restante(s) » dans `addActionRow()` a aussi été repérée et corrigée dans `5573a8ec`/`21af902f`, avec test `a84e7b12`.
- Limite d’environnement : la copie d’exécution est hors ligne et ne contient pas le dépôt; la lecture et les écritures GitHub via connecteur ainsi que Cloudflare en lecture seule fonctionnent. Aucun test local, aperçu des artefacts, appel Scopely, lecture d’objet personnel R2 ou recette authentifiée n’a été exécuté. Aucun déploiement n’a été effectué.
- Budget supplémentaire de cette passe : 0 €.

## Statuts

- **Partiel** : code/test antérieur existe, mais la demande BIS ou la recette réelle reste incomplète.
- **Ouvert** : preuve ou correction manquante.
- **Hors périmètre** : explicitement confié au chantier moteur ou reporté par le propriétaire.
- **Préservation/contrôle** : acquis à préserver, sans modification à cette étape.
- Aucun élément ci-dessous n’est marqué « corrigé et vérifié sur iPhone ».

## Registre — V3.5 originale (§1–51)

| ID | Section source / portée | État et preuve de reprise |
|---|---|---|
| V35-01 | §1 — Orientation générale | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-02 | §2 — Références techniques | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-03 | §3 — Séparation des chantiers | **Préservation/contrôle de périmètre** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-04 | §4 — Conservation de l’architecture générale | **Préservation/contrôle de périmètre** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-05 | §5 — Correction de l’affichage des portraits | **Partiel** — CSS `contain` sur variantes de portraits, commit `f8b1ff35`; test/Chromium-WebKit #502 verts. Rendu source intrinsèque et Safari iPhone non contrôlés. |
| V35-06 | §6 — Alignement horizontal des textes | **Partiel** — Colonne réservée dans les rendus ciblés, commit `f8b1ff35`; tests et #502 verts. Pas de preuve pour toutes les cartes ni iPhone. |
| V35-07 | §7 — Séparation visuelle des actions | **Partiel** — `.personal-action` reçoit espacement, marge et fond distinctifs dans `f8b1ff35`; pas de preuve comparative inspectée et pas de qualification de toutes les catégories. |
| V35-08 | §8 — Objectifs individuels et collectifs | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-09 | §9 — Harmonisation des cartes d’actions | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-10 | §10 — Mutualisation des actions entre événements | **Partiel** — Espacement des cartes personnelles ajusté par `f8b1ff35`; ce commit ne change pas la logique de mutualisation entre personnages, reportée par le propriétaire. Pas de preuve iPhone. |
| V35-11 | §11 — Quantités propres à chaque événement | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-12 | §12 — Progression immédiate et future | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-13 | §13 — Échéances et urgences | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-14 | §14 — Correction des unités | **Partiel** — Helper `actionCountLabel` mappe les unités et accords; commits `5573a8ec`, `21af902f`; tests #488 518/518 et différentiel 1/1. |
| V35-15 | §15 — Intégration native de l’Arène dimensionnelle | **Partiel** — Partiel. dimensionArena existe dans le registre; les actions, ressources, disponibilités et projections ne sont pas qualifiées de bout en bout. |
| V35-16 | §16 — Ressources de l’Arène dimensionnelle | **Ouvert** — Le catalogue de 307 items ne contient pas les IDs officiels demandés; non résolu. |
| V35-17 | §17 — Qualification des objectifs d’Incursion dimensionnelle | **Ouvert** — Les objectifs Incursion et compteurs/récompenses restent incomplets. |
| V35-18 | §18 — Objectifs cumulatifs | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-19 | §19 — Reconnaissance d’une action et disponibilité réelle | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-20 | §20 — Intégration stratégique de l’Arène dimensionnelle | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-21 | §21 — Exhaustivité des paliers accessibles | **Partiel** — Partiel vérifié sur fixture. projectedTierRows conserve les seuils franchis; la recette réelle des paliers 31/32 n’est pas close. |
| V35-22 | §22 — Exhaustivité des récompenses accessibles | **Partiel** — Partiel. Les paliers sans métadonnées ne disparaissent plus; attribution/reçus et récompenses réelles restent à qualifier. |
| V35-23 | §23 — Correction des récompenses de personnages | **Ouvert** — Nature des récompenses personnage non établie officiellement. |
| V35-24 | §24 — Harmonisation générale des ressources | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-25 | §25 — Récompenses directes et de paliers | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-26 | §26 — Qualification des objectifs de Briseur de volontés | **Partiel** — Cause démontrée : `renderTodo()` associait les membres d’un groupe entier aux cartes individuelles. Les récompenses d’action sont maintenant filtrées sur les lignes/personnage source dans `app.js` via helpers de `objective-ledger.js` (`09e441b2`, `33bf134d`). Fixtures Vision/Crossbones passent dans #487; vérification du payload récursif et données réelles non faite. |
| V35-27 | §27 — Qualification des objectifs d’Assaut Fatalis | **Ouvert** — Unités de vagues/combat restent à qualifier. |
| V35-28 | §28 — Interprétation des objectifs ISO-8 | **Partiel** — Le mapping ISO P4 niveau 3 → rang 18 existe déjà en V3.5; la présente passe n’a pas résolu les douze objectifs réels. Aucun instantané privé de l’événement disponible pour diagnostiquer toute la chaîne. |
| V35-29 | §29 — Objectifs complexes de déblocage | **Ouvert** — Déblocage et utilisation composés non qualifiés. |
| V35-30 | §30 — Objectifs non plafonnés | **Ouvert** — Sources sans plafond encore données générales, identification individuelle non complète. |
| V35-31 | §31 — Améliorations possibles, recommandées et planifiées | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-32 | §32 — Vérification des coûts | **Ouvert** — Six slots sont stockés mais coût global et inconnues non exhaustivement testés. |
| V35-33 | §33 — Casse d’Annihilus — cas de référence | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-34 | §34 — Cohérence des recommandations affichées | **Ouvert** — Planifications peuvent remonter des événements tiers sans lien avec cible. |
| V35-35 | §35 — Suppression des formulations génériques inutiles | **Ouvert** — Formulations génériques encore présentes. |
| V35-36 | §36 — États de chargement et vérification des coûts | **Ouvert** — État de chargement non qualifié sur appareil physique. |
| V35-37 | §37 — Formatage des nombres | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-38 | §38 — Conservation des événements d’alliance | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-39 | §39 — Conservation de l’onglet Récompenses | **Ouvert** — Onglet conservé; récompenses directes et identités encore incertaines. |
| V35-40 | §40 — Conservation de l’inventaire personnel | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-41 | §41 — Conservation de l’expérience utilisateur | **Ouvert** — Acquis préservés selon la PR, mais recette BIS non réalisée. |
| V35-42 | §42 — Suppression des commentaires de développement | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-43 | §43 — Convergence avec le moteur de calcul | **Partiel** — Contrat partiellement documenté pour récompenses/paliers; les nouveaux contrats de la BIS restent à définir. |
| V35-44 | §44 — Préservation des infrastructures | **Préservé/vérifié** — Cloudflare en lecture seule : V415 id `54cb7903-438a-4343-a527-97712b20c436` à 100 %, deployment `e5b7b048-e9d0-457c-9620-e351735e2c13`; diagramme API couvre 33 bindings et quatre crons. Aucun changement. |
| V35-45 | §45 — Gestion des authentifications | **Ouvert** — Contrôles existants préservés; route privée n’a pas été retestée ici. |
| V35-46 | §46 — Tests et qualification | **Partiel** — Workflow Chromium/WebKit #502 réussi. Aucun test physique iPhone, Android ou PWA dans cette passe. |
| V35-47 | §47 — Organisation des travaux | **Préservation/contrôle de périmètre** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-48 | §48 — Prévisualisation privée | **Partiel** — V415 reste active et privée selon l’état Cloudflare lu; aucun déploiement V3.5 bis. Le lien existant dessert encore la V415 antérieure aux commits BIS. |
| V35-49 | §49 — Budget | **Préservation/contrôle de périmètre** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-50 | §50 — Rapport de livraison | **Ouvert** — Dernier rapport documente l’état V3.5 antérieur, pas le registre BIS. |
| V35-51 | §51 — Critères de réussite | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |

## Registre — V3.5 bis (§1–108)

Pour chaque ligne : correction/règle demandée dans la section source; cause et fichiers doivent être documentés quand ils sont établis; commit/test/preuve sont laissés explicitement absents tant qu’ils n’existent pas.

| ID | Section source / correction demandée | Cause, fichier, commit, preuve et statut |
|---|---|---|
| V35B-001 | §1 — Orientation générale | **Contrôle/registre** — État de référence consigné; suivi de cette section à compléter pendant les corrections. |
| V35B-002 | §2 — État de référence | **Contrôle/registre** — État de référence consigné; suivi de cette section à compléter pendant les corrections. |
| V35B-003 | §3 — Conservation des acquis | **Contrôle/registre** — État de référence consigné; suivi de cette section à compléter pendant les corrections. |
| V35B-004 | §4 — Registre exhaustif des corrections | **Contrôle/registre** — État de référence consigné; suivi de cette section à compléter pendant les corrections. |
| V35B-005 | §5 — Séparation avec le chantier Moteur de calcul | **Hors périmètre partiel** — Les performances/recherche récursive appartiennent à PR #326; seules les règles métier/contrats V3.5 bis restent ouvertes ici. |
| V35B-006 | §6 — Report de la mutualisation entre personnages | **Reporté explicitement** — Ne pas développer de composition automatique entre personnages; conserver et corriger les duplications/maths existantes. |
| V35B-007 | §7 — Portraits toujours rognés | **Partiel** — `.character-portrait`, `.planner-mini-portrait`, portraits d’équipe/recommandation ciblés passent à `contain` avec position centrée (`f8b1ff35`). #502 vert; pas de capture inspectée ni iPhone. |
| V35B-008 | §8 — Taille et lisibilité des portraits | **Partiel** — Cases de portraits agrandies sur certains rendus (`f8b1ff35`); lisibilité réellement perçue et portraits source restent à vérifier sur appareil. |
| V35B-009 | §9 — Alignement horizontal des textes | **Partiel** — Grilles à colonne réservée pour en-têtes command-center, lignes compactes et actions personnelles (`f8b1ff35`); #502 vert, pas preuve d’ensemble visuel. |
| V35B-010 | §10 — Alignement des informations secondaires | **Ouvert** — Aucun alignement complet des statuts, compteurs, échéances et retours à la ligne n’a été démontré; CSS modifié n’équivaut pas à une qualification de ces sous-éléments. |
| V35B-011 | §11 — Séparation visuelle entre objectifs | **Partiel** — Fond, padding et marge des cartes personnelles renforcés dans `f8b1ff35`; aucun comparatif avant/après inspecté et séparation de toutes les catégories non vérifiée. |
| V35B-012 | §12 — Séparation des informations internes | **Ouvert** — Le commit CSS ne démontre pas la séparation de chaque action/condition/progression/récompense/échéance. |
| V35B-013 | §13 — Halo d’urgence | **Ouvert** — Aucune nouvelle preuve que le halo suit l’échéance individuelle, ni capture de son isolation entre cartes. |
| V35B-014 | §14 — Harmonisation des cartes | **Partiel** — Les cartes personnelles et les variantes de portrait touchées seulement; toutes les catégories (terminées, dépenses, séries, récompenses) ne sont pas couvertes. |
| V35B-015 | §15 — Espacement des icônes de ressources | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-016 | §16 — Portraits des objectifs collectifs | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-017 | §17 — Portraits manquants dans la planification | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-018 | §18 — Suppression des répétitions inutiles | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-019 | §19 — Libellés des actions | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-020 | §20 — Formatage numérique | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-021 | §21 — Absence de commentaires de développement | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-022 | §22 — Correction des niveaux d’équipement | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-023 | §23 — Vérification des conditions minimales | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-024 | §24 — Attribution individuelle des récompenses | **Partiel** — Cause et correctif application démontrés : la carte personnelle utilisait tout `group.members`; maintenant `entryMembers` (objectif/personnage) dans `app.js`, helpers ledger. Tests Vision/Crossbones #488 verts. Données réelles et propagation moteur restent ouvertes. |
| V35B-025 | §25 — Suppression des duplications de récompenses | **Partiel** — Les cartes action dédupliquent par ID objectif via `directRewardsForActionMembers`; scénario dédié dans #488. Les projections, reçus, inventaire simulé et onglet Récompenses ne sont pas globalement qualifiés. |
| V35B-026 | §26 — Récompenses directes et récompenses de paliers | **Ouvert** — Le changement cible les récompenses directes par objectif; aucune preuve nouvelle ne qualifie la séparation de toutes les récompenses de paliers dans les projections/récursion. |
| V35B-027 | §27 — Unités des objectifs | **Partiel** — `actionCountLabel` utilisée dans les cartes À faire, indisponibles, listes compactes et plan command-center; unités testées wave/card/activity/combat plus défaut action. #488 vert. |
| V35B-028 | §28 — Compteurs cumulatifs | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-029 | §29 — Échéances individuelles | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-030 | §30 — Actions gratuites immédiates et futures | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-031 | §31 — Répétitions quotidiennes | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-032 | §32 — Présentation des connexions quotidiennes | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-033 | §33 — Disponibilité réelle des actions | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-034 | §34 — Arène dimensionnelle | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-035 | §35 — Actions propres à l’Arène dimensionnelle | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-036 | §36 — Ressources d’Arène dimensionnelle | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-037 | §37 — Compte à rebours de Groël | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-038 | §38 — Salle des dangers | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-039 | §39 — Autres modes et activités | **Ouvert** — La V3.5 ajoute un registre dimensionArena, mais cela ne démontre pas actions/compteurs/disponibilité/récompenses; Groël, Salle des dangers et objectifs réels restent à qualifier. |
| V35B-040 | §40 — Coefficients stratégiques | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-041 | §41 — Tyrannie d’émeraude — projection générale | **Ouvert** — Les valeurs historiques de Tyrannie sont des cas de contrôle fournis par le propriétaire; aucune validation actuelle sur données personnelles n’a été réalisée dans cette reprise. |
| V35B-042 | §42 — Tyrannie d’émeraude — récompenses accessibles | **Ouvert** — Les valeurs historiques de Tyrannie sont des cas de contrôle fournis par le propriétaire; aucune validation actuelle sur données personnelles n’a été réalisée dans cette reprise. |
| V35B-043 | §43 — Tyrannie d’émeraude — planification du palier 31 | **Ouvert** — Les valeurs historiques de Tyrannie sont des cas de contrôle fournis par le propriétaire; aucune validation actuelle sur données personnelles n’a été réalisée dans cette reprise. |
| V35B-044 | §44 — Tyrannie d’émeraude — ISO-8 P4 niveau 3 | **Ouvert** — Les valeurs historiques de Tyrannie sont des cas de contrôle fournis par le propriétaire; aucune validation actuelle sur données personnelles n’a été réalisée dans cette reprise. |
| V35B-045 | §45 — Tyrannie d’émeraude — investissements | **Ouvert** — Les valeurs historiques de Tyrannie sont des cas de contrôle fournis par le propriétaire; aucune validation actuelle sur données personnelles n’a été réalisée dans cette reprise. |
| V35B-046 | §46 — Incursion dimensionnelle — projection quotidienne | **Ouvert** — Les valeurs historiques Incursion sont des cas de contrôle; ID/icônes/rewards/disponibilité et priorité de planification restent à qualifier par sources réelles. |
| V35B-047 | §47 — Incursion dimensionnelle — objectifs hebdomadaires | **Ouvert** — Les valeurs historiques Incursion sont des cas de contrôle; ID/icônes/rewards/disponibilité et priorité de planification restent à qualifier par sources réelles. |
| V35B-048 | §48 — Incursion dimensionnelle — récompenses | **Ouvert** — Les valeurs historiques Incursion sont des cas de contrôle; ID/icônes/rewards/disponibilité et priorité de planification restent à qualifier par sources réelles. |
| V35B-049 | §49 — Incursion dimensionnelle — paliers | **Ouvert** — Les valeurs historiques Incursion sont des cas de contrôle; ID/icônes/rewards/disponibilité et priorité de planification restent à qualifier par sources réelles. |
| V35B-050 | §50 — Incursion dimensionnelle — planification incorrectement orientée | **Ouvert** — Les valeurs historiques Incursion sont des cas de contrôle; ID/icônes/rewards/disponibilité et priorité de planification restent à qualifier par sources réelles. |
| V35B-051 | §51 — Briseur de volontés — projection immédiate | **Ouvert** — Les compteurs et paliers historiques Briseur sont cas de contrôle; répartition des six points, rewards directs, conditions et plan de palier restent à qualifier. |
| V35B-052 | §52 — Briseur de volontés — objectifs supplémentaires | **Ouvert** — Les compteurs et paliers historiques Briseur sont cas de contrôle; répartition des six points, rewards directs, conditions et plan de palier restent à qualifier. |
| V35B-053 | §53 — Briseur de volontés — récompenses individuelles | **Partiel** — Fixture Vision/Crossbones vérifie 20/30 Jetons du S.T.R.I.K.E. et 250 000 Or chacun; #488 réussi. Torche/Whiplash sur données officielles non audités. |
| V35B-054 | §54 — Briseur de volontés — planification du palier 22 | **Ouvert** — Les compteurs et paliers historiques Briseur sont cas de contrôle; répartition des six points, rewards directs, conditions et plan de palier restent à qualifier. |
| V35B-055 | §55 — Briseur de volontés — récompenses des paliers | **Ouvert** — Les compteurs et paliers historiques Briseur sont cas de contrôle; répartition des six points, rewards directs, conditions et plan de palier restent à qualifier. |
| V35B-056 | §56 — Plan de bataille de l’Assaut de Fatalis | **Ouvert** — Casse/Assaut et cascade du 27 décembre non reconstitués par cette reprise; archives personnelles actuelles non lues. |
| V35B-057 | §57 — Casse d’Annihilus — audit des objectifs | **Ouvert** — Casse/Assaut et cascade du 27 décembre non reconstitués par cette reprise; archives personnelles actuelles non lues. |
| V35B-058 | §58 — Déblocage puis utilisation de personnages | **Ouvert** — Casse/Assaut et cascade du 27 décembre non reconstitués par cette reprise; archives personnelles actuelles non lues. |
| V35B-059 | §59 — Casse d’Annihilus — cas de référence | **Ouvert** — Casse/Assaut et cascade du 27 décembre non reconstitués par cette reprise; archives personnelles actuelles non lues. |
| V35B-060 | §60 — Cascade personnelle du 27 décembre | **Ouvert** — Casse/Assaut et cascade du 27 décembre non reconstitués par cette reprise; archives personnelles actuelles non lues. |
| V35B-061 | §61 — Nature des récompenses de personnages | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-062 | §62 — Cohérence des récompenses entre composants | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-063 | §63 — Récompenses manquantes | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-064 | §64 — Identifiants et icônes | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-065 | §65 — Six slots d’équipement | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-066 | §66 — Calcul complet des coûts | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-067 | §67 — Ressources inconnues | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-068 | §68 — Améliorations possibles, recommandées et planifiées | **Ouvert** — Nature des rewards, résolution de métadonnées, six slots, coûts complets et inconnues non démontrés par les tests précédemment référencés. |
| V35B-069 | §69 — Priorité au palier visé | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-070 | §70 — Explication des recommandations | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-071 | §71 — Cibles non atteintes | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-072 | §72 — Tous les paliers franchis | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-073 | §73 — Découverte des actions après amélioration | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-074 | §74 — Sources sans plafond | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-075 | §75 — Réclamations et réinvestissements | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-076 | §76 — Message persistant de vérification des coûts | **Ouvert** — Cohérence de planification/réclamations n’a pas été requalifiée sur les anomalies BIS; écran de vérification des coûts et résultats projetés à vérifier. |
| V35B-077 | §77 — Blocage physique de l’interface | **Hors périmètre partiel** — Gel complet confirmé par le propriétaire sur iPhone à 08:01; relève de l’optimisation moteur (#326). Aucun correctif de performance n’est revendiqué. |
| V35B-078 | §78 — Navigation principale | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-079 | §79 — Onglet À faire | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-080 | §80 — Onglet Événements | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-081 | §81 — Événements d’alliance | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-082 | §82 — Onglet Récompenses | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-083 | §83 — Onglet Inventaire | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-084 | §84 — Or et noyaux manuels | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-085 | §85 — Persistance et rafraîchissement | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-086 | §86 — Descriptions officielles | **Ouvert** — Acquis à préserver; la recette BIS n’a pas vérifié les parcours, persistance, récompenses ou sections sur iPhone. |
| V35B-087 | §87 — Architecture existante | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-088 | §88 — Compatibilité mobile | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-089 | §89 — Cache et version réellement affichée | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-090 | §90 — Collectes Scopely | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-091 | §91 — Infrastructure Cloudflare | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-092 | §92 — Authentification et accès privé | **Partiel** — API Access confirme l’application `.../admin` couvre `/admin/*`, politique allow unique pour l’identité propriétaire et provider One-Time PIN présent. La route a répondu dans un navigateur sans compte MSF connecté; rejet anonyme indépendant et parcours OTP de bout en bout non testés. |
| V35B-093 | §93 — Périmètres indépendants | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-094 | §94 — Branches et PR | **Contrôle/registre** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-095 | §95 — Budget | **Contrôle/registre** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-096 | §96 — Tests unitaires spécifiques | **Tests ciblés passés** — Run #488 : 518/518 planificateur et test différentiel 1/1, dont les fixtures reward/alignment/unit BIS. Ce résultat ne couvre pas toute la matrice des 108 sections. |
| V35B-097 | §97 — Tests différentiels | **Partiel** — Aucun comparatif systématique avant/après des sorties réelles n’a été produit. |
| V35B-098 | §98 — Tests des données réelles | **Ouvert** — Aucune donnée personnelle actuelle ni archive R2 personnelle n’a été lue dans cette passe; les tests restent synthétiques. |
| V35B-099 | §99 — Qualification visuelle | **Non qualifié visuellement** — #502 Chromium/WebKit réussi, mais artefacts non ouverts et comparatif avant/après non produit. Pas de preuve iPhone. |
| V35B-100 | §100 — Tests automatisés généraux | **Partiel** — #488 518/518 + diff 1/1; #502 Chromium/WebKit succès; #180 collecte succès; #1403 Worker/OAuth 1 309/1 314 avec 5 échecs historiques #746–748, #765–766. Les cinq ne sont pas présentés comme nouveaux succès. |
| V35B-101 | §101 — Qualification indépendante de chaque correction | **Partiel** — Un statut distinct est consigné par section dans ce registre; plusieurs exigences élémentaires dans une section restent à subdiviser et prouver. |
| V35B-102 | §102 — Contrôle avant déploiement | **Non déployé** — Aucun contrôle BIS avant déploiement complet ni nouveau déploiement effectué; V415 reste la seule version active. |
| V35B-103 | §103 — Déploiement privé | **Non déployé** — Les corrections de la PR #327 n’ont pas été publiées; le lien privé reste sur V415. Ce choix respecte l’interdiction d’annoncer un nouveau déploiement sans qualification complète. |
| V35B-104 | §104 — Recette physique du propriétaire | **Préparation incomplète** — Route connue et consultée; elle sert V415. La checklist finale de recette V3.5 bis doit accompagner un futur déploiement qualifié. |
| V35B-105 | §105 — Coordination avec le moteur de calcul | **Partiel** — Périmètre et cause reward/unit documentés dans le registre; aucun dossier complet de convergence n’est finalisé pour le moteur #326. |
| V35B-106 | §106 — Documentation persistante et point de reprise | **Partiel** — Point de reprise et registre persistent sur branche; le document indexe les 51+108 sections mais ne reproduit pas mot pour mot les instructions, qui restent sources canoniques. |
| V35B-107 | §107 — Rapport final obligatoire | **Partiel** — Rapport conversationnel cumulatif livré avec les limites explicites; validation complète V3.5 bis non atteinte. |
| V35B-108 | §108 — Critères de réussite | **Non atteint** — Corrections ciblées enregistrées/tests passés, mais la recette iPhone, la qualification des données réelles et la majorité des sections demeurent ouvertes. |

## Dernier point de reprise

À l’ouverture de cette passe, le commit V3.5 déployé reste `e953edb858cd4bd3c11ff654c0001512a9fd1e7b` (Worker V415). La tête PR #327 était uniquement documentaire, `8232084df5b3763845886c00ffdc231553ae4752`. Le code V3.5 existant n’a pas été modifié. Les tests de la PR ne valident pas les anomalies physiques rapportées. Les actions restantes prioritaires sont : corriger l’alignement et le recadrage des variantes de carte; ajouter la couverture Vision/Crossbones avec rewards propres; auditer le pipeline objectif–récompense; qualifier les 12 ISO réels et les modes (Incursion/Groël/Salle des dangers); corriger compteurs/projections; exécuter CI sur les nouveaux commits; produire preuves navigateur; puis seulement décider si un déploiement privé contrôlé est suffisamment qualifié. Aucun déploiement ou changement de sécurité n’a eu lieu pendant la création du registre.


## Clôture de la reprise du 29 décembre

- Commits BIS : registre initial `8581b1d8`; CSS `f8b1ff35`; ledger reward `09e441b2`; intégration des rewards `33bf134d`; test initial `5a5205da`; correction du fixture `88195a5e`; helper d’unité `5573a8ec`; intégration interface `21af902f`; tests unités `a84e7b12`; état final du registre `61a35506`.
- Dernier run code : PR #327, tête code `a84e7b1265799a30c10e7e357b9ddd88d3639119`. Planificateur #488 518/518, différentiel 1/1, Chromium/WebKit #502 réussi, collecte #180 réussie, Worker/OAuth #1403 1 309/1 314 avec cinq échecs historiques déjà documentés (#746–748, #765–766).
- Cloudflare reste V415, version `54cb7903-438a-4343-a527-97712b20c436`, 100 %, deployment `e5b7b048-e9d0-457c-9620-e351735e2c13`; 33 bindings et quatre crons. Pas de publication BIS.
- Route privée : `https://losp-roster-service.deliriousfan7.workers.dev/admin/events-planner`. App Access `/admin/*`, allow propriétaire seule, provider One-Time PIN présent. Le navigateur de contrôle a affiché l’app et « Aucun compte MSF n’est connecté dans ce navigateur »; cela ne qualifie pas le parcours Scopely personnel.
- Budget additionnel : 0 €. Aucun nouvel appel Scopely, aucune lecture de données personnelles R2, aucune modification Cloudflare, aucune dépense.
- Retour arrière : aucun déploiement BIS à annuler; V415 reste actif. La référence précédente V414/commit `dffaa1cd392cdf31ffd72fc15de3c9dd69098abc` demeure la base de rollback si un déploiement futur est explicitement validé.


## Qualification BIS et aperçu privé — 29 décembre 2026

Cette mise à jour complète et remplace les états de qualification antérieurs de la reprise du 29 décembre. Le code fonctionnel qualifié est le commit `e521af47985675e5d0ce977f8c0902d124436897`; la PR #327 reste ouverte, en brouillon et non fusionnée.

### Corrections BIS confirmées dans le code

- Le partage d’une action entre événements exige le même ensemble exact d’identifiants de personnages nommés, les mêmes propriétés d’équipe et les mêmes exigences compatibles. Deux personnages distincts ne sont plus fusionnés.
- Les récompenses directes sont groupées par événement; l’interface n’additionne pas les récompenses de plusieurs événements.
- L’étiquette d’équipement indique la transition seulement si elle est nécessaire; une condition déjà satisfaite et une valeur inconnue reçoivent des états distincts.
- Toutes les variantes de portraits visées utilisent `contain`, sans déformation; les lignes sans image conservent la colonne du portrait. L’écart entre objectifs est augmenté.

### Résultats CI au commit de code

- Event planner #495 : 521 tests réussis, 0 échec; contrôle différentiel 1/1 réussi.
- Event planner mobile browsers #509 : Chromium et WebKit réussis.
- Validate collection reliability #187 : réussi.
- Worker OAuth #1410 : 1 312 réussis sur 1 317; les échecs restent les tests #749, #750, #751 (files/réponses DD9) et #768, #769 (budgets partagés historiques). Ils ne sont pas corrigés ni comptés comme réussis dans cette livraison.

### Prévisualisation privée prête pour recette

- Worker `maddoxx-v35bis-preview`, version Cloudflare `1ba8fcd9-014a-4803-93af-cbcda38223f6`, déploiement `e317ad3b-f0e6-408b-8bde-7d9a3ceeeae2`, à 100 %.
- Assets épinglés sur le commit de code `e521af47985675e5d0ce977f8c0902d124436897`.
- Application Access `Maddoxx V3.5 BIS private preview`, domaine `maddoxx-v35bis-preview.deliriousfan7.workers.dev`, session 4 h, provider One-Time PIN et politique allow propriétaire uniquement.
- Vérification Cloudflare : aucun binding; aucun cron; previews désactivés; logs/traces désactivés.
- Les données servies sont synthétiques. Cet aperçu ne lit pas le roster personnel, les archives R2 ni les services de production.
- Contrôle statique du contrat API : les neuf ressources utilisées par `app.js` (`balances`, `character-names`, `detail`, `events`, `inventory`, `item-references`, `roster`, `status`, `upgrade-costs`) figurent toutes dans le routeur du Worker (9/9).

URL de recette : https://maddoxx-v35bis-preview.deliriousfan7.workers.dev

La recette visuelle Chromium/WebKit est passée, mais les captures automatisées n’ont pas été inspectées visuellement dans cette reprise. La validation physique iPhone et la comparaison des portraits, du recalage du texte et de la séparation des objectifs restent à effectuer par le propriétaire dans l’aperçu ci-dessus. Il faut également vérifier les données personnelles dans le parcours habituel; aucune donnée personnelle actuelle n’a été lue.

Production `losp-roster-service` n’a pas été modifiée. Aucun appel Scopely supplémentaire, aucune lecture de données personnelles, aucun binding ou cron ajouté, aucune dépense.

## Addendum — poursuite opérationnelle du 29 décembre 2026

- Tête vérifiée de la PR #327 : `3f97ac23fe2172799dc984ef52b9bc1884372038`. PR #327 demeure ouverte, en brouillon et non fusionnée; PR #326 n’a pas été modifiée.
- Corrections enregistrées depuis la tête précédente : récompenses directes filtrées par personnage, conservation des attributs de récompense structurés, partage d’une action uniquement pour le même personnage et exigences compatibles, libellés d’unités, reconnaissance ISO P4 niveau 3 sur 12 lignes, et identification des modes Battleworld, Arène dimensionnelle, Groël et Salle des dangers.
- Les actions Battleworld, Groël et Arène dimensionnelle restent non réalisables tant que leur disponibilité n’est pas fournie. L’archive historique confirme les descriptions françaises réellement utilisées. Les tests ajoutés distinguent reconnaissance et disponibilité.
- CI sur les têtes immédiatement précédentes : navigateur Chromium/WebKit #551 réussi; collecte #229 réussie. Le planificateur #537 et Worker/OAuth #1452 affichent encore l’ancien résultat « Clear Waves »; Worker/OAuth affiche en plus les cinq échecs historiques DD9/budgets (1 319/1 325). Le code actuel contient la correction d’unité et de disponibilité, mais cette correction n’est pas qualifiée tant qu’un workflow sur la tête courante ne la confirme pas.
- Aucun déploiement, aucune collecte Scopely, aucune lecture des données personnelles et aucune modification Cloudflare n’ont été réalisés. La prévisualisation V3.5 BIS existante reste synthétique; elle n’est pas présentée comme une validation des données réelles.
- Budget supplémentaire : 0 €. La recette physique iPhone demeure ouverte.


## Addendum — qualification du correctif d’unité Battleworld — 29 décembre 2026

- Tête vérifiée de la PR #327 : `3b0129873b4eb20e93e663f37c9f4583a0589c42`. PR ouverte, en brouillon, non fusionnée. PR #326 n’a pas été modifiée.
- Cause corrigée : le classifieur attribuait l’unité `wave` à tout objectif Battleworld. Désormais, cette unité est réservée à « Clear Waves / Éliminer des vagues »; une participation ou un combat Battleworld ne reçoit plus ce compteur sans preuve textuelle.
- Fichiers du correctif : `public/event-planner/lib/classify.js`, `public/event-planner/lib/combat-language.js`, `tests/event-planner/classify.test.js`.
- CI sur la tête courante : Event planner #542 529/529 et différentiel 1/1; Chromium/WebKit #556 réussis; collecte #234 réussie; Worker/OAuth #1457 1 320/1 325. Les cinq échecs restent les tests historiques DD9 #757–759 et budgets #776–777.
- Aucun déploiement, aucune collecte Scopely, aucune lecture de données personnelles et aucune modification Cloudflare. V415 reste l’actif de production; l’aperçu BIS existant reste synthétique. Pas de recette iPhone revendiquée.
- Budget supplémentaire : 0 €. La qualification authentifiée réelle, le référentiel d’items d’Arène dimensionnelle, les récompenses/personnages encore inconnus et le reste du registre V3.5 bis restent ouverts; la performance du planificateur reste au chantier #326.


## Addendum — unités d’action confirmées sur archive réelle — 29 décembre 2026

- Tête de code qualifiée : `b317cef94b928aeeaf1d98cfac22e7cea0457318`. PR #327 reste ouverte en brouillon. PR #326 reste à `06d2cac1e9efd88296375730509186a289685cc5`, sans modification.
- Le classifieur n’infère plus « vague » pour un combat Battleworld générique. Il conserve l’unité portée par la source : combat, défense, victoire, carte, partie/activité ou vague. Le cas Battleworld reste conditionnel quant à sa disponibilité personnelle.
- Le test de bout en bout lit les descriptions officielles de la fixture d’archive `command-archive-v32.json` (D’Arène, Groël et Battleworld) et vérifie les unités distinctes.
- Tests sur le code : Event planner #548 530/530 et différentiel 1/1; Chromium/WebKit #562 réussis; collecte #240 réussie. Worker/OAuth #1463 : 1 321/1 326, avec les cinq échecs historiques des files DD9 et budgets (#758–760, #777–778; numéros décalés par l’ajout de test).
- Aucun déploiement, accès aux archives personnelles, appel Scopely ou changement Cloudflare. Production V415 et ses 33 bindings/quatre crons restent inchangés. L’aperçu privé existant demeure synthétique; recette physique iPhone non effectuée.
- Budget supplémentaire : 0 €. La disponibilité d’une prévisualisation V3.5 BIS branchée aux données réelles, les métadonnées officielles manquantes et les autres éléments ouverts du registre restent à traiter.
