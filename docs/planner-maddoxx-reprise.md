# Reprise du planificateur Maddoxx

## Mission

Finaliser la planification globale et l’interface mobile du propriétaire. La PR MSF #739 reste en brouillon. Aucun changement OAuth, collecte R2 ou accès public.

## État initial vérifié le 17 décembre 2026

- Worker : main `c7da875317a991211e74417dcc3e5aee54f62126`, fusion #260 après #259 (`8d55888834de45f9eb6fa006fc5ded5fa2fbeb7b`).
- MSF : main `32a8c49562d6e803b04273950f50e89c7cf5e813`; #739 ouverte en brouillon, tête `105d355a2518200aa3e27caf3333e9f666a15f7c`.
- Les espaces antérieurs restent accessibles et intacts, avec deux stashes et un worktree détaché. Sur les 21 fichiers modifiés ou nouveaux du premier espace, 18 des 20 fichiers comparés précédemment étaient identiques au main examiné. Les différences restantes concernaient le journal et les tests navigateur. Les deux ensembles de modifications locales ont été conservés dans des worktrees séparés, branches locales `backup/maddoxx-interruption-20261217` (`b8752585acb26fd1782b3b573cd04cd937b850de`) et `backup/maddoxx-parity-20261217` (`5e65e4ddfdcc56fa300a842174eea70d14291731`). Les fichiers d’origine n’ont pas été écrasés. Aucune sauvegarde distante de ces deux instantanés anciens n’est confirmée.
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
- Les tests ciblés du Worker et des adaptateurs passent localement. La qualification Chromium sur les styles LoSP vérifie quatre dimensions mobiles, les actions prioritaires, les sections repliées et le partage des coûts.
- À 390 × 844, sur données synthétiques, Décret de Fatalis passe de 4 494 à 962 px et Briseur de volontés de 2 442 à 759 px. La hauteur utile après navigation est de 790 px. Sur 320 × 700, 360 × 800, 390 × 844 et 430 × 932, les vues mesurées tiennent dans deux hauteurs utiles au maximum, sans débordement horizontal. Ces mesures concernent les scénarios représentatifs et la vue par défaut.
- Au SHA `40b2dfd733527b5ff6665f2d107fe9218bef8c77`, les tests du planificateur GitHub réussissent. WebKit réussit sur le runner. Chromium échoue à 320 px sur les styles hébergés, avec 1 208 px pour 1 194 px disponibles. La disposition des petits écrans a été ajustée et doit être requalifiée. Les 19 échecs du workflow général se reproduisent sur main, dans les collecteurs et l’administration R2. Aucun de ces fichiers n’a été modifié.
- Les lignes partageant un même palier de récompense restent conditionnelles tant que le seuil commun ne peut pas être établi. Elles ne reçoivent pas chacune la totalité des points de phase.
- Suite immédiate : vérifier les workflows du dernier SHA publié, puis contrôler la configuration et la procédure de déploiement avant toute publication autorisée. Aucune validation sur iPhone physique n’a encore été réalisée pour cette version.

## Publication contrôlée du 17 décembre 2026

- Code qualifié et publié : `55e98a1057aa9ae602859e7adf4d0b8e2ea5824c`, branche `work/maddoxx-finalisation-ergonomie`, PR #261 ouverte en brouillon. La PR MSF #739 reste ouverte en brouillon et non fusionnée. Aucun changement OAuth, collecte R2 ou accès propriétaire.
- Les 292 tests ciblés locaux réussissent. [Tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50109585955) et [Chromium/WebKit mobiles](https://github.com/Keryas777/losp-roster-service/actions/runs/50109585843) réussissent sur ce SHA. Le workflow général conserve les 19 échecs déjà présents sur main. La qualification de ces échecs repose sur les mêmes noms de tests en exécution locale sur main.
- À 390 × 844, sur les styles hébergés dans les runners, Décret de Fatalis mesure 999 px dans Chromium et 984 px dans WebKit. Briseur de volontés mesure 759 et 753 px. Les hauteurs utiles sont respectivement 784 et 785 px. Les quatre dimensions testées respectent deux hauteurs utiles au maximum sur les scénarios synthétiques, sans débordement horizontal. Les mesures et captures sont dans les artefacts des deux jobs navigateur.
- [Publication contrôlée #38](https://github.com/Keryas777/losp-roster-service/actions/runs/50110013997) réussie. Le journal Wrangler confirme le SHA ci-dessus et la version `d33c8bdc-600c-45a1-a7a9-2314f858feb9`. Cloudflare confirme le déploiement `7684de78-2d16-4afe-a2ab-0393aa6df12f`, version 319 à 100 %. Version précédente de restauration `6cb16cfa-ac76-4160-99a6-8cd0aad80a20` sous réserve des contraintes Cloudflare liées aux migrations.
- Le contrôle de configuration du workflow et les tests d’accès préservent la restriction au propriétaire. Les scores et récompenses dépendent des données effectivement retournées par Scopely. Les seuils ambigus, stocks absents et coûts incomplets restent à vérifier.
- Prochaine action : une campagne unique sur Safari iPhone physique avec Décret de Fatalis, Briseur de volontés et le plan global. Vérifier les projections, les prérequis, les coûts partagés et la navigation. Aucun test physique de cette version n’est confirmé à ce jour.

## Reprise après validation iPhone du 18 décembre

- Refus de la validation ergonomique physique pris en compte. La consultation, les objectifs, le plan individuel, le plan global et l’inventaire disposent de vues distinctes. Le plan global reste indépendant de la fiche.
- Point de départ vérifié de la PR #261 en brouillon `11100a481486c3afd4fbe3f3550c70eca3dd7954`, fusion locale et distante du main `532b74dd765c5bd5b2e8699e93a24e5284b7ede8` dans `4bd8165c280aeeb94da65e0a710f4637bd88da8d`. La PR #739 de msf reste ouverte en brouillon et non fusionnée. Les anciens travaux locaux non présents dans cet environnement ne peuvent pas être attestés.
- Le déploiement Cloudflare observé au début de la reprise est `41ff379f-0a22-4c92-8cbc-f920354236e9`, version `6a3b052b-3c6e-4118-99d9-504a3dda791d` à 100 %.
- La présélection intercale proximité de la cible, coût et stocks connus, et partage entre événements. Les coûts inconnus ne reçoivent aucun prix fictif. La recherche est bornée et peut être élargie volontairement. Les scénarios conditionnels restent séparés des plans confirmés.
- Le classement propose progression, nombre d’actions, consommation et nombre d’améliorations. Les égalités comparent les ressources indépendamment, puis la part des stocks connus et un ordre stable. Aucune conversion monétaire. Cibles, exclusions, limites et classement sont conservés par espace de session.
- Les objectifs terminés sont reconnus par leurs compteurs même si leur condition est inconnue. Les noms de traits officiels et les identifiants de personnages sont utilisés pour les sujets multiples. Les références d’objets sont lues dans les archives vérifiées, sans appel Scopely supplémentaire. Une absence de référence reste signalée.
- Les fenêtres de connexion sans horaire officiel sont des estimations prudentes, limitées par la durée restante. Les récompenses de phase des compteurs inconnus apparaissent seulement dans des scénarios conditionnels.
- Fichiers principaux : `public/event-planner/app.js`, `index.html`, `styles.css`, `lib/candidate-selection.js`, `lib/event-analysis.js`, `lib/subjects.js`, `lib/strategy-model.js`, `lib/strategy-optimizer.js`, et adaptateurs `src/event-planner-*.js`.
- Qualification locale en cours. Les tests ciblés passent, et Chromium mobile passe sur 320, 360, 390 et 430 px avec les styles LoSP. WebKit local nécessite encore une bibliothèque système. Qualification WebKit sur le workflow GitHub prévue. Les captures sont produites par le workflow navigateur.
- Prochaine action : vérifier les workflows du SHA publié, examiner les captures et mesures WebKit, corriger tout échec, puis vérifier les conditions de publication contrôlée et la version réellement active. Aucun changement OAuth ou collecte R2 historique.

## Première publication et ajustement de qualification

- SHA `ee3a6f95aca0800b940983a4386a0a4ff9a8f02d`, arbre distant identique à l’arbre testé. [Tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50408004168) et [Chromium/WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/50408003902) réussis. Les 11 échecs du workflow général sont les mêmes que sur main `532b74d` en comparaison locale.
- [Publication contrôlée #46](https://github.com/Keryas777/losp-roster-service/actions/runs/50408410964) réussie. Wrangler et Cloudflare confirment la version 334 `a29883d4-a6f6-49ff-8b2a-fba1da1ec8d3`, déploiement `5bc12953-bf34-47bf-bbf3-e0ababb8f61b` à 100 %.
- Sur 390 × 844, consultation synthétique de Décret de Fatalis 626 px Chromium et 623 px WebKit, plan solo 727 et 721 px, poste de commandement 479 et 476 px. Hauteurs utiles respectives 782 et 783 px. Les mesures comparent des vues séparées, sur données synthétiques.
- Une vérification supplémentaire a isolé les projections de phase réellement dépendantes d’un compteur inconnu. La présélection compare désormais aussi les quantités connues et la part des stocks. La mention redondante d’un écart nul est supprimée. Qualification du correctif en cours.
- Prochaine action : vérifier les deux navigateurs et les tests du nouveau SHA, publier ce SHA par le workflow contrôlé, vérifier sa version active et compléter ce journal.

## Qualification finale après les essais iPhone du 18 décembre

- Code qualifié `694d1fc0b61227fccdfbbbd30d650331ef04d4c6`, branche `work/maddoxx-finalisation-ergonomie`, PR #261 en brouillon. La PR #739 de msf reste ouverte en brouillon et non fusionnée. Aucun changement dans msf, OAuth ou les collectes R2.
- Les cinq vues séparent événements, objectifs, plan solo, plan global et inventaire. La fiche privilégie la synthèse, le plan solo présente les actions et les coûts repliés. Le plan global conserve les cibles, budgets, exclusions et quatre critères. Les saisies manuelles sont regroupées dans l’inventaire.
- La sélection de coûts est bornée et diversifiée selon les écarts aux cibles, les coûts connus, les stocks et les possibilités de partage. Les ressources sont comparées séparément. Les critères départagent les compromis sans conversion monétaire. Une recherche partielle ne garantit pas l’optimum global.
- Les dépenses avec stock inconnu peuvent apparaître dans un scénario conditionnel, avec respect des budgets. Les prérequis sont inclus dans les coûts lorsque leurs données sont disponibles. Les points des combats restent associés aux combats. Les noms français proviennent des catalogues ou des archives vérifiées. En leur absence, l’interface indique une ressource à identifier.
- Les compteurs terminés sont reconnus indépendamment de la lecture des conditions. Les traits et les noms multiples utilisent les références disponibles. Les points de phase sont séparés des points personnels. Une progression inconnue ne donne lieu qu’à une projection conditionnelle. Les fenêtres sans horaire officiel restent estimées.
- Limites : l’association exacte du trait « Acolyte de Fatalis » et les noms français de certains composants ne sont pas confirmés par les références disponibles. Aucun horaire universel de réinitialisation n’est supposé. Les projections dépendent des compteurs, règles, stocks et seuils réellement fournis.
- [Tests planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50410538759) réussis, 183 tests ciblés locaux. [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/50410538784) réussis. Le workflow général conserve 11 échecs R2/administration reproduits sur main `532b74d` lors de la comparaison locale. Résultat local complet 1 102 réussites sur 1 113.
- Sur les fixtures visuelles, à 390 × 844, la fiche Décret passe de 962 à 626 px en Chromium, puis le plan solo mesure 554 px. Briseur de volontés passe de 759 à 479 px. WebKit mesure respectivement 623, 549 et 476 px. La hauteur utile est de 782 px en Chromium et 783 px en WebKit. Les quatre tailles 320 × 700, 360 × 800, 390 × 844 et 430 × 932 tiennent dans deux hauteurs utiles pour les vues mesurées, sans débordement horizontal. Les détails ouverts sont exclus de cette mesure.
- Les captures et mesures sont disponibles dans les artefacts du workflow navigateur. Elles utilisent des données synthétiques. Les valeurs 882 500, 896 000, 900 000 et 137/140 sont couvertes séparément par les tests du moteur. WebKit automatisé ne remplace pas Safari sur iPhone physique.
- [Publication contrôlée #49](https://github.com/Keryas777/losp-roster-service/actions/runs/50410743743) réussie. Wrangler confirme le SHA qualifié et Cloudflare confirme la version 337 `c51eefba-cb98-4402-8af9-cf2ac3ad2fd0`, déploiement `c25064ad-9ce6-4029-8451-108226bb4438` à 100 %.
- Prochaine action : campagne Safari iPhone ciblée sur Décret de Fatalis, Briseur de volontés et le plan global. Vérifier les projections, les stocks inconnus et la navigation. Consigner les écarts de données réelles avant toute nouvelle modification.

## Reprise après validation physique du 19 décembre

- Validation V337 refusée. La branche de publication V337 et main ont divergé. Le main examiné au démarrage contient encore l’ancienne présentation du planificateur. Une publication ultérieure de main peut donc réintroduire cette présentation. La branche de travail a été synchronisée avec main V345 (`78383cd`) sans fusionner les PR brouillon #261 et #739.
- Le regroupement pouvait afficher le compteur d’une ligne terminée avec l’état d’une autre ligne inconnue. L’analyse vérifiait aussi le sujet avant certains compteurs saturés. La nouvelle règle clôt chaque compteur plafonné fiable avant toute vérification de sujet, de roster ou de coût. Les groupes choisissent désormais une ligne représentative de leur état actif.
- Les objectifs terminés sont retirés des actions et projections futures. Les données de statistiques absentes restent inconnues. Les traits non résolus disposent d’un état distinct.
- La fiche utilise une synthèse unique, un accès immédiat au plan, des sections repliées et des listes compactes. Les détails sont construits à l’ouverture. La présélection répartit les candidats par type et mesure l’écart après les actions gratuites.
- Tests ciblés locaux à cette étape, 191 tests réussis. Les huit compteurs observés sont reproduits dans `tests/event-planner/completion-v337.test.js`. Les sources officielles archivées consultées ne donnent pas de correspondance confirmée pour le trait Acolyte de Fatalis.
- Qualification navigateur représentative, comparaison des tests généraux et publication contrôlée restent à effectuer. Le déploiement actif vérifié au démarrage est V345. Prochaine action, mesurer les pages complètes avec les nouveaux scénarios puis publier le correctif qualifié.

## Qualification structurelle intermédiaire

- Correctif de départ publié sur la branche de travail `0fa5cb2af02f716c3ca7388199a443a7a182d4f8`, arbre vérifié `de51c1eca8118bd33dfdbe753227ec93f93c27cc`.
- Les scénarios navigateur utilisent 394 personnages, 75 paliers, huit compteurs terminés, sept sources, trois séries du poste et des stocks de qualification. Les données de compte et les coûts de qualification sont simulés.
- Chromium et WebKit passent à 320, 360, 390 et 430 px. La mesure inclut navigation et pied de page. Les captures comparent le main antérieur avec la nouvelle fiche. Sur Chromium 390 × 844, page Décret 6 258 → 945 px, Briseur 4 068 → 844 px minimum de viewport. Les sections volontairement ouvertes sont exclues.
- La recherche inclut les coûts ISO partiels dans un scénario conditionnel séparé, avec avertissement sur les cristaux, la matrice et les prérequis. Les seuils de niveau cumulés ne sont comptés qu’une fois.
- Tests ciblés 195 réussis. Comparaison générale avec main initial `78383cd`, 1 137/1 142 contre 1 115/1 120. Les cinq échecs de collecte différentielle sont identiques. La nouvelle tête main `6946697` contient la fusion #274 du calendrier, à intégrer avant publication.
- Prochaine action, intégrer le main courant, relancer les qualifications, publier le SHA exact par le workflow contrôlé et vérifier Cloudflare.

## Correction structurelle après validation physique V337

- La tête de main `6946697db221ee80f2952df329b051ae76493ff8` contient le calendrier unifié de la PR #274. Ses contrôles d’éligibilité sont conservés dans la branche. Les PR #261 et #739 restent en brouillon. Aucun changement OAuth, collecte historique R2 ou accès public.
- Le comportement récurrent venait de deux chemins distincts. L’identification du sujet pouvait arrêter l’analyse avant la clôture du compteur. Un groupe pouvait aussi associer le compteur d’une ligne terminée à l’état d’une autre ligne inconnue. Le moteur clôt maintenant chaque compteur plafonné fiable avant les vérifications de sujet et choisit une ligne active comme représentante du groupe.
- Les objectifs terminés ne contribuent plus aux actions, aux améliorations ou aux gains futurs. Les objectifs sans plafond et les compteurs absents restent distincts. Les prérequis, stocks inconnus et points conditionnels sont conservés séparément. La recherche combine plusieurs types d’améliorations et compte les prérequis cumulés une seule fois.
- La fiche, les objectifs, le plan solo, le plan global et l’inventaire sont séparés. Les sections et coûts détaillés restent repliés. Le plan global conserve quatre critères, les exclusions, les budgets et les ressources partagées. Les saisies manuelles sont centralisées.
- Tests représentatifs avec 394 personnages, 75 paliers et trois séries. Les observations de Décret et Briseur sont reproduites sans données personnelles. Le scénario de déficit de 87 000 points teste les combinaisons et les limites de coût. Les coûts simulés ne prouvent pas la faisabilité sur un compte réel.
- Chromium à 390 × 844, page Décret 6 258 → 945 px, Briseur 4 068 → 844 px minimum de viewport. Plan solo 1 164 px et global 1 078 px. Les mesures incluent navigation et pied de page, avec 782 px utiles après navigation. Les quatre tailles 320, 360, 390 et 430 px restent sous deux hauteurs utiles pour les vues repliées et sans débordement horizontal. Les contrôles mesurés font au moins 44 px.
- Tests généraux locaux 1 147/1 152. Les cinq échecs de synchronisation différentielle sont identiques sur main `6946697` (1 123/1 128). Les tests ciblés incluent la saturation, les objectifs non plafonnés, les coûts conditionnels, les traits et le partage.
- Limites persistantes, l’association officielle du trait Acolyte de Fatalis et certains noms de composants ne sont pas confirmés. Les coûts ISO incomplets et les heures de réinitialisation sans source restent conditionnels ou estimés. Les mesures automatisées ne remplacent pas Safari iPhone physique.
- Prochaine action, terminer la qualification WebKit et les workflows distants, intégrer la correction via une PR technique distincte, publier le SHA qualifié et vérifier la version active.

### Comparaison avec la version publiée V337

- La référence V337 exacte est `694d1fc0b61227fccdfbbbd30d650331ef04d4c6`. La comparaison 6 258 → 945 px ci-dessus porte sur l’ancien main divergent `78383cd`, et non sur V337. Elle ne représente donc pas une réduction de la vue V337 par défaut.
- Avec les mêmes données de qualification à 390 × 844, la vue V337 repliée de Décret occupe 844 px de page contre 945 px après correction. Le bouton de planification passe du bas de fiche au premier écran. Ouvrir les détails V337 de Décret produit une capture de 5 976 px. Les états ouverts et repliés ne sont pas directement comparables.
- La vue V337 repliée de Briseur occupe 844 px, tout comme la nouvelle vue. Les mesures portent sur les données simulées, sans reproduire exactement les 16 captures de la session physique.
- La qualification WebKit sur GitHub a détecté des requêtes interrompues lors des navigations du banc de test. Le banc attend désormais la fin des requêtes avant de changer de page. Requalification distante nécessaire.

## Publication contrôlée après correction V337

- La PR technique #275 a été fusionnée par squash au SHA `00b132e8ae61ce63eaa0a1462b45c3673a33cd1d`. Les PR #261 et #739 ont été vérifiées ouvertes, en brouillon et non fusionnées après cette opération. Le squash préserve leurs branches indépendantes.
- La tête qualifiée `b37a8b501bb817fcdc094ccebbde80e570d9a40f` a réussi les [tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50509870999) et les [deux navigateurs](https://github.com/Keryas777/losp-roster-service/actions/runs/50509871047). Les cinq échecs du workflow général [50509871060](https://github.com/Keryas777/losp-roster-service/actions/runs/50509871060) correspondent aux cinq échecs de synchronisation différentielle reproduits sur main. Le calendrier et l’éligibilité de #274 sont conservés.
- [Publication contrôlée #56](https://github.com/Keryas777/losp-roster-service/actions/runs/50510191583) réussie. Wrangler confirme le SHA fusionné et la version `05912a90-d9d7-4740-98ef-5b3f9180cf39` (350). Cloudflare indiquait ensuite la version 351 à 100 %. Son source map contenait 105/105 fichiers source du Worker identiques aux fichiers qualifiés. La version 350 produite par le workflow a été explicitement remise à 100 % pour fixer l’identité de l’artefact statique et du Worker publié.
- Déploiement actif vérifié `a770793f-82a7-4fba-98af-2747352a6c41`, version 350 `05912a90-d9d7-4740-98ef-5b3f9180cf39` à 100 %. Aucun changement OAuth, collecte historique R2 ou accès au planificateur.
- Les captures et mesures des deux navigateurs sont disponibles dans les artefacts du workflow mobile. À 390 × 844, Décret mesure 945 px, plan solo 1 164–1 168 px et plan global 1 078–1 082 px. Les vues repliées mesurées respectent deux hauteurs utiles sur les quatre dimensions testées. La comparaison V337 et les détails ouverts sont documentés plus haut.
- Prochaine action, une seule validation Safari iPhone physique ciblée sur la fiche Décret, son plan solo, le poste Briseur et le plan global. Vérifier les compteurs terminés, la projection conditionnelle et les coûts partagés. Les stocks, certains noms de ressources, les traits temporaires et les horaires sans source restent à confirmer sur les données du compte.

## Arbitrage stratégique et économique du 20 décembre 2026

La PR MSF #794 ajoute un index partagé des modes explicitement cités dans les capacités du Codex et son générateur. La fusion est `137c235e51a5d64b212380852a0fa6352efe3c34`. L’index provient des 399 fiches du Codex, dont 291 citent un mode. Les mentions ne prouvent pas à elles seules une spécialisation principale. Les équipes actives documentées dans les recommandations communes ont priorité. Les alternatives flexibles et les équipes historiques ne donnent aucun bonus de spécialisation.

La date de référence est le dernier rework documenté, puis la sortie. Une date connue au mois reste au mois. Les observations de changements de kit dont la date de mise en ligne reste incertaine sont signalées comme telles dans les données du moteur. Une date ou une spécialisation absente reste inconnue. Une substitution ne retire que le mode et l’équipe explicitement identifiés par une source officielle. La PR MSF #795 ajoute une référence commune pour la rotation officielle de Trepidation. Scopely retire les nœuds Insidious Six des difficultés élevées, tandis que certaines difficultés inférieures les conservent. Le moteur accepte une portée explicite et ne supprime le bonus que dans ce contexte. Le planificateur ne connaît pas la difficulté de raid du joueur et conserve donc le bonus général lorsque cette portée reste inconnue.

La politique JSON contient les coefficients et la durée de douze mois, ainsi que le coefficient économique de cinq. À résultat événementiel comparable, le moteur compare le score stratégique moyen des personnages distincts améliorés et le bonus logarithmique économique. Un personnage compte une seule fois. Une information stratégique inconnue ne donne aucun bonus confirmé. Le coût de référence commun est la pression maximale parmi les plans comparables conservés. Le classement interne utilise une référence fixe de 1, ce qui conserve exactement les différences de scores.

La pression est la plus grande fraction d’un stock disponible consommée par le plan. Les ressources gardent leurs unités. Les réserves et budgets réduisent les stocks utilisables. Les coûts ou stocks inconnus restent conditionnels. Les plans gratuits sont prioritaires et évitent le logarithme de zéro. Les options inutiles à l’objectif sont écartées. La recherche reste bornée et ne garantit pas un optimum global.

Le troisième exemple fourni présente une divergence arithmétique. Avec le coefficient 5, l’Épreuve cosmique dépasse Battleworld d’environ 0,21 point. Les tests suivent la formule validée. Les deux premiers exemples donnent respectivement Raid et Guerre.

La PR LoSP #286 a été fusionnée au SHA `ee0944ebf02354776860b6d5e407216c8e504c07`. Les PR de convergence #261 et #739 restent en brouillon. Aucun changement OAuth, R2 ou accès propriétaire.

Les 151 tests ciblés réussissent. Les workflows [planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50634515840), [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/50634515780) et [collectes](https://github.com/Keryas777/losp-roster-service/actions/runs/50634515748) réussissent. La suite générale donne 1 182 réussites sur 1 187. Les cinq échecs sont reproduits sur le parent, dans les tests des rayons DD9 et des budgets différentiels.

La [publication contrôlée #66](https://github.com/Keryas777/losp-roster-service/actions/runs/50634781684) réussit. Wrangler a annoncé la version `54a7b39e-6f85-49ab-a81c-7f0625a9a1f5`. Cloudflare indique ensuite `749e96ef-9f24-4588-9f0a-d2ad6adda343` à 100 %, déploiement `e3c3d925-cbf0-4fe0-b185-2fff02858a48`. Le contenu JavaScript actif a été comparé au bundle produit à partir du même arbre Git par un essai Wrangler sans déploiement. SHA-256 commun `f093e83cbc5d5faa0a8061005fcec3743e93c1f92751a939e8da120fd6ee4937`. Les deux versions conservent 33 bindings et la même configuration d’exécution. Les requêtes anonymes vers la fiche et le module privé redirigent vers la connexion, tandis que le chemin public répond 404.

La vérification physique reste à effectuer sur les recommandations et les raisons affichées. Les stocks inconnus et la portée précise des rotations de raid restent conditionnels.

### Correctif final des dates observées

La PR #288, fusionnée au SHA `db957ec3d3ec9ec31f4b7822d4f2e954227494b3`, écarte les dates de rework issues d’observations automatiques non confirmées. Les 152 tests ciblés réussissent. Les [tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50635563870) et les [navigateurs mobiles](https://github.com/Keryas777/losp-roster-service/actions/runs/50635563866) réussissent. La suite générale donne 1 183 réussites sur 1 188, avec les cinq échecs historiques déjà reproduits sur le parent.

La [publication contrôlée #67](https://github.com/Keryas777/losp-roster-service/actions/runs/50636204560) réussit. Cloudflare confirme la version `b6e28dc0-1906-4ab7-8c16-0b958c14e9b8` à 100 %, déploiement `a7d8d048-76a5-4e6a-8500-256c30bf5ea1`. Le bundle actif correspond au SHA-256 indiqué ci-dessus. Wrangler confirme 154 fichiers d’assets examinés et aucun transfert supplémentaire nécessaire.

## Reprise après validation physique du 20 décembre

Décret de Fatalis atteint 1 077 500 points, avec 10 500 points de connexions estimées et un déficit de 12 000 pour le palier 62. Le code de la V350 figeait la sélection avant la réception des coûts et ne la recalculait pas après leur réception. La recherche bornée traitait les améliorations avant les dépenses et pouvait épuiser ses limites avant de les examiner. Les stocks inconnus restent distincts des stocks insuffisants.

La découverte demande les coûts disponibles de tous les leviers pertinents, par lots de dix avec trois requêtes simultanées au maximum. Les résultats actualisent automatiquement la sélection. Les combinaisons restent bornées et les actions indépendantes sont évaluées séparément. Les stocks inconnus sont réservés aux projections conditionnelles et ne produisent aucun bonus économique confirmé. Une actualisation explicite permet de réessayer les lectures en échec. Aucun accès OAuth ou R2 historique modifié.

Les tests couvrent 875 candidats, l’ordre inverse du roster, les 600 noyaux, les stocks inconnus, les budgets, les préférences et la mutualisation. Le scénario mobile anonymisé vérifie la projection conditionnelle affichée dans le plan solo et le plan global. Les données physiques du compte ne sont pas incluses dans les tests. La qualification navigateur et le déploiement restent à consigner après leur exécution.

### Qualification de la reprise conditionnelle

Les tests navigateur Chromium et WebKit ont réussi sur les scénarios représentatifs. Les captures complètes et du premier écran sont disponibles dans les artefacts du workflow mobile. La revue des captures a également révélé un ancien palier cible conservé dans la synthèse après changement de contexte. Une cible déjà dépassée est maintenant remplacée par le prochain palier avant affichage.

À 390 × 844, navigation et pied de page compris, la fiche Décret mesure 960–964 px, le plan solo 1 134–1 140 px, Briseur 844 px et le plan global 1 176–1 183 px. La navigation occupe 61–62 px. Les quatre dimensions testées ne présentent aucun débordement horizontal et les contrôles mesurés atteignent au moins 44 px.

Le scénario de 12 000 points affiche une projection conditionnelle de 600 noyaux lorsque le stock est inconnu. Un scénario distinct affiche Bastion et la justification stratégique de raid. Les captures utilisent des données anonymisées et ne prouvent pas la disponibilité réelle des ressources du compte.

La saisie des limites de ressources conserve son brouillon pendant les mises à jour asynchrones. Les préférences précédentes restent disponibles. La suite générale donne 1 205 réussites sur 1 210, avec les cinq échecs historiques de collecte différentielle reproduits sur le parent. La publication contrôlée et la vérification du Worker restent à effectuer.


### Publication de la correction conditionnelle

La PR technique #296 a été fusionnée par squash au SHA `03527417c706c08cc58728b6531d8541859b62d5`. La tête qualifiée était `afefb898460886071585916aa57b8e33931a8ba7`. Les PR #261 et #739 ont été vérifiées ouvertes, en brouillon et non fusionnées avant publication.

Les [tests du planificateur](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723495) réussissent avec 416/416 tests. Les [navigateurs mobiles](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723543) réussissent sous Chromium et WebKit. Les [tests de collecte](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723583) réussissent. La [suite générale](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723566) conserve cinq échecs historiques de collecte différentielle sur 1 210 tests, reproduits sur le parent.

Les captures intégrales, premiers écrans et mesures sont disponibles dans les artefacts [Chromium](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723543/artifacts/17377275296) et [WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/50652723543/artifacts/17376647289). La revue visuelle a permis de corriger un ancien palier cible affiché après changement de contexte. Les mesures précédemment consignées portent sur les scénarios anonymisés, sans données personnelles de production.

La [publication contrôlée #70](https://github.com/Keryas777/losp-roster-service/actions/runs/50653074049) a réussi sur le SHA fusionné exact. Wrangler a lu 155 fichiers d’assets et annoncé `b83febc2-58c1-4ba7-b322-e4bc1392aaaa`. Cloudflare confirme cette version 386 à 100 %, déploiement `26e5eb08-6d00-49ee-988d-bd0951551654`, avec 33 bindings. Sans session, les chemins privés de la fiche et du script répondent 302, et le chemin public du script répond 404. Le contrôle propriétaire, OAuth et les collectes historiques sont inchangés.

Le scénario reproduit affiche 1 088 000 points après les connexions estimées et une projection conditionnelle de 1 100 000 après dépense de 600 noyaux à 20 points chacun. Le stock réel de noyaux doit être vérifié. Un scénario distinct qualifie une amélioration de Bastion avec justification stratégique et stock à vérifier. La recherche de combinaisons reste bornée et ne garantit pas un optimum global.

Prochaine action, une validation Safari iPhone ciblée sur la cible 62, la projection conditionnelle et la justification d’une amélioration. Les données réelles et les stocks du compte restent à confirmer par cette validation.

## Phase 3 — convergence et planification personnelle

La continuité de la phase 3, les règles de persistance, les limites et la qualification sont décrites dans [Maddoxx phase 3](maddoxx-phase3-20261222.md). Les vues Plan solo et Plan global sont remplacées par le menu Planification de chaque fiche et le pense-bête À faire. Les choix coûteux restent explicites et isolés par compte OAuth.

## Candidat V3.2

Voir le [dossier V3.2](maddoxx-v32-20261223.md) pour la couverture, les limites et la reprise avant publication.
