# Reprise du planificateur Maddoxx

## Mission

Finaliser la planification globale et l’interface mobile du propriétaire. La PR MSF #739 reste en brouillon. Aucun changement OAuth, collecte R2 ou accès public.

## État initial vérifié le 17 décembre 2026

- Worker : main `c7da875317a991211e74417dcc3e5aee54f62126`, fusion #260 après #259 (`8d55888834de45f9eb6fa006fc5ded5fa2fbeb7b`).
- MSF : main `32a8c49562d6e803b04273950f50e89c7cf5e813`; #739 ouverte en brouillon, tête `105d355a2518200aa3e27caf3333e9f666a15f7c`.
- Des espaces antérieurs restent accessibles. Le travail local du répertoire ab6323c367b3 est intact, avec deux stashes, un worktree détaché et des modifications non commitées. Sur ses 20 fichiers modifiés ou nouveaux, 18 sont identiques au main actuel. Les différences restantes concernent le journal et les tests navigateur, dont main contient des ajouts ultérieurs. Aucun fichier ancien n’a été écrasé. Les modifications de l’autre worktree maddoxx-work restent également intactes. Aucune sauvegarde distante spécifique de ces modifications non commitées n’est confirmée.
- Les archives originales du 25 et du 21 novembre sont présentes dans les anciens espaces. Le journal d’intégration décrit leur comparaison antérieure.

## Décisions

Une seule planification visible. Les événements gardent leurs points propres. Le classement privilégie les paliers atteints et la couverture des événements, puis les actions sans amélioration et les dépenses évitables. La recherche bornée ne garantit pas l’optimum global. Une action partagée exige une compatibilité établie. Les données inconnues restent inconnues.

## Suite

Auditer la mutualisation et les affichages actuels, puis corriger le moteur et la vue synthétique. Qualifier avec des fixtures synthétiques sur mobile et publier seulement après contrôle des accès et de la procédure de déploiement. Actualiser ce journal après chaque étape.

## Mutualisation et postes de commandement

Le modèle regroupe les combats dont les modes ont une intersection et dont les personnages peuvent partager une équipe de cinq. Les lignes de trait restent séparées des équipes nommées sans preuve de composition. Les prérequis bloqués restent liés aux améliorations nécessaires. Une ligne ne participe qu’à un groupe.

Les récompenses de phase des séries sont projetées uniquement après achèvement de leur ligne, à partir de la récompense du poste parent. Les points personnels des séries ne sont jamais ajoutés au score de phase. Les séries sans récompense de phase identifiable restent hors projection.

Tests ciblés du modèle, de l’optimiseur et des postes réussis. Suite immédiate : refonte de la vue synthétique et qualification mobile.

## Vue synthétique et plan unique

La fiche sert de plan individuel. Elle présente le score, la projection conditionnelle, le prochain palier, les actions prioritaires et les améliorations. Les détails, récompenses et objectifs terminés sont repliés. Le plan global sélectionne par défaut les paliers disponibles, conserve les exclusions et affiche une seule feuille de route. Les variantes internes de coûts restent disponibles au moteur.

Le classement privilégie le nombre d’événements atteignant un nouveau palier, puis le nombre de paliers et de cibles atteints. Les égalités sont départagées par les progrès propres à chaque événement dans l’ordre des échéances, puis les dépenses par identifiant de ressource et le nombre d’actions. Aucun total de points inter-événements ni conversion des ressources n’est utilisé. La recherche bornée reste conditionnelle.

Qualification locale des moteurs et adaptateurs : 174 tests réussis. Qualification navigateur et mesures de hauteur à poursuivre. La production Cloudflare observée est la version 318, déploiement `86ba3e05-20f3-4892-aff6-c2b73b051f11`, version `6cb16cfa-ac76-4160-99a6-8cd0aad80a20` à 100 %.

## Qualification mobile et consolidation

- L’archive du 25 novembre (SHA-256 `39664f61c9cb22fe19786da96287c1e530267eb25229c24a94c78f7f8f423e84`) contient les services de combat et de postes, le moteur de planification et les composants de présentation. Le modèle intégré conserve leurs fonctions utiles dans les modules vanilla existants. L’archive originale et les données personnelles ne sont pas publiées.
- Le plan individuel est accessible directement depuis la fiche. Les objectifs terminés, les récompenses et les coûts détaillés restent repliés. Le plan global conserve les exclusions et les cibles, sans sélecteur de préservation.
- Les prérequis de niveau sont inclus dans la recherche des coûts. Une amélioration commune apparaît une fois et indique les événements concernés. Les inconnues restent distinctes des stocks nuls.
- Les 291 tests ciblés du Worker et des adaptateurs passent localement. La qualification Chromium sur les styles LoSP vérifie quatre dimensions mobiles, les actions prioritaires, les sections repliées et le partage des coûts.
- À 390 × 844, sur données synthétiques, Décret de Fatalis passe de 4 494 à 943 px et Briseur de volontés de 2 442 à 740 px. La hauteur utile après navigation est de 790 px. Sur 320 × 700, 360 × 800, 390 × 844 et 430 × 932, les vues mesurées tiennent dans deux hauteurs utiles au maximum, sans débordement horizontal. Ces mesures concernent les scénarios représentatifs et la vue par défaut.
- Le workflow navigateur produit les captures et mesures pour Chromium et WebKit. WebKit local ne démarre pas faute de bibliothèques système, sa qualification reste à vérifier sur le runner GitHub.
- Suite immédiate : vérifier les workflows du dernier SHA publié, puis contrôler la configuration et la procédure de déploiement avant toute publication autorisée. Aucune validation sur iPhone physique n’a encore été réalisée pour cette version.
