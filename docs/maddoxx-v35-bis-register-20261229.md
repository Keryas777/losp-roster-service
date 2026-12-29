# Maddoxx V3.5 bis — registre exhaustif de reprise

Date de reprise : 29 décembre 2026. Branche cible : `work/maddoxx-v35-data-ux`, PR #327. Ce registre est créé avant toute modification de code dans la présente passe. Il suit les 51 sections V3.5 originales et les 108 sections V3.5 bis. Le titre de section est l’identifiant de la demande source; les sous-points restent dans le message V3.5 bis et sont à clôturer indépendamment lorsque leurs preuves sont distinctes.

## État de preuve à l’ouverture

- Vérifié GitHub : PR #327 ouverte, brouillon, non fusionnée; tête `8232084df5b3763845886c00ffdc231553ae4752`. PR #326 (moteur) également ouverte/brouillon/non fusionnée, head `8bebbddff0602a01bb1f6abe05256253edce158f`.
- Vérifié Cloudflare : Worker `losp-roster-service`, V415 `54cb7903-438a-4343-a527-97712b20c436`, 100 %, deployment `e5b7b048-e9d0-457c-9620-e351735e2c13`, annotation `git:e953edb858cd4bd3c11ff654c0001512a9fd1e7b`; 33 bindings et 4 crons.
- Référence déjà enregistrée : planificateur #429 513/513 + différentiel; collecte #121 106/106; Chromium/WebKit #443; Worker/OAuth #1343 1 304/1 309 avec cinq échecs identiques au parent #1337. Sur la tête documentaire actuelle #8232084, les runs #446/#460/#138 sont verts; #1361 Worker/OAuth est en échec. Aucun iPhone réel n’a été testé dans cette passe.
- Cause CSS démontrée par source : certains rendus de portraits utilisent encore `object-fit:cover` (dont `.planner-mini-portrait`, `.cc-plan-action-head .character-portrait`, `.objective-group-portrait`, `.team-portrait` et les recommandations partagées); `.personal-action > .planner-compact-copy` étend le texte sans portrait sur les deux colonnes. Les sélecteurs `:has()` et les rendus variés font que le fix du slot `.action-row` ne couvre pas toutes les cartes. Fichiers source concernés confirmés : `public/event-planner/styles.css`, `public/event-planner/app.js`; aucun correctif BIS n’est encore commis.
- Limite d’environnement : la copie d’exécution est hors ligne et ne contient pas le dépôt; la lecture GitHub/Cloudflare est possible, mais aucun test local ou aperçu avec les données personnelles n’a été exécuté. Aucun déploiement n’est autorisé par cette reprise sans nouvelle qualification.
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
| V35-05 | §5 — Correction de l’affichage des portraits | **Partiel** — Partiel. Le slot d’action et object-fit:contain existent, mais d’autres rendus utilisent encore object-fit:cover; la recette physique contredit l’efficacité. |
| V35-06 | §6 — Alignement horizontal des textes | **Partiel** — Partiel. Le rendu action-row réserve un slot; personal-action laisse le texte sans portrait prendre toute la largeur (cause CSS démontrée). |
| V35-07 | §7 — Séparation visuelle des actions | **Ouvert** — Cause partiellement établie : personnal-actions sont des cartes peu contrastées; les captures exactes ne sont pas disponibles ici. |
| V35-08 | §8 — Objectifs individuels et collectifs | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-09 | §9 — Harmonisation des cartes d’actions | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-10 | §10 — Mutualisation des actions entre événements | **Partiel** — Partiel. Espacement de base augmenté; les cartes personnelles restent marginées de 5 px et sans fond distinctif suffisant. |
| V35-11 | §11 — Quantités propres à chaque événement | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-12 | §12 — Progression immédiate et future | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-13 | §13 — Échéances et urgences | **Non qualifié** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-14 | §14 — Correction des unités | **Ouvert** — Unités sur les actions restent en partie génériques; aucune qualification exhaustive. |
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
| V35-26 | §26 — Qualification des objectifs de Briseur de volontés | **Ouvert** — Attribution directe par objectif et doublons restent à vérifier; risque explicite. |
| V35-27 | §27 — Qualification des objectifs d’Assaut Fatalis | **Ouvert** — Unités de vagues/combat restent à qualifier. |
| V35-28 | §28 — Interprétation des objectifs ISO-8 | **Partiel** — Partiel. Le mapping P4 niveau 3 → rang cumulatif 18 est codé/testé; les douze objectifs réels restent non interprétés sur iPhone. |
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
| V35-44 | §44 — Préservation des infrastructures | **Ouvert** — Infrastructure vérifiée avant BIS; aucun changement au cours de cette reprise. |
| V35-45 | §45 — Gestion des authentifications | **Ouvert** — Contrôles existants préservés; route privée n’a pas été retestée ici. |
| V35-46 | §46 — Tests et qualification | **Partiel** — Tests existants consultés; ils ne couvrent pas les anomalies V3.5 bis. |
| V35-47 | §47 — Organisation des travaux | **Préservation/contrôle de périmètre** — Aucune vérification individuelle de la demande BIS n’est enregistrée à ce stade. |
| V35-48 | §48 — Prévisualisation privée | **Partiel** — V415 privée déployée; elle contient le code V3.5 antérieur à la recette iPhone BIS, pas une version corrigée BIS. |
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
| V35B-007 | §7 — Portraits toujours rognés | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-008 | §8 — Taille et lisibilité des portraits | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-009 | §9 — Alignement horizontal des textes | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-010 | §10 — Alignement des informations secondaires | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-011 | §11 — Séparation visuelle entre objectifs | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-012 | §12 — Séparation des informations internes | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-013 | §13 — Halo d’urgence | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-014 | §14 — Harmonisation des cartes | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-015 | §15 — Espacement des icônes de ressources | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-016 | §16 — Portraits des objectifs collectifs | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-017 | §17 — Portraits manquants dans la planification | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-018 | §18 — Suppression des répétitions inutiles | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-019 | §19 — Libellés des actions | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-020 | §20 — Formatage numérique | **Ouvert** — Cause source partielle confirmée dans CSS : plusieurs variantes de portrait restent en `object-fit:cover`; les cartes personnelles sans image utilisent une règle de pleine largeur. Aucun correctif BIS ni capture comparative n’est encore enregistré. |
| V35B-021 | §21 — Absence de commentaires de développement | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-022 | §22 — Correction des niveaux d’équipement | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-023 | §23 — Vérification des conditions minimales | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
| V35B-024 | §24 — Attribution individuelle des récompenses | **Ouvert** — Anomalie de récompenses signalée par la recette; pas de trace par objectif/fixture Vision–Crossbones dans les changements actuels. Non corrigée/non vérifiée. |
| V35B-025 | §25 — Suppression des duplications de récompenses | **Ouvert** — Anomalie de récompenses signalée par la recette; pas de trace par objectif/fixture Vision–Crossbones dans les changements actuels. Non corrigée/non vérifiée. |
| V35B-026 | §26 — Récompenses directes et récompenses de paliers | **Ouvert** — Anomalie de récompenses signalée par la recette; pas de trace par objectif/fixture Vision–Crossbones dans les changements actuels. Non corrigée/non vérifiée. |
| V35B-027 | §27 — Unités des objectifs | **Ouvert** — Aucune correction BIS n’est encore commise; cause, fichiers spécifiques, tests différentiels et preuve restent à établir. |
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
| V35B-053 | §53 — Briseur de volontés — récompenses individuelles | **Ouvert** — Anomalie de récompenses signalée par la recette; pas de trace par objectif/fixture Vision–Crossbones dans les changements actuels. Non corrigée/non vérifiée. |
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
| V35B-092 | §92 — Authentification et accès privé | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-093 | §93 — Périmètres indépendants | **Ouvert** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-094 | §94 — Branches et PR | **Contrôle/registre** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-095 | §95 — Budget | **Contrôle/registre** — Architecture, sécurité, versionning et périmètre à préserver; aucune nouvelle version BIS déployée. |
| V35B-096 | §96 — Tests unitaires spécifiques | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-097 | §97 — Tests différentiels | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-098 | §98 — Tests des données réelles | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-099 | §99 — Qualification visuelle | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-100 | §100 — Tests automatisés généraux | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-101 | §101 — Qualification indépendante de chaque correction | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-102 | §102 — Contrôle avant déploiement | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-103 | §103 — Déploiement privé | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-104 | §104 — Recette physique du propriétaire | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-105 | §105 — Coordination avec le moteur de calcul | **Hors périmètre partiel** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-106 | §106 — Documentation persistante et point de reprise | **Contrôle/registre** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-107 | §107 — Rapport final obligatoire | **Contrôle/registre** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |
| V35B-108 | §108 — Critères de réussite | **Ouvert** — Pas de test BIS, preuve visuelle, déploiement ou clôture par correction dans cette passe; à compléter après correctifs et CI. |

## Dernier point de reprise

À l’ouverture de cette passe, le commit V3.5 déployé reste `e953edb858cd4bd3c11ff654c0001512a9fd1e7b` (Worker V415). La tête PR #327 était uniquement documentaire, `8232084df5b3763845886c00ffdc231553ae4752`. Le code V3.5 existant n’a pas été modifié. Les tests de la PR ne valident pas les anomalies physiques rapportées. Les actions restantes prioritaires sont : corriger l’alignement et le recadrage des variantes de carte; ajouter la couverture Vision/Crossbones avec rewards propres; auditer le pipeline objectif–récompense; qualifier les 12 ISO réels et les modes (Incursion/Groël/Salle des dangers); corriger compteurs/projections; exécuter CI sur les nouveaux commits; produire preuves navigateur; puis seulement décider si un déploiement privé contrôlé est suffisamment qualifié. Aucun déploiement ou changement de sécurité n’a eu lieu pendant la création du registre.
