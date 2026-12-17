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
