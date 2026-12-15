# Intégration du planificateur Maddoxx — branche de travail

Cette note décrit l’intégration Maddoxx portée par la branche `work/maddoxx-convergence-ui` de la PR #218. Le service, son moteur et les données personnelles restent hébergés par le Worker existant de `losp-roster-service`.

## Architecture définitive

- Le planificateur Maddoxx, son moteur, ses objectifs et ses lectures personnelles restent sur le Worker Cloudflare existant de `losp-roster-service`, derrière Cloudflare Access et les contrôles propriétaire/session/scope déjà en place.
- `Keryas777/msf` conserve les fonctionnalités communautaires et un lien de navigation propriétaire vers le planificateur. La page Événements publique demeure inchangée pendant cette phase.
- Les deux infrastructures restent indépendantes. Aucune session inter-domaines, aucun ticket temporaire, aucune origine commune, aucun domaine et aucune passerelle Scopely supplémentaire ne sont nécessaires pour cette architecture.
- L’ancienne expérimentation inter-domaines est abandonnée. Son code de test et ses scénarios ne servent pas à l’architecture retenue; aucun mécanisme de sécurité existant n’est retiré.
- Les protections actuelles restent la source d’autorité : Cloudflare Access, identité propriétaire exacte, cookie de session, consentement/grant et scopes. Aucun jeton OAuth Scopely ne sort du Worker.
- Les caches personnels existants gardent leur durée courte et leur portée actuelle. Le planificateur ne crée pas d’historique supplémentaire des données Scopely; les préférences locales existantes ne sont pas transformées en stockage serveur.

## Portage Maddoxx

La logique pure originale est portée dans `public/event-planner/lib/` : classification des lignes, résolution personnages/traits, calcul des actions faisables, leviers du roster, paliers, besoins par ressource, alternatives et registre des stocks/récompenses. Les 29 tests originaux du moteur accompagnent le port. Le catalogue issu du JSON Maddoxx est embarqué dans un module JavaScript statique afin de garder le même moteur utilisable dans le navigateur et le Worker; l’interface a été adaptée en JavaScript natif pour rester compatible avec GitHub Pages et Safari iOS.

Le moteur conserve séparément les données personnelles Scopely et ses projections. Un `soFar`, un score global, un palier réclamé ou une ressource absente ne sont jamais convertis en zéro. Lorsque le score agrégé manque, Maddoxx permet d’afficher la somme des compteurs plafonnés; elle est utilisée comme score de départ uniquement si tous les compteurs distincts sont numériques et elle est étiquetée comme estimation. Une somme partielle reste visible comme telle, sans calcul de palier. Une équipe indisponible laisse les conditions liées aux personnages inconnues plutôt que bloquées.

Les relevés personnels de stock ne sont pas archivés par le Worker. Une quantité d’inventaire explicite de `0` est utilisée; une ressource absente de la réponse reste inconnue. Quand les compteurs Scopely nécessaires au registre sont incomplets, seule la dernière déclaration locale est utilisée et l’interface indique que l’estimation des dépenses est indisponible.

## Données lues

| Lecture | Usage |
|---|---|
| `/player/v1/events?lang=fr` | événements actifs en français; 8 pages maximum, arrêt dès la dernière page |
| `/player/v1/events/{eventId}?lang=fr&objRewards=full` | une seule série du poste de commandement sélectionnée; aucune autre fiche détaillée |
| `/player/v1/roster?statsFormat=csv&lang=fr&charInfo=full` | roster du compte OAuth courant via `m3p.f.pr.ros`; tentative non paginée puis pagination bornée si Scopely renvoie une réponse incomplète ou trop volumineuse |
| `/player/v1/inventory` pour `CONSUMABLE` et `ISOITEM` | stock connu lorsque Scopely renvoie une quantité explicite; seules ces deux catégories restent dans le cache privé de cinq minutes |
| `/player/v1/inventory?itemType=SHARD` | fragments jaunes lus à la demande et gardés en mémoire navigateur pour la session courante; aucune lecture/écriture Durable Object ni persistance R2/localStorage |

La liste conserve la classification de tous les événements actifs. Les calculs Maddoxx sont appliqués aux événements à jalons avec scoring; la page publique LoSP conserve ses fiches et regroupements existants pour les autres types.

Le planificateur réutilise d’abord une session capitaine durable qui possède les scopes personnels nécessaires. Sinon, son parcours OAuth dédié demande `openid offline m3p.f.pr.act m3p.f.pr.ros m3p.f.pr.inv`, sans scope d’alliance. `m3p.f.pr.act` et `m3p.f.pr.ros` sont requis; `m3p.f.pr.inv` est facultatif et le stock manuel reste disponible. Aucun chemin de retour fourni librement par le navigateur n’est accepté.

La lecture du roster ne dépend ni du collecteur ni d’une donnée R2. La réponse normalisée reste dans la mémoire du Durable Object déjà lié à la session pendant cinq minutes, est mutualisée lors d’accès simultanés et peut être renouvelée depuis le bouton « Actualiser ». Aucun roster personnel n’est écrit dans R2 ou dans le stockage durable du Durable Object. Les collecteurs, preuves de provenance, manifestes R2 et sessions capitaines restent inchangés.

## Validation effectuée

Les fixtures de test sont synthétiques. Les tests vérifient le moteur original, les valeurs manquantes/partielles, les paliers, le roster indisponible, la pagination, l’inventaire incrémental et la réponse `344`, l’isolation par session, l’accès anonyme et inter-origine, le service de la page privée, le retour OAuth et le parcours mobile de l’interface.

Les workflows GitHub Actions valident les adaptations, les profils d’accès et les navigateurs Chromium/WebKit sur un viewport mobile. Sur `main` au SHA `5af430a10cd636badb0f18d9055e44693a96ef90`, la suite générale du Worker échoue déjà sur 15 tests sur 897 (collecteurs, budgets, fixtures temporelles R2 et accès de roster R2). Le même ensemble de 15 échecs apparaît sur la branche; les tests du planificateur passent séparément.

Les tests de cette architecture utilisent uniquement des réponses synthétiques; aucun compte réel n’est appelé pendant les tests. La récupération en production est autorisée au chargement du planificateur et utilise uniquement le jeton personnel de la session connectée.

## Exploitation et périmètre

La PR reste en brouillon et n’est ni fusionnée ni déployée. Après validation explicite, l’exploitation continue via le Worker et les workflows de publication contrôlés déjà existants. Aucun nouveau Worker, cron, endpoint de collecte ou déploiement n’est créé par la phase 1.

Dans `Keryas777/msf`, seul le lien de navigation propriétaire est conservé. La page Événements publique et son comportement pour les membres ne sont pas modifiés dans ce chantier.

## Restauration rapide

La migration de classe Durable Object est additive. Après son déploiement, Cloudflare n’autorise pas le retour à une version située avant cette migration. En cas de problème, déployer par le workflow contrôlé un commit fail-closed qui conserve le binding et la migration avec `EVENT_PLANNER_ENABLED` à `false`; les routes personnelles du planificateur et les alias progressions répondent alors `404`. Le contrôle du workflow accepte ces deux états du drapeau pour permettre cette restauration. Pour la page GitHub Pages, rétablir le commit précédant la PR #730 par un commit de revert et attendre la publication Pages.


## Lien propriétaire depuis MSF

Le dépôt `msf` fournit uniquement un lien propriétaire vers la page du planificateur hébergée sur le Worker existant. Le lien transmet l’identifiant stable de l’événement selon le parcours déjà contrôlé; il ne transporte aucun jeton ni donnée personnelle.

Cette navigation entre deux pages existantes est la décision définitive pour cette phase. La migration de la page Événements publique, son éventuelle convergence graphique et une page unique relèvent de phases ultérieures.

## Périmètre de cette passe et limites à traiter avant ouverture aux membres

- Le calcul Maddoxx et ses classifieurs ne sont pas modifiés. Les libellés français Scopely restent prioritaires; lorsque la traduction manque, les actions courantes (connexion, combats par mode, dépenses et prérequis du roster) ont une formulation française construite à partir des champs structurés. Les cas non reconnus restent signalés comme à vérifier sans exposer les codes internes.
- Les actions sont regroupées par personnage avec un portrait unique, progression en barre uniquement lorsque Scopely fournit un compteur exploitable, et sections repliables pour les actions terminées. Le score d’événement et les paliers continuent d’utiliser leurs champs Scopely séparés.
- L’inventaire est filtrable par famille et par texte, replié par famille sur les grands volumes; un identifiant technique n’est visible qu’à l’ouverture de son détail. Les quantités absentes restent « Quantité indisponible ». Les métadonnées réellement livrées par l’inventaire ne suffisent pas à reconstituer les catégories ISO-8 couleur/niveau/classe/statistique; la vue les regroupe donc seulement selon la famille retournée. Les noms français inconnus restent génériques plutôt que d’afficher un texte anglais ou un ID comme nom.
- Les correspondances XPLVL20/40/60 n’ont pas été retrouvées dans les référentiels versionnés examinés; elles ne sont pas ajoutées par déduction. Le catalogue central statique du dépôt `msf` est embarqué dans les assets allowlistés du Worker pour rester disponible sans publication simultanée de GitHub Pages. Les référentiels personnage/traits et le calendrier déjà publiés continuent d’être lus depuis MSF; aucune donnée personnelle n’y est déplacée.
- La persistance des ressources déclarées et des événements ignorés reste dans la clé locale existante du navigateur. Le planificateur étant encore propriétaire uniquement, cette passe ne migre pas les données vers un stockage par compte. Avant ouverture à plusieurs capitaines/joueurs, il faudra scoper ces préférences par identité de compte stable côté service; le statut actuel n’expose pas une telle identité et aucune requête Scopely supplémentaire n’est ajoutée ici.
- Les tests navigateur utilisent des réponses Scopely anonymisées/simulées. Ils vérifient le routage réel des imports de Worker déjà couvert par la PR #217, le deep-link filtré, l’interface, les valeurs nulles/absentes, les quatre onglets et les styles LoSP chargés depuis la page publique. Ils ne revalident pas les données personnelles réelles de l’administrateur.
## Reprise de finalisation (PR #218)

### Données de session dans le navigateur

GET /admin/api/event-planner?resource=status renvoie maintenant un identifiant local opaque calculé à partir du cookie capitaine aléatoire, sous forme SHA-256. Il ne contient ni le cookie, ni un identifiant joueur, ni un jeton OAuth. Le navigateur ne lit les réglages locaux qu’après validation d’une session connectée, et les stocke sous la forme losp-event-planner-v1:<namespace>. Les événements ignorés, stocks manuels et historiques ne sont donc plus partagés entre deux sessions capitaine sur le même navigateur. Une déconnexion vide immédiatement les données personnelles en mémoire et arrête les appels personnels. L’ancienne clé globale n’est ni lue ni migrée. Si le capitaine se réauthentifie et reçoit un nouveau cookie, ses déclarations antérieures restent dans l’ancienne partition et ne sont pas restaurées; l’API ne fournit pas d’identifiant de compte stable sans collecte personnelle additionnelle.

### Inventaire compact et langue

- La requête d’inventaire conserve ses deux familles CONSUMABLE / ISOITEM, mais passe lang=fr au lieu de lang=none, comme le permet le manuel LoSP du 5 novembre (pagination, since, lang).
- Le résumé met l’or, les noyaux, les modules d’entraînement et les ions connus avant le détail. Les quatre modules archivés L1–L4 sont traduits en N1–N4; leurs icônes officielles proviennent des définitions publiques. Les ions sont listés par identifiant exact et niveau observé, sans les additionner.
- Le détail des objets reste compact, repliable par famille et consultable par recherche française. L’identifiant brut reste dans un élément « Diagnostic » replié. Une quantité explicite 0 reste zéro; une quantité absente ou un objet non renvoyé reste « Non communiqué ».
- La matrice cristal ISO-8 est volontairement signalée indisponible. L’archive publique consultée a livré des définitions d’ions/monnaies ISO-8, fragments et énergies, mais aucune définition de cristal reliant un ID à la couleur, au niveau, à la classe et à la statistique. Ni les noms d’identifiants ni docs/data/iso-icons.json (icônes de classe) ne suffisent à établir ces propriétés. Aucun cristal n’est classé par supposition.
- Les libellés français viennent du catalogue statique embarqué lorsqu’ils sont disponibles; les noms anglais bruts d’objets inconnus ne sont pas montrés. Les identifiants et compteurs de reconnaissance restent dans les détails « Diagnostic administrateur », sur cette route protégée. Les valeurs de stock inconnues ne deviennent jamais zéro.

### Planification et fidélité au moteur

Le port conserve les modules et algorithmes Maddoxx. Dans event-analysis.js, un combat est déjà mutualisé au sein d’un événement entre lignes compatibles partageant personnage + mode, ou trait + mode; les points par combat sont cumulés et le nombre de combats est le maximum nécessaire parmi ces lignes. Le moteur réserve les ressources à partir du stock connu et produit les paliers avec actions/ressources manquantes. La présentation qualifie explicitement la projection de « conditionnelle » et sépare le score acquis des actions gratuites projetées.

La planification demeure sélectionnée événement par événement. Le moteur ne construit pas de calendrier global entre événements; les jours restants ne prouvent pas la disponibilité quotidienne d’un mode, d’une énergie ou d’un nombre de combats. Il ne compte donc pas de gains croisés entre événements, ne mutualise pas des ressources entre plusieurs planifications simultanées et ne présente pas comme garanti un combat dont le calendrier de disponibilité n’est pas donné par Scopely. L’amélioration du roster peut indiquer un levier de points, mais un coût manquant reste inconnu et n’est pas déclaré réalisable.

Le test synthétique Faim mutante reprend désormais les valeurs exactes communiquées : 65 300 acquis + 29 600 conditionnels = 94 900 projetés; le palier 18 à 95 000 reste à 100 points et 100 points demeurent non couverts. Aucun relevé personnel n’a été enregistré.

### Expérience inter-domaines historique — abandonnée

Une ancienne exécution de CI testait les cookies tiers et un ticket simulé entre GitHub Pages et le Worker. Elle a échoué partiellement sous WebKit et ne constituait pas une validation Safari iOS réelle. Cette expérience n’est plus nécessaire avec la décision architecturale actuelle. Aucun ticket applicatif n’est implémenté; ce test est retiré du workflow actif lors de l’actualisation de la PR. Les tests mobiles Chromium/WebKit continuent de couvrir l’interface, sans prétendre valider un appareil Safari réel.


## Phase 1 — actualisation Maddoxx (26 novembre 2026)

### Versions comparées

- planificateur-evenements-2026-11-21(3).zip — SHA-256 `233e9b67efcab7fab5ac2eb53d7c2c82256bb33acca3829655867bb7762d2716`; version qui correspond à l’intégration initiale du 23 novembre (commit `824229edc85a`).
- planificateur-evenements-2026-11-25.zip — SHA-256 `39664f61c9cb22fe19786da96287c1e530267eb25229c24a94c78f7f8f423e84`; 45 fichiers contre 37, dix ajouts et aucun retrait.
- Les modules purs Maddoxx partagés ne changent pas entre les archives. L’original du 25 novembre ajoute la reconnaissance des combats `Play Battles with …`, les cartes `lohub_wrapper`/`lohub_feeder` du poste de commandement, les marqueurs Premium, un plan de combats partagé, et des services/composants d’interface. Le port vanilla LoSP garde ses propres garde-fous contre les valeurs de progression manquantes.
- La logique originale PC identifie les récompenses de chaque ligne via `rewardTier - 1` et sépare les objets `EVTA_META_*` des autres récompenses. Cette règle est comprise dans le code source, mais aucune fixture de détail PC anonymisée et vérifiable n’est fournie par les archives. Cette passe n’affiche donc pas de projection de points/récompenses du PC.
- Les composants React, le serveur Express, les appels supplémentaires à la liste EN/FR et au roster, et le cache fichier durable de l’archive ne sont pas portés. Aucune nouvelle route, persistance Scopely ou dépendance n’est ajoutée.
- Aucun fichier de licence n’a été trouvé dans les ZIP. Aucun module d’origine n’est copié intégralement. L’autorisation écrite de l’auteur pour l’adaptation n’a pas été retrouvée dans le projet ou la discussion GitHub; ce point doit être confirmé avant tout déploiement.

### Modifications appliquées à l’intégration vanilla

Le classificateur accepte désormais `Battle` et `Battles` avec la formulation réelle `Play Battles with …` et un article facultatif. Le marqueur Scopely `isPremium` est préservé à titre informatif; il ne rend pas une action obligatoire ni payante dans l’analyse.

Les séries PC identifiées par le nom, les marqueurs officiels et leur fenêtre de dates sont regroupées sous la carte parent déjà chargée. Les compteurs manquants restent inconnus; aucune série n’est déclarée terminée en l’absence d’un plafond ou d’un compteur fiable. Une série sélectionnée utilise le détail Maddoxx existant à la demande. Le module statique est ajouté à l’allowlist des assets du Worker derrière les contrôles existants. Les séries enfants correspondantes ne sont pas dupliquées dans la liste principale.

### Ressources et données sources

Le catalogue central livré dans la PR #739 contient 15 identifiants : 12 correspondances depuis des définitions publiques officielles et 3 mappings LoSP déjà observés (SC, HC et énergie de campagne). Le fichier JSON est embarqué comme asset statique sur la branche Worker; ses libellés français internes ne sont pas présentés comme des traductions officielles.

Les archives du client MSF 10.5.0, le manuel API LoSP et la spécification vivante ont été examinés. Aucun identifiant de cristal `ISOITEM_…` exploitable n’a été trouvé dans les trois assets client fournis. Les ions ISO-8 connus restent séparés des cristaux. La matrice cristaux couleur/niveau/classe/statistique et son parseur restent indisponibles jusqu’à l’obtention d’une source vérifiable; aucun stock personnel n’a été relu ou ajouté aux fixtures.

### Validation

- Les tests ciblés locaux de Maddoxx passent 22/22; les tests locaux du catalogue passent 5/5.
- Le workflow Event planner tests #60 passe 119/119 sur le code actuel.
- Le workflow Worker OAuth conserve 15 échecs préexistants identiques au run de référence main #45507035749; aucune régression du planificateur n’y apparaît.
- Le workflow mobile #60 passe sous Chromium et WebKit sur 320, 360, 390 et 430 px, avec un parcours poste de commandement synthétique et sans débordement horizontal. Ce n’est pas une validation réelle sur iPhone Safari. Chromium a produit cinq captures d’interface (Événements, Objectifs, Planifier, Mon stock, poste de commandement) dans l’artefact [maddoxx-planner-mobile-tabs](https://github.com/Keryas777/losp-roster-service/actions/runs/45768126845), SHA `de34dad5f84fb41aeea179efe3d5352523a97255`, conservation jusqu’au 10 décembre 2026.
- Aucun appel personnel Scopely, aucune fusion et aucun déploiement n’ont été effectués.


## Correspondances LoSP / Maddoxx et matrice des cristaux ISO-8 — 26 novembre 2026

Méthode : réutiliser les structures LoSP, faire correspondre les formats, ajouter un adaptateur uniquement à leur frontière.

- Les personnages, IDs, noms, portraits et traits restent fournis par le catalogue LoSP déjà chargé par l’écran; `event-analysis.js` réutilise `createSubjectResolver`, `classifyObjective`, `RESOURCES` et `planEvent` depuis `lib/index.js`. Aucune copie de référentiel personnage n’est ajoutée.
- L’importeur LoSP `scripts/lib/roster-r2-import.mjs` normalise les champs de roster et le CSV ISO du fournisseur vers les cinq classes ISO de combat. `docs/evolution-visuals.js` réutilise la même conversion du niveau continu 1–20 vers quatre couleurs et niveaux 1–5. Ces fichiers MSF sont des références auditées, pas des dépendances runtime : les deux dépôts restent déployables indépendamment.
- Ces structures couvrent la classe ISO attribuée et son niveau, mais ne contiennent pas les quantités d’inventaire des cristaux. L’adaptateur Worker `public/event-planner/lib/iso-crystals.js` traite donc séparément les IDs ISOITEM. Il distingue les classes de personnages des classes ISO de combat.
- Le parseur valide strictement le motif ISOITEM_{GREEN|BLUE|PURPLE|ORANGE}_{BRAWLER|BLASTER|CONTROLLER|PROTECTOR|SUPPORT}_{HEALTH|DAMAGE|ARMOR|FOCUS|RESIST}_{1..5}. Les termes français viennent du vocabulaire confirmé par le propriétaire. À cette date, un seul ID de cristal concret est attesté : `ISOITEM_GREEN_SUPPORT_HEALTH_1`. Les autres combinaisons acceptées sont signalées « déduites de la nomenclature », pas observées dans un inventaire ni confirmées individuellement par Scopely.
- Le modèle conserve l’identifiant original et expose palier, couleur, classe personnage, catégorie et niveau. Les composants inconnus ou hors motif restent consultables comme non classifiés. Une quantité entière numérique ou textuelle est normalisée; une valeur manquante/ambiguë reste inconnue. Les IDs dupliqués, y compris avec casse différente, ne sont pas additionnés deux fois; les quantités contradictoires rendent la cellule inconnue.
- La matrice est construite par le même module pur utilisé par le moteur et l’interface : sélection P1–P4 et niveaux 1–5, cinq classes personnage par cinq catégories, état « inconnu » séparé de zéro explicite, diagnostics des IDs non classifiés et des doublons conflictuels. Les cases absentes restent inconnues; le module ne conclut pas qu’un stock manquant vaut zéro.
- Le cas propriétaire Tireur/P4/niveau 1 (Vie 16, Dégâts 26, Armure 17, Focalisation 42, Résistance 16, total 117) est une fixture synthétique de règle métier. Les cinq IDs orange associés à cette fixture ne sont pas comptés comme des IDs réellement observés.
- Les 15 entrées du catalogue central de la PR #739 sont un catalogue de ressources déjà identifiées (12 définitions publiques officielles, 3 correspondances historiques LoSP), et non 15 items rencontrés dans un inventaire. Aucun inventaire personnel réel n’a été consulté pendant cette passe : identifiants rencontrés = 1, cristal concret identifié = 1 observé, 0 IDs supplémentaires confirmés par inventaire, autres combinaisons reconnues = dérivées, nombre d’IDs réellement inconnus impossible à établir sans corpus d’inventaire complet.
- Les ions ISO-8 du catalogue sont des monnaies, pas des cristaux. Le coût de fusion, de pose et d’amélioration reste inconnu. Les cinq catégories de cristaux à un niveau requis ne suffisent pas à prouver que la classe ISO de combat est améliorée ni que ses monnaies sont disponibles.

Les tests ciblés couvrent l’exemple observé, les combinaisons dérivées, les identifiants ambigus, les quantités nulles/inconnues/textuelles, la déduplication et la matrice synthétique de 117 cristaux. La capture associée est produite par le parcours navigateur synthétique du workflow « Event planner mobile browsers »; elle ne contient aucune donnée personnelle.


## Validation réelle — prévol contrôlé (26 novembre 2026)

### État avant déploiement

- PR #218 est ouverte, en brouillon, et sa branche était au SHA `719ac67e10549a4aedf584365dc5c0d3c53fdb36`, 66 commits devant `main` et 0 derrière; aucune divergence avec `main` n’a été constatée. Le `wrangler.jsonc` de la branche ne diffère pas de `main`.
- Le Worker actif était le déploiement `8789c2d8-62ab-46e4-81f8-cb8b285aa601`, version 235 (`1706e375-159f-4c7b-9940-0776895a61c2`), créé le 24 novembre 2026 à 23:07 UTC. La cible de restauration immédiate est le déploiement précédent `b69a4a7f-d505-4cd5-845a-efc6ab5062a9`, version 234 (`b3a34398-71ea-4e5b-a7b6-fca9d459478d`).
- Le réglage actif contient déjà le binding R2 `CAPTAIN_BUCKET`, le service `LOSP_AUTH`, les trois namespaces Durable Objects existants, les assets `ASSETS`, les drapeaux actuels et les quatre tâches cron. Seuls les noms/types des secrets ont été vérifiés; aucune valeur secrète n’a été lue. Les versions 234 et 235 possèdent les mêmes 33 bindings, les mêmes trois classes Durable Objects et le même `migration_tag` `personal-event-cache-v1`; les changements du planificateur ne modifient pas `wrangler.jsonc` et n’ajoutent donc pas une migration de classe.
- Le workflow de publication contrôlée reste le mécanisme prévu, avec le SHA complet en entrée. Aucun déploiement n’a encore été lancé. La restauration préparée est la création d’un déploiement pointant à 100 % sur la version 234. Les références 234 et 235 ont des bindings et tags de migration identiques; Cloudflare documente qu’un changement ultérieur du cycle de vie d’une classe Durable Object pourrait empêcher un rollback vers une version antérieure.

### Correction du périmètre des lectures

- Le chargement de la page ne demande plus qu’une liste d’événements en français. Le serveur refuse les lectures personnelles en anglais pour cette passe.
- Le roster est lu depuis la copie privée R2 existante `connected-personal-rosters/.../latest.json`, via l’identifiant de session déjà vérifié et les contrôles Access, propriétaire et scope inchangés. Une copie absente ou expirée renvoie « cache manquant » et ne déclenche pas Scopely.
- Les deux familles d’inventaire restent en français et réutilisent la même promesse en mémoire; l’action d’actualisation de la vue ne force plus un rafraîchissement réseau. Changer d’onglet ou recalculer les relevés ne répète pas d’appel.
- Une fiche détaillée n’est demandée qu’après sélection d’une série du poste de commandement, en français, et une seule fois par onglet de navigateur. Les événements ordinaires utilisent les compteurs disponibles dans la liste.
- Aucun token OAuth ne quitte le Worker. Les réponses restent privées et `no-store`; aucun nouveau stockage serveur, endpoint de collecte, binding, secret, cron ou Worker n’est ajouté.

### Tests et blocage avant déploiement

- La suite ciblée locale du planificateur, de ses API et des parcours personnels passe 128/128. Les vérifications syntaxiques Node et `git diff --check` passent.
- Les tests navigateur locaux n’ont pas pu démarrer : les binaires Playwright Chromium/WebKit étaient absents; le téléchargement Playwright a reçu HTTP 403. Les dernières exécutions CI avant cette correction restent vertes, mais le parcours Chromium/WebKit après correction doit être confirmé par GitHub Actions. Aucun test réel sur iPhone Safari n’a été fait.
- Les contrôles Worker OAuth antérieurs restent à 897/912; les 15 échecs correspondent à la même baseline `main` (collecte invitée/tardive, enqueues DD9, budgets et accès R2). Aucun test Maddoxx n’échouait sur le head antérieur.
- À la date de cet examen, les archives des 21 et 25 novembre ne contenaient pas de licence et les sources alors consultées ne documentaient pas d’autorisation. Le propriétaire a depuis confirmé directement avoir reçu de Maddoxx l’autorisation d’utiliser, adapter et intégrer son travail dans LoSP. Cette collaboration est créditée ici; les captures privées et les ZIP originaux ne sont pas publiés. La redistribution publique autonome de ses sources n’a pas été établie et n’est pas revendiquée.
- Aucun appel personnel Scopely n’a été effectué à ce stade. La session Cloudflare Access/LoSP n’a pas été ouverte; les quotas autorisés restent inutilisés. Aucun merge, déploiement ou changement de l’adresse Worker n’a eu lieu.

## Corrections après validation iPhone — 27 novembre 2026

### Autorisation et attribution

Le propriétaire confirme avoir reçu de Maddoxx, le 21 novembre puis avec une mise à jour le 25 novembre, l’autorisation d’utiliser, adapter et intégrer son travail au Planificateur d’événements LoSP. Son nom reste crédité dans la documentation technique, sans apparaître dans les libellés joueurs. Les captures de conversation privée et les ZIP originaux ne sont pas ajoutés au dépôt. La redistribution publique autonome des sources Maddoxx n’a pas été explicitement établie; cette intégration ne constitue pas une affirmation de droit de redistribution.

Cette mise à jour remplace, pour le roster et ISO-8, les indications antérieures devenues inexactes. Elle ne contient aucune donnée personnelle issue de l’inventaire.

### Cause racine du roster indisponible

Le planificateur lisait l’objet facultatif `roster-batches/v1/connected-personal-rosters/{session}/latest.json`. Or `captureConnectedPersonalRoster()` retourne explicitement `managed-by-alliance-sync` pour les alliances approuvées, LoSP comme invitées : cet objet n’est donc pas créé pour ces comptes. Le collecteur planifié conserve le roster personnel sous `roster-batches/v1/{fingerprint}/latest-complete.json` et `{runId}/member-self.json`, avec le lien de compte existant `roster-session-hint/v1/{fingerprint}.json`. L’ancien lecteur ne suivait jamais ce parcours.

Le nouveau lecteur suit l’index de l’alliance de la session capitaine, vérifie l’approbation et l’égalité exacte avec le compte indiqué par le collecteur, puis lit et valide uniquement le manifeste et `member-self.json`. Il ne lit aucun autre roster, ne lance aucune collecte et n’écrit rien dans R2. En cas de session différente du compte qui a servi au passage planifié, il échoue fermé; la page de diagnostic administrateur indique alors l’étape manquante. Cette dernière situation devra être confrontée au R2 réel après autorisation de déploiement.

### Convention Scopely ISO-8

Les suffixes sont des niveaux internes continus, et non des niveaux locaux répétés à chaque palier :

| Couleur | Palier | Suffixes internes | Niveaux affichés |
| --- | --- | --- | --- |
| GREEN | P1 | 1–5 | 1–5 |
| BLUE | P2 | 6–10 | 1–5 |
| PURPLE | P3 | 11–15 | 1–5 |
| ORANGE | P4 | 16–20 | 1–5 |

Les exemples observés `GREEN_SUPPORT_HEALTH_1`, `BLUE_CONTROLLER_ARMOR_6`, `PURPLE_BLASTER_HEALTH_11` et `ORANGE_BLASTER_DAMAGE_16` corroborent les offsets. Le parseur refuse une incohérence entre couleur et suffixe. Les tests couvrent les 100 combinaisons du premier niveau observé, les 500 combinaisons de classes/statistiques/niveaux possibles et des suffixes incohérents. Ces tests ne constituent pas une affirmation sur les quantités personnelles réelles.

Le nombre d’identifiants de cristaux de niveaux fusionnés, leur forme d’identification et la sémantique des quantités restent à établir depuis une source vérifiable. Aucun niveau supérieur n’est calculé à partir des cristaux de base; les quantités manquantes restent inconnues. Aucun coût de fusion, pose ou amélioration n’est supposé.

### Parcours joueur et administration

Les IDs, objets non classifiés, étapes R2, détails de normalisation et couvertures de catalogue sont déplacés dans `/admin/events-planner/diagnostics`, derrière les contrôles Cloudflare Access et propriétaire existants. Les deux inventaires affichés par cet espace utilisent le cache DO déjà présent en mode lecture seule; cache absent ou expiré ne déclenche aucun appel Scopely. Le parcours joueur n’affiche ni identifiant technique ni diagnostic; les ressources manquantes sont regroupées par famille. La matrice ISO-8 reste partielle, affiche « — » pour inconnu, conserve les classes visibles au défilement horizontal et sépare niveau accessible, amélioration effectuée et coût.

### Tests et statut du déploiement

- Tests ciblés planificateur, API, accès propriétaire, ISO-8 et projections roster R2 : 83/83 réussis.
- Chromium 141.0.7390.37 : parcours complet réussi aux largeurs 320, 360, 390 et 430 px, sans débordement horizontal. Les fixtures et captures locales sont synthétiques.
- WebKit n’a pas pu démarrer localement : le système ne fournit pas `libgtk-4`, `libgraphene`, `libharfbuzz-icu`, `libmanette`, `libhyphen` et `libGLESv2`. Le workflow GitHub « Event planner mobile browsers » reste la validation WebKit prévue après publication de ce commit; aucune validation iPhone Safari n’est revendiquée.
- Deux échecs de `tests/automatic-roster-scheduler.test.mjs` (rattrapage PM tardif et publication LoSP pendant une collecte invitée) se reproduisent à l’identique sur `main` au SHA de référence `5af430a10cd636badb0f18d9055e44693a96ef90`. Aucun de ces fichiers n’a été modifié.
- Aucune donnée personnelle n’a été chargée depuis Cloudflare ou Scopely dans cette intervention. Aucun nouvel appel Scopely, aucun déploiement et aucune fusion n’ont eu lieu. Le déploiement de la PR #218 reste en attente d’autorisation explicite. La version de référence actuellement connue reste le déploiement `7c082c73-ff57-41c6-89a6-22ed3cfd0545`, version `42e4f4c9-8e94-4f57-a6de-cac6758d028a`; le rollback du prochain déploiement devra revenir à cette version.

### Complément après la validation iPhone — 27 novembre 2026

Le contrôle WebKit du head `f8006879984e00ab4d43efcd48c18b72e07c39b8` a exposé un second problème de fraîcheur côté navigateur : `personalApi()` conservait la promesse du roster pour toute la durée de la page. Après une actualisation explicite, le navigateur réutilisait donc le premier résultat au lieu de relire l’instantané R2 planifié; l’interface pouvait rester sur un roster périmé. Ce point est distinct du parcours R2 corrigé précédemment.

La correction invalide uniquement cette entrée de mémorisation à chaque actualisation de la vue d’ensemble. Le clic relit ainsi le même endpoint propriétaire en lecture seule, qui ne fait aucun appel Scopely; les mémorisations des événements et inventaires restent inchangées. Le test navigateur vérifie à présent qu’une actualisation émet exactement une nouvelle lecture du roster et rend l’état absent compréhensible. Aucun mécanisme de collecte ou stockage n’est ajouté.

- Tests unitaires/API/accès du planificateur après correction locale : 79/79 réussis.
- Chromium/WebKit CI doit être relancé sur le commit correctif; le précédent run WebKit échouait précisément parce que le second appel roster n’était jamais émis. Le navigateur local de cet environnement ne démarre pas (binaire système incomplet et exécution du navigateur restreinte); cela ne remplace pas la validation CI.
- Aucun appel personnel Scopely, aucun déploiement et aucune fusion dans cette correction. Le Worker de validation reste au SHA déployé `b4890dc698b8da4dfefc60bd7aa608dfb4b6af6c` / version `42e4f4c9-8e94-4f57-a6de-cac6758d028a`. Le nouveau head demande une nouvelle autorisation de déploiement avant toute validation réelle sur iPhone.

### Résultats CI après correction — 27 novembre 2026

- Head code de la PR #218 : `10ca44ae740c5538faaeff9a8f9995fb9567609a`.
- Tests Maddoxx, API, accès, ISO-8 et progression : 132/132 réussis (run `46028722581`).
- Navigateur mobile : Chromium et WebKit réussis (run `46028722598`), avec vérifications sans débordement à 320, 360, 390 et 430 px. Cela ne remplace pas Safari iPhone.
- Le test WebKit qui échouait au head précédent est maintenant vert : l’actualisation explicitement simulée relit le roster et confirme l’état absent sans collecte.
- Suite générale Worker OAuth : 904/919; les 15 échecs sont les mêmes cas préexistants de récupération tardive/invitée, DD9, budgets et accès à l’explorateur R2 déjà observés sur la référence. Aucun échec du planificateur n’est présent dans cette suite.
- La mise à jour documentaire suivante n’altère pas le code testé. Aucun appel personnel Scopely, aucun déploiement ni merge n’a été effectué; l’autorisation demandée concerne un déploiement du nouveau SHA seulement.

### Préparation de l’observation OAuth — 28 novembre 2026

L’instrumentation est portée par la PR #218 existante. Elle observe uniquement les réponses OAuth normales du code d’autorisation et du renouvellement existant. Elle ne change ni les scopes, ni l’URL/token exchange, ni le calendrier de renouvellement, ni la collecte.

- `id_token` est inspecté localement comme chaîne compacte. Seuls la présence de l’ID token, la forme JSON, l’algorithme annoncé et la présence booléenne de `iss`/`sub` sont conservés dans l’indicateur. Les valeurs des claims, `kid`, signature et jetons ne sont jamais retournés, écrits dans les logs ou persistés.
- Les seuls algorithmes de signature candidats observés sont RS256, PS256 et ES256. Ils ne sont pas acceptés sur cette base : la signature reste explicitement non vérifiée.
- L’indicateur transitoire est signé par HMAC avec une sous-clé HKDF dédiée dérivée de la clé existante `CAPTAIN_ENCRYPTION_KEY_HEX`, limité à 15 minutes, lié à la session navigateur courante et consommé puis supprimé par l’API de diagnostic. Il ne contient aucun identifiant de compte ni empreinte d’identité. Aucun stockage R2, binding, secret, Durable Object, migration ou Worker supplémentaire n’est ajouté.
- Une rotation déclenchée par une requête de session porte le même indicateur temporaire. Les réponses de rotation du cron ne sont ni exposées ni conservées comme observations OAuth. Rendre ces réponses observables nécessiterait de proposer d’abord une rétention temporaire et ses protections.
- L’interface réservée à l’administration affiche la présence/non-présence des champs, l’algorithme et le motif technique. Elle précise que tout claim vu est non vérifié. Aucun diagnostic OAuth n’est ajouté à l’interface joueur.
- Aucune source Scopely d’émetteur ou de clés n’est actuellement configurée ou établie dans le projet. Le candidat ne consulte aucune URL découverte dans le token et n’effectue aucune requête de découverte/JWKS. La signature, l’émetteur, l’audience, `azp`, le nonce et les fenêtres temporelles restent non vérifiés; le diagnostic indique l’absence de source d’émetteur/clés de confiance.
- Aucun `iss + sub` brut ni HMAC d’identité n’est conservé. La stabilité entre sessions et la distinction de comptes restent non vérifiables. Il faudra d’abord établir une configuration OIDC de confiance, puis comparer uniquement des HMAC serveur calculés depuis `iss + sub` après validation cryptographique. La durée et le stockage de ces empreintes restent à proposer avant toute activation.

Tests synthétiques ciblés : absence/format malformé, champs manquants, algorithme hors liste, signatures factices, émetteur/audience/expiration factices, claims de sujets différents, altération du cookie HMAC et liaison à une autre session. Ces tests prouvent que le candidat ne fait pas confiance aux claims; ils ne démontrent aucune propriété réelle de Scopely.

### Références au point de reprise du 28 novembre

- PR #218 reste ouverte/en brouillon, head initial `82ddc5a0cd461fee22dc54f2b4b8232fc19bc3c2`, base `main` `5af430a10cd636badb0f18d9055e44693a96ef90`. Les changements OAuth de ce checkpoint sont ajoutés sur cette branche existante.
- PR #739 reste ouverte/en brouillon, head `3bf2758baeaf3ce104c354bc337ac17a8299bd2b` au début de cette reprise.
- La production Cloudflare a été relue : déploiement actif `b99ceaa6-a9f8-4076-b450-358ec96f5895`, à 100 % sur la version 239 `4dd8bc00-f1ea-45a7-b32c-3517a5f7a6dd`; configuration vérifiée avec les trois Durable Objects existants, le bucket R2 existant et la migration `personal-event-cache-v1`.
- La branche `integration/guest-initial-sync-production` est au SHA `fe5d00899732026a624ca157ab65c2a6d2cafe81`. Elle contient aussi des modifications dans `src/oauth-callback.js`, `src/captain-session-routes.js`, `src/captain-refresh-coordinator.js` et `src/index.js`. Aucun de ces changements invités ne doit être perdu lors d’une future convergence. La PR #218 n’est pas réécrite ou déployée par ce checkpoint.
- Le test ne lance aucun nouvel appel personnel Scopely, aucune nouvelle collecte, aucune actualisation forcée et aucune lecture de roster autre que les lectures R2 existantes. Aucun merge ni déploiement n’a été effectué.

### Procédure de validation réelle après autorisation de déploiement

1. Déployer uniquement après vérification du candidat commun avec les changements production de la PR #219, de ses bindings, migrations et rollback.
2. Depuis Safari iPhone, ouvrir l’entrée propriétaire et effectuer une authentification OAuth normale. La redirection aboutit au diagnostic administrateur; elle ne déclenche pas de collecte nouvelle par l’instrumentation.
3. Relever seulement les indicateurs affichés. Ne pas copier de jeton ou de claim. La lecture du diagnostic consomme l’indicateur HMAC de 15 minutes.
4. Observer un renouvellement seulement lorsqu’il se produit naturellement lors d’une visite normale. Aucun renouvellement n’est provoqué artificiellement. Les renouvellements cron ne sont pas exposés par ce candidat.
5. Ne pas conclure à la stabilité ou à l’unicité d’un compte sur la base des fixtures. Les essais avec deux comptes indépendants attendent la validation cryptographique et une méthode de comparaison à durée limitée.

## Reprise du 5 décembre 2026 — validation OIDC et liaison account-link

### Validation naturelle des ID tokens

Le diagnostic réel sur iPhone du 5 décembre à 01 h 23, heure de Paris, a confirmé la disponibilité des sources publiques depuis le Worker : discovery compatible (HTTP 200, 868 ms), JWKS valide (HTTP 200, 719 ms, une clef RS256 utilisable, sans `kid` dupliqué). Le rapport agrégé R2 des renouvellements naturels, contrôlé en lecture seule le même matin, distinguait les étapes suivantes :

| Contrôle | Résultat observé |
|---|---:|
| Renouvellements réussis | 18 |
| ID tokens présents et JWT lisibles | 18 / 18 |
| `iss` et `sub` présents | 18 / 18 |
| Signatures RS256 vérifiées | 18 / 18 |
| Émetteur, audience et temps validés | 18 / 18 |
| Validation OIDC complète | 18 / 18 |

Ce rapport conserve seulement des compteurs globaux. Il n’enregistre aucun token, claim, `iss`, `sub` ou identifiant de session. La validation cryptographique réelle est donc acquise pour ces renouvellements; la stabilité de `iss + sub` entre authentifications indépendantes et la correspondance univoque avec un compte MSF ne sont pas établies.

### Correction account-link en cours sur la PR #218

Le lecteur ne consulte plus `roster-session-hint/v1/<fingerprint>.json` pour prouver le propriétaire de `member-self.json`. Le hint reste un choix mutable du collecteur et ne participe plus à la décision d’accès.

- À la fin d’une collecte normale, le compte OAuth choisi est lié au `member-self.json` du même `runId` par un HMAC de sous-clé HKDF dédiée, enregistré uniquement dans le reçu de complétion qui pointe vers ce `runId`. La ligne elle-même n’ajoute pas de tag de session. Une session durable identique peut donc lire son propre roster même si le hint pointe vers une autre session.
- Pour un capitaine durable qui n’a pas été sélectionné par le collecteur, la route existante `/captain/coverage` réutilise son unique lecture de `/player/v1/alliance/card` et de `/player/v1/alliance/members`. Le HMAC du membre `isSelf` est lié à un contexte contenant l’alliance, le `member_version`, tous les IDs de membre et leurs états `rosterShare`. Le booléen `isSelf` reste relatif au compte interrogé et n’entre pas dans le contexte partagé. L’ID volatil n’est utile que dans cette composition/version précise; il ne devient pas une identité permanente. Aucun pseudonyme ni nom d’alliance n’est utilisé comme preuve.
- L’index R2 de session conserve aussi le `member_version` déjà fourni par la réponse d’alliance, uniquement avec le HMAC v2 et sous le même TTL de sept jours. Une actualisation ordinaire de la carte d’alliance préserve ce HMAC seulement si la version est inchangée; une version nouvelle supprime le lien jusqu’à une nouvelle lecture de couverture par le parcours existant. Le planificateur exige enfin l’égalité entre cette version et celle du manifeste.
- Le manifeste complet associe uniquement les lignes réellement conservées (membres ayant activé le partage et roster personnel) à leur index de snapshot. Le lecteur vérifie le contexte, le HMAC du membre, l’approbation, l’index et le `runId` avant de lire le seul roster correspondant. Les anciens reçus sans cette preuve restent accessibles uniquement au même compte collecteur quand son HMAC de session correspond; ils ne sont pas réattribués à un autre compte.
- Les passages successifs vérifient le `member_version` en plus du digest exact des membres, du partage et du compte `isSelf`. Un changement de compte collecteur ou de version ne mélange pas les lignes : le passage automatique repart sur un nouveau `runId` borné, tandis qu’une opération non automatique échoue fermée. Les caches de roster d’un ancien manifeste ne sont réutilisés que si la version et le contexte correspondent; un baseline antérieur à v2 sans preuve de contexte est relu dans une collecte normale future, sans migration rétroactive.
- La révocation supprime l’index de session et ne retire le marqueur collecteur du manifeste courant que si la version R2 n’a pas changé depuis la lecture. Une publication concurrente plus récente n’est pas écrasée.
- La sélection reste subordonnée à l’authentification de session, aux scopes d’accès, à l’alliance actuellement indexée, à son approbation et au partage consenti du roster correspondant. Une session, une alliance ou un pseudonyme seuls ne constituent jamais la preuve.

Les tags sont des données pseudonymisées à durée courte, pas des données anonymes ni une identité permanente. Ils restent dans les objets R2 déjà existants sous `roster-batches/v1/`. La règle de cycle de vie active du bucket `losp-roster-sessions` supprime ces objets après 604 800 secondes (sept jours); le lecteur refuse aussi les tags de membre plus âgés que sept jours. Les reçus de campagne ne recopient pas les HMAC de liaison. Aucun bucket, objet R2 supplémentaire, Durable Object, binding, cron, scope ou mécanisme de collecte n’est ajouté. Les rosters anciens ne sont pas migrés.

Un contrôle agrégé en lecture seule des sources R2 existantes a couvert 63 runs achevés : dans les 63 cas, les sources membres avant/après étaient cohérentes et l’ID `isSelf` correspondait à la ligne personnelle enregistrée. Huit groupes avaient exactement la même alliance, version et composition/partage; l’un d’eux présentait deux membres `isSelf` distincts dans des runs différents. Cela confirme sur les données observées que les IDs de membre distinguent ces deux comptes dans une même composition. Aucun ID, pseudo ou roster individuel n’a été inclus dans le rapport. Cette preuve reste limitée au comportement Scopely observé; les tags expirent toujours avec la fenêtre R2 de sept jours.

Les tests ciblés vérifient le propriétaire-collecteur malgré un hint contradictoire, l’accès d’une autre session durable à son seul roster, le refus des preuves anciennes ou ambiguës, le changement de compte/version entre passages, les lectures et révocations concurrentes, ainsi que l’absence d’appel Scopely pendant la lecture du planificateur. La PR #218 reste en brouillon et n’a pas été fusionnée ni déployée; la PR #739 reste également en brouillon.


### Résultat de convergence et CI — 5 décembre 2026

Le dernier contrôle a trouvé un nom de propriété incorrect dans la validation du baseline personnel : le manifeste écrivait `memberBindingVersion`, tandis que `finishSelf()` testait `membershipBindingVersion`. Le champ a été corrigé pour que le roster personnel d’un manifeste v2 puisse être réutilisé uniquement après vérification de la même version et du même contexte d’alliance. Le scénario AM/PM concerné repasse; aucun fallback au hint mutable n’a été ajouté.

- Head publié de #218 : `449b6e487b8d183f4cf82426e7151e9e02fd9208`; base `main` `b0b573f09843ebd38b959b499c3c7dc9d8b2e3b4`; PR ouverte, brouillon et `mergeable=true`.
- Tests ciblés account-link : 105/105. Scénario AM/PM du baseline : 1/1. Suite combinée roster/automate : 138/141; les trois échecs restants (`targeted late PM recovery`, `queue rejects invalid or unapproved requests`, `guest collection shares the existing cron`) sont également présents sur `main`.
- CI exacte du head : Event planner tests, navigateurs mobiles Chromium/WebKit, laboratoire WebKit, observations OAuth navigateur et historique trophées réussis. Worker OAuth : 947/966; les 19 échecs sont exactement ceux du `main` vérifié au SHA `b0b573f...` (910/929), sans nouvel échec account-link. Validation de l’administration invitée : 169/172, les mêmes trois assertions R2 admin qu’au contrôle de référence.
- Les 63 lectures R2 agrégées et les 18 validations OIDC naturelles restent les seules observations de production utilisées; aucune nouvelle authentification, collecte ou requête Scopely n’a été faite. Production reste Worker v258, deployment `73ff7fae-41a0-463e-905a-9096349e3073`. Aucune fusion ni publication de cette PR.


## Fusion et publication complète — 6 décembre 2026

La PR #218 a été synchronisée avec le main courant, puis fusionnée sans écraser ses évolutions concurrentes. Le commit de synchronisation conservé sur sa branche avait pour parents le head 556a71622b1de71c05135d17dfeec436758ca1c0 et le main c1bd43b5b2410301957463926e44438f8cbe8784. La fusion #218 a créé le SHA 4a02d4f50994fe2a6e659c26c335e09bd5901028. La PR #739 reste ouverte et en brouillon au head 105d355a2518200aa3e27caf3333e9f666a15f7c.

Le déploiement contrôlé GitHub Actions #16 (run 47590329778) a publié exactement ce SHA depuis main. Les contrôles du workflow ont confirmé le Worker existant, ses flags, ses bindings R2/service/Durable Objects, sa migration existante et son calendrier cron. Aucun scope, consentement, session capitaine, binding, cron ou mécanisme de collecte n’a été modifié. Le run a réussi en 20 secondes.

Cloudflare confirme le déploiement actif f5c2b010-aae7-410b-b37b-fd8b07ea8a1a, version 34df0405-6a4e-4b67-b794-3d7ab3210161, à 100 % du trafic (6 décembre, 00:55 UTC). Les 53 assets protégés du Worker sont présents. Les variables de publication gardent EVENT_PLANNER_ENABLED=true, CAPTAIN_SESSIONS_ENABLED=true, CAPTAIN_COVERAGE_ENABLED=false et PERSONAL_EVENT_LAB_ENABLED=false.

Le build publié inclut les moteurs d’analyse et de progression, le lecteur du roster personnel depuis le snapshot R2 prouvé, les diagnostics administrateur, le catalogue des ressources livré comme asset protégé, et la matrice/améliorations de l’inventaire ISO. La suite de sécurité d’accès confirme le refus pour les visiteurs, membres LoSP, invités et administrateurs non propriétaires; les navigateurs Chromium et WebKit valident le parcours mobile. Les tests ciblés locaux passent (163/163 et 65/65 dans les suites ciblées exécutées). Les workflows Event Planner, navigateur mobile, laboratoire WebKit et historique trophées sont verts (runs 47590016256, 47590016251, 47590016170, 47590016253).

Les suites globales Worker OAuth (951/970) et administration invitée (169/172) conservent leurs échecs hors périmètre. Les 19 noms d’échecs Worker OAuth sont identiques à ceux observés sur le main immédiatement précédent (c1bd43b5b2410301957463926e44438f8cbe8784, run 47525366885); les fichiers concernés ne font pas partie du diff Maddoxx. Les trois échecs R2 admin invités sont également préexistants.

Aucun nouvel appel personnel Scopely, aucune collecte et aucune réauthentification n’ont été effectués pendant cette fusion ou ce déploiement. La vérification réelle du roster lié à la session durable propriétaire reste le dernier contrôle dépendant d’une simple ouverture du planificateur par le propriétaire sur iPhone.


### Contrôle Cloudflare suivant — 6 décembre 2026

Après le run contrôlé #16, une lecture ultérieure de Cloudflare a relevé le deployment 7b38a06e-08b3-48cf-94c5-58232714d52e, version 4de66064-8f5e-47d1-856e-e40860aabc62 (version 263) à 100 %, créé à 00:59:20 UTC. Les flags d’accès/planificateur et les noms de bindings restent identiques. Une version 264 (bb3353b1-5cdb-4d7e-919b-37ae5a4012e1) a aussi été téléversée mais n’apparaît pas dans le deployment actif. L’historique GitHub du workflow contrôlé ne montre que le run #16 depuis la fusion; Cloudflare n’associe pas de SHA GitHub à la version 263. Son etag de script diffère de la version 262 publiée par #16. Je ne l’attribue donc pas au SHA main sur cette seule base et ne lance pas un autre déploiement qui pourrait écraser un changement concurrent.

La lecture du bundle actuellement servi confirme la présence du lecteur R2, du manifeste et de member-self, des diagnostics, du catalogue, de la matrice ISO et des moteurs du planificateur. L’ouverture non authentifiée de /admin/events-planner est redirigée vers Cloudflare Access; aucun appel Scopely ni aucune donnée personnelle n’a été déclenché. La vérification propriétaire sur iPhone reste nécessaire pour confirmer que le roster est renvoyé dans la session durable.

### Diagnostic réel du défaut account-link — 6 décembre 2026

La lecture agrégée du bucket R2 `losp-roster-sessions` a trouvé 18 index de sessions durables actifs sans `memberBindingVersion`, `memberTag`, `memberObservedAt` ni `membershipVersion`. Sur les 12 manifests récents associés, 11 n’avaient pas de `memberBindings`; le seul manifeste v2 était un roster personnel seul (`total=1`). Les manifests LoSP complets examinés avaient un `collectorSessionTag`, mais cela ne prouve que le compte collecteur, pas le joueur courant.

La source exacte de l’échec a été confirmée dans les envelopes Scopely archivées : chaque liste observée identifiait un unique membre avec `isSelf: true`, mais le fournisseur omettait la propriété `isSelf` sur les autres membres. `memberContextTag()` exigeait à tort un booléen sur chaque entrée et retournait `null`. En conséquence, `handleCaptainCoverage()` ne pouvait pas créer le tag de session et `buildMemberBindings()` omettait les bindings du manifest, même lorsque la composition et les consentements étaient stables. La lecture Maddoxx retombait ensuite sur `account-link` avant d’ouvrir un roster.

La correction conserve l’exigence d’un unique `isSelf: true`, accepte l’absence de ce champ sur les autres membres (forme réelle Scopely), rejette toujours les valeurs non booléennes malformées et continue de lier le contexte à l’alliance, à sa version, à tous les IDs temporaires et aux états `rosterShare`. Un test de couverture reproduit le payload réel et vérifie que le contexte HMAC reste interne. Les fixtures de lots automatiques représentent désormais aussi les flags omis; un lot complet doit publier ses bindings v2. Les preuves existantes ne sont pas réattribuées et aucun roster n’est recollecté par cette correction.

### Correction du défaut account-link et déploiement — 6 décembre 2026

La PR technique #237 a corrigé le rejet des membres non personnels dans les réponses réelles Scopely : `isSelf` peut être absent pour les autres membres. Le lecteur exige toujours exactement un `isSelf: true`, refuse une valeur malformée, et conserve l’association de preuve au contexte d’alliance, à la version, aux IDs temporaires et aux consentements de partage. Les tests ciblés (60/60) et le parcours mobile Chromium/WebKit ont réussi. Les 19 échecs du workflow Worker OAuth existaient déjà à l’identique sur le main précédent.

La correction a été fusionnée dans `main` au SHA `7b7f745fd326bd180694773f98e353771e15a80c` et publiée par le workflow contrôlé #17 (run `47633449789`). La lecture Cloudflare confirme comme déploiement actif à 100 % `3fbfa058-9cf5-43d7-b7b6-9d9d8e33768f`, version `e6429945-e783-4ae9-afc6-2653efc128b6`. Le bundle actif contient la condition compilée `member.isSelf !== void 0 && typeof member.isSelf !== "boolean"`, ainsi que les routes Maddoxx et le lecteur R2. La PR #739 reste ouverte en brouillon.

Les observations R2 antérieures confirment que les index des 18 sessions durables n’ont aucun tag de membre v2 ni version de composition, et que 11 des 12 manifests récents sont sans `memberBindings`. Le diagnostic iPhone `account-link` signifie que la session ne correspond pas au `collectorSessionTag` de ce manifest; sans `memberTag` et `membershipVersion` valides dans son index, elle échoue avant toute lecture de la ligne personnelle. Les sources R2 et Scopely archivées suffisent à diagnostiquer la forme de donnée erronée; elles ne suffisent pas à attribuer rétroactivement une identité à cette session.

Pour initialiser la preuve de cette connexion historique, le seul mécanisme existant est `/captain/coverage`. Une consultation unique appelle `/player/v1/alliance/card` puis `/player/v1/alliance/members` avec la connexion durable, écrit le HMAC v2 et la version courante dans l’objet d’index R2 déjà existant, sans récupérer de roster ni déclencher de collecte. Elle n’est pas exécutée automatiquement. Un manifest v2 complet apparaîtra lors de la prochaine collecte normale planifiée; aucune migration ni collecte hors calendrier n’est faite.

## Nouvelle stratégie roster personnel direct — 7 décembre 2026

La récupération Maddoxx du roster ne passe plus par account-link, le collecteur d’alliance ou R2. À l’ouverture, l’API du Worker récupère le jeton de la session connectée via le coffre chiffré et le coordinateur de renouvellement existants, puis appelle `/player/v1/roster` avec le scope personnel `m3p.f.pr.ros`. Aucun endpoint d’alliance n’est appelé. La pagination et les contrôles de complétude proviennent du collecteur existant; la sortie ne conserve que les champs du personnage utilisés par le moteur.

Le roster normalisé est gardé cinq minutes en mémoire dans le Durable Object déjà isolé par session. Les lectures simultanées sont mutualisées; les onglets et analyses réutilisent l’état en mémoire du navigateur; « Actualiser » force une nouvelle lecture. Aucun roster n’est ajouté au stockage persistant. Les caches courts déjà utilisés pour événements et inventaire restent inchangés.

Le scope personnel requis pour le fonctionnement est `m3p.f.pr.act` (événements) et `m3p.f.pr.ros` (roster). `m3p.f.pr.inv` complète l’inventaire synchronisé; en son absence, le planificateur reste utilisable avec les quantités manuelles existantes. Une première autorisation dédiée demande ces trois scopes personnels, `openid` et `offline`; elle n’inclut aucun scope `m3p.f.ar.*`. Si une session durable existante a déjà les scopes requis, elle est utilisée sans nouvelle autorisation. La session capitaine et son flux de collecte restent séparés et inchangés.

Cette intégration ne reçoit ni rôle, ni rang, ni alliance du navigateur et ne filtre pas selon la sélection d’un compte collecteur. Le contrôle propriétaire Cloudflare Access reste actif uniquement pour la phase actuelle de développement. Les joueurs autorisés par la future ouverture utiliseront leur propre session et ne recevront que le roster associé à son jeton OAuth.

État au moment de ce point de sauvegarde : les changements sont préparés depuis `main` au SHA `beba986158014d367de70ee3b1a772d182d04751`. Les suites ciblées locales passent (193/193), y compris le planificateur, le stockage durable capitaine, les collecteurs et l’isolation des rosters R2. Les contrôles de syntaxe et `git diff --check` passent. Le binaire WebKit local n’est pas installé; les workflows Chromium/WebKit GitHub restent le contrôle navigateur requis avant fusion. Aucune collecte normale ni requête Scopely réelle n’a été déclenchée par le développement. La PR #739 reste en brouillon.

## Récupération directe du roster — fusion et publication — 7 décembre 2026

La PR technique #238 a été fusionnée dans `main` depuis la base `beba986158014d367de70ee3b1a772d182d04751`. Son head était `76def7bf8cd558b0a94d787e11188c82f6102d2e`; le commit de fusion est `b9b065c1604c5f04df68d41fd89f06332313d130`. La PR #739 de `msf` demeure ouverte en brouillon au head `105d355a2518200aa3e27caf3333e9f666a15f7c`.

Le planificateur récupère désormais le roster propre au joueur directement depuis `/player/v1/roster`, via le grant OAuth chiffré de sa session durable et le coordinateur de renouvellement existant. Le scope roster personnel `m3p.f.pr.ros` et le scope événements `m3p.f.pr.act` sont requis; le scope inventaire `m3p.f.pr.inv` est facultatif. Aucun scope d’alliance n’est demandé au parcours personnel. La pagination, la normalisation et les contrôles de complétude réutilisent le collecteur existant. Le résultat reste cinq minutes en mémoire par session; les changements d’onglet et les analyses réutilisent ce résultat, et le bouton d’actualisation ne force qu’une nouvelle lecture du roster. Aucun roster n’est conservé durablement. R2, les preuves de provenance, les collecteurs et les sessions capitaine restent en place sans changement.

La logique ne dépend pas du rang, de l’alliance ni du compte sélectionné pour les collectes. Chaque session ne peut recevoir que le roster récupéré avec son propre grant. L’architecture prend en charge les sessions durables existantes et les autorisations personnelles séparées; l’accès Cloudflare Access reste temporairement réservé au propriétaire pendant la validation.

### Validations et état de production

- Tests ciblés locaux : 193/193; suite API/session/OAuth après correction du diagnostic sans scope inventaire : 63/63; contrôles `node --check` et `git diff --check` réussis.
- GitHub Actions sur le head #238 : Event planner tests #130, navigateurs mobiles Chromium/WebKit #141, observations OAuth navigateur #23, laboratoire WebKit #46 et historique trophées #201 réussis.
- La suite générale Worker OAuth échoue encore sur les mêmes 19 tests préexistants : run #920 sur le commit fusionné (952 réussis / 971) et run #918 sur le main de base (953 / 972). Les 19 intitulés en échec sont identiques; aucun nouvel échec de la modification Maddoxx n’a été observé.
- Le workflow contrôlé « Deploy approved Worker commit » #18, run `47821101714`, a terminé avec succès sur le SHA exact de fusion. Wrangler 4.131.0 a publié le Worker existant et ses assets; le contrôle du workflow a conservé les bindings, flags, migration et cron déjà configurés.
- La dernière lecture Cloudflare indique le deployment actif `2053835f-70a5-49a1-9de7-86003a1ccb34`, version Worker #270 `c57a4cf3-c4e5-4d42-bc48-2d19b7afc664`, avec 100 % du trafic. Les flags du planificateur et des sessions capitaines restent activés; le laboratoire événement personnel reste désactivé. Le bucket R2 et les Durable Objects existants sont toujours liés.
- Une ouverture anonyme de `/admin/events-planner` est redirigée vers Cloudflare Access. Aucun compte n’a été connecté depuis l’environnement de validation et aucun appel personnel Scopely ni collecte n’a été exécuté.
- Le contrôle qui reste lié au propriétaire est une ouverture sur iPhone avec sa session Scopely existante : vérifier la date de récupération, le nombre de personnages, leur arrivée dans le moteur, puis l’évaluation des objectifs. Si les scopes personnels nécessaires existent dans la session, aucune nouvelle autorisation n’est demandée; l’éventuel manque d’un scope requis sera affiché avant toute nouvelle autorisation.

## Validation réelle et classification des objectifs — 7 décembre 2026

Le propriétaire a validé sur iPhone, le 7 décembre 2026 entre 17 h 45 et 17 h 47, le parcours Maddoxx publié : session Scopely durable réutilisée, roster personnel récupéré à 17 h 45 (390 personnages), 12 événements disponibles, inventaire synchronisé à 17 h 45, quatre onglets utilisables et ouverture de la planification d’un événement. Les modules d’entraînement reçus étaient N1 : 2, N2 : 207, N3 : 314 et N4 : 20. Les cristaux ISO-8 étaient actualisés. L’or, les noyaux d’énergie et les ions ISO-8 n’étaient pas disponibles.

Pour « Séquence de défi », l’interface a lu 1 559 000 points, confirmé le palier 48 et calculé correctement le palier 49 à 1 600 000 points : reste de 41 000, durée de quatre jours, soit 10 250 points par jour. Le même écran signalait toutefois 40 objectifs non analysés, aucune action reconnue et aucune projection gratuite.

La cause identifiée dans le code était l’inversion des sources données aux traitements : `currentAnalysis()` classait le texte français au lieu des descriptions Scopely anglaises, et `buildObservations()` alimentait aussi l’analyse des dépenses de ressources depuis la liste française. Le moteur `classifyObjective()` et `observeEvent()` sont conçus pour les descriptions anglaises. La liste française continue de servir les libellés et la présentation. Le planificateur charge maintenant aussi la liste anglaise, transmet explicitement `eventEn` et `eventFr` au moteur et observe les dépenses depuis cette source anglaise. La lecture anglaise utilise le scope personnel événements déjà requis (`m3p.f.pr.act`), est mutualisée en mémoire pendant la session et mise en cache dans une clé distincte de la liste française. Si la copie anglaise échoue, l’interface conserve la liste française et ses données numériques; elle ne traite pas la réponse anglaise comme condition préalable à la récupération du roster.

Aucun changement n’est apporté au parcours de roster direct, au stockage, aux scopes OAuth, à l’inventaire, aux collectes historiques, aux sessions capitaines ou à l’accès propriétaire. Le test navigateur de non-régression utilise des descriptions françaises distinctes des actions anglaises pour vérifier que le moteur classe depuis la bonne source et affiche les actions avec les données du roster personnel. Le workflow Playwright Chromium/WebKit est déclenché par la PR; les exécutables navigateur ne sont pas installés dans l’environnement local de cette session.


### Correction de classification et déploiement — 7 décembre 2026

- La PR technique #239, « fix(maddoxx): classify event actions from English source », a été fusionnée dans `main` au commit `bf93b2d830fb6e6847e37bb3ae9eded134b29ab3`. Ce commit constitue la nouvelle tête `main` et le SHA exact déployé.
- Le workflow contrôlé #19 a réussi : [run 47879777008](https://github.com/Keryas777/losp-roster-service/actions/runs/47879777008). Il a vérifié le SHA exact, les flags, le binding et la migration du Durable Object, le calendrier des crons ainsi que les bindings R2 et de service.
- Cloudflare confirme le déploiement actif `95c84c3b-eec2-42d9-8995-19d8a83e86a7`, version Worker `d6e59771-e631-4e84-9d52-9696cc9220ce`, à 100 % du trafic. La version active précédente était `6f4269b7-8bcb-4fea-9749-945d6cbe1868`.
- GitHub Actions « Event planner tests » #133 réussit. La suite mobile #144 réussit en Chromium, avec le parcours d’objectifs et d’observations de ressources. L’essai WebKit initial a été annulé pendant l’installation de ses dépendances, avant les assertions; la relance du seul job WebKit a terminé avec succès (run #144, tentative 2). Chromium et WebKit passent donc tous deux sur ce commit.
- Les suites ciblées locales passent (85/85 après la correction des observations de ressources) et `git diff --check` réussit. La suite Worker complète reste à 953/972 contre 952/971 sur la base `main`; les 19 tests en échec sont les mêmes par nom que sur `main` et n’appartiennent pas au diff Maddoxx.
- La PR #739 de `Keryas777/msf` reste ouverte et en brouillon. Les protections owner-only du planificateur et les collectes historiques ne sont pas modifiées. Aucun appel Scopely personnel, aucune nouvelle collecte, aucun scope, consentement, session capitaine ou cron n’a été modifié dans cette correction.


### Seconde validation réelle après PR #239 — 7 décembre 2026, 22 h 16–22 h 17

Sur iPhone, dans « Séquence de défi », le score reste à 1 559 000 points (palier 48). La projection gratuite est passée de 1 559 000 à 1 567 000 points (+8 000); le reste projeté est de 33 000 points et l’horizon affiché de trois jours. Le moteur identifie 200 000 points de potentiel d’amélioration de personnages. Actions reconnues : connexion quotidienne, 12 000/20 000 points et quatre actions restantes; jouer avec Hawkeye (Robot), 13 000/13 000, terminé; combattre en choc avec Hawkeye (Robot) à 7 étoiles jaunes. Cette observation confirme le gain fonctionnel en production. À traiter : cohérence des quatre connexions restantes avec les réinitialisations et la fin d’événement; ne pas assimiler progression inconnue à zéro action.

« Briseur de volontés - Plan de bataille du mois 2 » montre plusieurs séries au même titre, progression inconnue, actions Vision/Crossbones dont la faisabilité reste indéterminée, et une présentation trop comprimée sur iPhone. Les prochains correctifs doivent conserver la distinction entre événement, poste parent et séries, éviter le double comptage des contributions, et afficher une quantité inconnue comme inconnue. La feuille de route poursuit la comparaison avec Maddoxx original pour les horaires quotidiens, récompenses, projections, coûts d’amélioration, ressources et recommandations. Aucun mécanisme OAuth ou de récupération directe du roster n’est à modifier.


### Projection des actions et présentation mobile — PR #240 — 7 décembre 2026

La PR #240 a été fusionnée par squash dans `main` au commit `d66a4099ab693574529fb4f76668158046713152`; `main` avant fusion était `ce00b1328114e07952587446545e2b6ff081c355`.

- Les connexions quotidiennes sont projetées à partir des vraies limites de réinitialisation à minuit dans le fuseau local du navigateur, avec gestion des changements d’heure et exclusion d’une réinitialisation à l’instant ou après l’expiration. Le statut de la connexion du jour reste inconnu; les fenêtres de réinitialisation disponibles sont comptées indépendamment du nombre d’actions restant.
- Les objectifs dont le compteur manque gardent une progression et un nombre d’actions inconnus. Un objectif déjà achevé reste marqué terminé même sans réinitialisation future.
- Le palier n’est plus déclaré atteignable sur la seule base d’améliorations théoriques du roster. Tant que leurs coûts ne sont pas établis, l’interface les présente comme potentiel théorique et n’invente pas un déficit de ressources.
- Les séries du poste de commandement conservent leur identité propre; titres identiques sont accompagnés de période et dates. Les boutons et les longues étiquettes de planification passent en disposition verticale et reviennent à la ligne sur petit écran.
- Accès propriétaire, OAuth, sessions, renouvellements, scopes, collectes et crons n’ont pas été modifiés.

Validation : 90/90 tests locaux ciblés et `git diff --check` réussis. GitHub Actions « Event planner tests » (run `47931343610`) et « Event planner mobile browsers » (run `47931343674`) réussis; Chromium et WebKit ont parcouru l’interface à 320, 360, 390 et 430 px. Les tests owner-only et de sessions durables sont inclus et passent. Le workflow Worker OAuth sur le commit de fusion (run `47931927940`) conserve les mêmes 19 tests en échec que sa référence antérieure (`47931343603`): comparaison exacte des intitulés, aucun échec nouveau; aucun fichier OAuth n’est dans le diff Maddoxx.

Déploiement contrôlé depuis `main`, commit exact `d66a4099ab693574529fb4f76668158046713152) : workflow « Controlled Cloudflare Worker deploy » run #20 (`47932623393`) réussi. La vérification pré-déploiement a validé le commit, les flags, les bindings DO/R2/service, la migration et les crons; Wrangler a confirmé les 53 assets et les bindings de production. Cloudflare confirme la version Worker #278 `852593b1-e715-4eaa-9529-eb0eb59f6b5d`, déploiement `fd3018d7-1af2-4ea4-b833-9d702103da87`, à 100 %. Les sessions capitaines, le R2 `losp-roster-sessions`, le coordinateur et le cache personnel d’événements sont présents; `EVENT_PLANNER_ENABLED=true`, `PERSONAL_EVENT_LAB_ENABLED=false`, et les flags de collecte restent actifs.

La PR #739 de `Keryas777/msf` reste ouverte en brouillon, SHA `105d355a2518200aa3e27caf3333e9f666a15f7c`. Une validation groupée sur iPhone reste nécessaire pour confirmer les libellés et l’absence de débordement réel sur les deux événements signalés; elle ne porte sur aucune nouvelle authentification ni collecte. Les coûts d’amélioration restent à établir avant de pouvoir présenter des recommandations d’upgrade faisables.


### Progression des séries et leviers communs — PR technique suivante

Le résumé des séries de poste de commandement lit maintenant `objective.progress` dans l’événement joueur : points personnels, palier réclamé, paliers à réclamer et prochain palier fourni. Les compteurs plafonnés restent un indicateur séparé; un score de série connu ne transforme pas un compteur inconnu en zéro ou en tâche terminée. La progression d’une série est explicitement séparée du poste parent et n’est pas additionnée à celui-ci.

Le planificateur compare aussi localement les leviers de personnage entre les événements actifs dont les données sont déjà chargées. Une recommandation commune indique le gain potentiel par événement et le total potentiel, sans requête supplémentaire ni conservation de données. Les séries du poste de commandement et le poste parent sont exclus de cette agrégation pour éviter les recouvrements. Le coût reste inconnu et aucune recommandation n’est présentée comme abordable ou faisable avant que les coûts officiels et les stocks nécessaires soient établis.

La correction ne change ni les scopes, ni le parcours OAuth, ni la collecte, ni le stockage R2, ni le calendrier, ni la restriction propriétaire. Tests locaux : 196/196 suites Worker et moteur Maddoxx; 33/33 tests ciblés de progression, planification et leviers communs; `git diff --check` propre. Le test navigateur local nécessite les binaires Playwright absents de cet environnement et sera exécuté par les workflows Chromium/WebKit de la PR avant publication.

### Coûts d’équipement et faisabilité locale — PR technique en cours

Le planificateur lit désormais, via la route existante réservée au propriétaire, les coûts de paliers d’équipement déjà présents dans l’archive officielle `game-archive/v1` de R2. Pour chaque personnage ciblé, le Worker vérifie le pointeur, le reçu V2, l’âge (30 jours maximum), l’objet et son SHA-256, puis additionne les six emplacements des paliers concernés. Les réponses incomplètes, expirées, incohérentes ou absentes restent « inconnues »; elles ne deviennent jamais des coûts nuls.

Le navigateur affiche ces composants dans la fiche d’événement et dans le plan, et compare uniquement les quantités déjà présentes dans l’inventaire personnel chargé. Un composant absent de cet inventaire reste inconnu; le planificateur ne conclut à une pénurie que pour les quantités explicitement connues. Les résultats restent en mémoire pendant la page, sans nouvelle conservation personnelle. La lecture ne fait aucun appel Scopely, aucune écriture R2 et ne demande aucun scope OAuth supplémentaire. Les autres familles d’amélioration ne sont pas encore chiffrées et restent clairement inconnues.

Validation locale avant PR : 203/203 suites Worker et moteur Maddoxx ciblées passent, y compris les contrôles de reçu, d’intégrité, de fraîcheur, de session propriétaire et d’absence d’appel Scopely. Le navigateur Playwright local ne dispose pas du binaire WebKit; la validation Chromium/WebKit est confiée aux workflows GitHub de la PR. La PR #739 reste en brouillon et l’accès Maddoxx reste propriétaire uniquement.


### Validation navigateur et comparaison finale — PR #242 — 8 décembre 2026

La projection de palier exploite maintenant les leviers réellement retenus par le plan. Pour les améliorations d’équipement, elle cumule les composants connus et les compare aux seules quantités présentes dans l’inventaire chargé. Elle affiche séparément les quantités connues insuffisantes et les composants dont le stock est inconnu; elle ne marque pas le palier atteignable lorsque le score ou les ressources restent incertains. Les identifiants de composants restent masqués dans la fiche et le plan.

- Head validé avant cette mise à jour documentaire : `da633bf1392af5d1cd0c9f3a6320d381a1d18aea`.
- GitHub Actions « Event planner tests » #169 : réussite.
- GitHub Actions « Event planner mobile browsers » #179 : Chromium et WebKit réussis. Les quatre onglets et les scénarios de coût/stock ont été vérifiés; les tests contrôlent l’absence de débordement horizontal à 320, 360, 390 et 430 px.
- La suite générale « Worker OAuth tests » #966 échoue sur 19 tests. Comparaison des noms d’échec avec le run de référence #952 sur le main de base `d90529c4e19445d55dd2af458679b6f9f5c4d9c0` : 19/19 identiques, aucun nouvel échec. Aucun code OAuth n’est modifié par #242.
- Les tests de navigateur utilisent des données simulées pour les coûts et stocks; aucune session personnelle ni requête Scopely n’est utilisée.
- La route reste derrière les contrôles d’accès existants. Aucun scope, consentement, stockage personnel, cron ou collecte ne change. La PR #739 demeure en brouillon.


### Faisabilité des coûts d’équipement avec stock temporaire — PR #243 — 8 décembre 2026

Le propriétaire peut maintenant saisir dans le planificateur une quantité de composant d’équipement lorsque l’inventaire synchronisé n’en fournit pas. Le moteur distingue les valeurs synchronisées, les valeurs saisies pour cette ouverture et les valeurs toujours inconnues. Les coûts vérifiés sont comparés au stock explicite; les manques restent visibles et la faisabilité ne devient positive que lorsque chaque quantité requise est connue. Les valeurs synchronisées gardent la priorité.

Les quantités saisies sont uniquement en mémoire dans l’onglet. Elles ne sont ni sauvegardées dans localStorage, ni envoyées à un service, ni écrites dans R2; elles sont effacées au changement de compte. Un composant absent reste inconnu jusqu’à saisie. Les identifiants techniques ne sont pas affichés; les matériaux sans libellé ont un nom de secours stable pendant l’analyse.

- PR #243 fusionnée dans main : `e87a7007d0393865aace9de6a26979f859d6bc92`.
- Event planner tests #175 / run `47957079228` : réussite.
- Event planner mobile browsers #185 / run `47957079191` : Chromium et WebKit réussis.
- Worker OAuth tests #973 / run `47957079295` : 19 échecs, mêmes 19 intitulés que le run précédent #972 / `47956695199`; aucun fichier OAuth n’est modifié.
- Cloudflare Worker `losp-roster-service` : version #283 `2dde89cb-04da-4cdb-9cc9-48557cae92b4`, déploiement `498c62f9-6ff9-442d-b791-39fb3b317b43`, 100 % du trafic.
- Comparaison avec la version #282 : 33/33 bindings identiques, migration et routage d’assets inchangés; `EVENT_PLANNER_ENABLED=true`, `PERSONAL_EVENT_LAB_ENABLED=false`, sessions capitaines activées. Le code de l’accès propriétaire et les mécanismes historiques ne sont pas modifiés.
- La PR #739 reste ouverte en brouillon.

Cette passe ne fait aucun nouvel appel Scopely, ne change aucun scope, consentement, cache personnel, collecte ou cron. La validation CI utilise des inventaires et coûts synthétiques; la vérification réelle des composants proposés reste regroupée avec la prochaine validation fonctionnelle du propriétaire.


### Préférences des recommandations partagées — PR #244 — 9 décembre 2026

Le planificateur permet de classer les améliorations communes aux événements actifs selon les points cumulés, les points par palier d’équipement ou le nombre de paliers à améliorer. Le choix reste dans le réglage local déjà cloisonné par namespace de session. Les gains projetés et les données de roster ne changent pas selon ce tri.

- PR #244 fusionnée dans `main` : `3a991116875e9e68f366e26fa8fe05ae4688d58d`; `main` avant fusion : `5e14ceeb286e0ecba250ed3d0d0bd795db443dcf`.
- Event planner tests #176 / run `48319073164` : réussite.
- Event planner mobile browsers #186 / run `48319072785` : Chromium et WebKit réussis.
- Worker OAuth tests #977 / run `48319610368` : 19 échecs. Les mêmes 19 tests échouaient sur la référence #975 / `47958108768`; aucune modification OAuth.
- Workflow contrôlé #22 / run `48320366306` : réussite sur le SHA exact.
- Cloudflare : version #286 `fb35950c-7603-4c5d-91ef-0fe69eae6702`, déploiement `ec4ed44a-f699-4dec-8255-464e4aac6dcd`, 100 % du trafic.

### Faisabilité des améliorations partagées — PR #245 — 9 décembre 2026

Le tri personnalisé propose maintenant « Améliorations faisables d’abord ». Une amélioration d’équipement est classée faisable uniquement quand son coût officiel archivé est complet et que chaque quantité requise est connue dans l’inventaire synchronisé ou la saisie temporaire. Les composants insuffisants sont marqués manquants; un coût, un stock ou une famille d’amélioration non documentés restent inconnus. Le classement ne change ni les gains, ni la projection, ni les conditions d’accès.

La préférence utilise la clé locale existante, séparée par namespace de session. Les saisies d’équipement restent en mémoire uniquement. Aucun nouvel appel Scopely, scope, stockage serveur ou changement d’accès n’a été ajouté.

- PR #245 fusionnée dans `main` : `24ad74ee775dd530b4d3f4701549a11aeeae9965`.
- Tests locaux ciblés : 74/74; syntaxe JavaScript et `git diff --check` propres.
- Event planner tests #179 / run `48321641598` : réussite.
- Event planner mobile browsers #189 / run `48321641567` : Chromium et WebKit réussis.
- Worker OAuth tests #980 / run `48321641689` : 19 échecs, mêmes intitulés que la référence #975 / `47958108768`; aucun nouvel échec ni changement OAuth.
- Workflow contrôlé #23 / run `48322132299` : réussite sur le SHA exact.
- Cloudflare : version #288 `ebb2a7aa-c95b-493c-a550-bfbd98d6c202`, déploiement `125acfa0-c4ea-4923-9ea3-8d7bfc2c17b2`, 100 % du trafic.
- La PR #739 de `Keryas777/msf` reste ouverte en brouillon à `105d355a2518200aa3e27caf3333e9f666a15f7c`; le planificateur reste réservé au propriétaire.

Prochaine validation groupée sur iPhone : confirmer le sélecteur « Améliorations faisables d’abord », que le coût/stock des leviers réels de « Séquence de défi » est correctement classé, et que les choix de tri restent après rechargement. Les options non-équipement et les stocks absents doivent rester explicitement inconnus. Cette validation ne demande ni authentification, ni nouvelle collecte.

### Parité des fiches événement et des séries — PR #246 — 11 décembre 2026

La comparaison de l’interface et des services de l’archive Maddoxx du 25 novembre a mené à la réintégration des détails à la demande, des filtres de période, des regroupements de calendrier et de l’analyse des séries du poste de commandement déjà décrits dans la PR #246. Une vérification supplémentaire des composants d’événement a révélé des informations encore absentes des fiches LoSP; elles sont maintenant affichées sans modifier les calculs existants.

- La fiche restaure les descriptions, les informations de fenêtre contextuelle, les lieux et l’indication de récompenses réclamables. Les balises de couleur du jeu sont retirées de l’affichage.
- Les événements ordinaires conservent leurs données imbriquées de campagne, Blitz, tour et jalon sans analyse. Les sous-événements de campagne restent attachés aux identifiants de campagne de la source publique.
- Les jalons analysables affichent le palier visé, le rang, la progression par action et les sources de points sans plafond. La progression et les réclamations restent explicites; une valeur absente n’est jamais présentée comme zéro.
- Le titre de la fiche donne le temps restant ou le temps écoulé et les dates de l’événement.
- Le test navigateur ouvre explicitement les volets repliés et vérifie ces champs sur les mêmes fixtures dans Chromium et WebKit.

Validation au SHA code/test `d31a0b4c785e72c2d3707b7be4d436341bf733a3` :

- Tests ciblés locaux : 78/78; syntaxe JavaScript et `git diff --check` réussis.
- Suite de tests de l’archive originale du 25 novembre : 29/29 réussis.
- GitHub Actions « Event planner tests » run `48896795763` : réussite.
- GitHub Actions « Event planner mobile browsers » run `48896795913` : Chromium et WebKit réussis; le parcours vérifie l’interface à 320, 360, 390 et 430 px.
- Comparaisons différentielles à entrées identiques : analyse et planification de mission, champs connus du poste de commandement et regroupements de calendrier conformes aux services originaux. Les compteurs et récompenses manquants demeurent inconnus, contrairement à certaines valeurs par défaut de l’implémentation originale.
- « Worker OAuth tests » run `48896795718` échoue encore sur les 19 cas déjà comparés à la référence `main`; aucun fichier OAuth ou service d’authentification ne fait partie de cette PR.

Base de la PR : `main` `73ce3dd3807e05dd78584cbb5728efbf655b6883`. Les archives vérifiées restent privées et n’ont pas été copiées dans le dépôt. La PR #246 reste ouverte et en brouillon. La PR #739 de `Keryas777/msf` reste également en brouillon. Aucun merge ni déploiement n’a été réalisé dans cette passe.

### Barre de progression du poste dans le calendrier — suite PR #246 — 11 décembre 2026

La comparaison des résumés de carte avec Maddoxx a révélé que le Worker vanilla avait repris le balisage de la barre de progression, mais pas ses styles visibles de l’interface d’origine. La carte affiche maintenant la progression vers le prochain palier uniquement lorsque le score et le seuil du palier sont connus. Un score ou un seuil manquant n’affiche pas de barre estimée.

- Le style local donne à l’indicateur une largeur, une hauteur et un contraste visibles sur mobile.
- Le test navigateur vérifie la présence sur une fiche profonde, puis l’exposition par rôle accessible lorsque la liste est visible.
- Tests locaux ciblés : 78/78; syntaxe et `git diff --check` réussis.
- Validation sur le SHA `c2470e44a583279dc511e5be326dacf582284322` : « Event planner tests » run `48899000444` et navigateurs mobiles Chromium/WebKit run `48899000487` réussis.

Cette correction reste dans la PR #246 en brouillon. Aucun déploiement n’a été réalisé.

### Publication vérifiée du jalon #246 et pilotage de parité — 12 décembre 2026

La PR #246 a été fusionnée dans `main` au commit `b9b33589d97c32c509e9e47ca8cb30f09c23644b`. Le workflow contrôlé existant « Controlled Cloudflare Worker deploy » a été déclenché explicitement pour ce SHA : run #24 (`48980799011`), réussite. Cloudflare confirme le Worker `losp-roster-service` version #291 (`ae9373fe-e8db-486e-849d-df14f035289f`), déploiement `cdd32e5d-bf0a-4111-ab2e-0ee26addc29a`, avec 100 % du trafic sur cette version.

Les contrôles ont confirmé le SHA source, la configuration et le téléversement des 55 assets. Les composants de planification du poste de commandement sont présents dans le Worker publié. Les bindings R2 et Durable Objects, les quatre crons et les flags existants ont été conservés; le contrôle propriétaire et la protection des sessions restent actifs. Aucun jeton ni secret n’est consigné ici. La PR #739 de `Keryas777/msf` reste en brouillon. Les 19 échecs OAuth historiques restent hors périmètre et sont comparés à leur référence connue.

#### Matrice de parité

Les statuts distinguent la présence de code d’une équivalence réellement vérifiée. « Partielle » indique qu’un écart d’affichage ou des cas limites restent à traiter; ce n’est pas une déclaration de parité acquise.

| Fonction Maddoxx (référence originale) | Implémentation LoSP | État au 13 décembre | Tests comparatifs disponibles | Différence justifiée / travaux restants |
|---|---|---|---|---|
| Catalogue des événements, filtres temporels et regroupements (`frontend/src/pages/EventsPage.jsx`, `frontend/src/services/eventDisplay.js`) | `public/event-planner/app.js`, `lib/calendar.js` | Intégré; bord-cases encore à auditer | Tests calendrier; parcours Chromium et WebKit de PR #246 | Texte et dates sont localisés côté affichage; confirmer les événements ordinaires et séries sur données identiques. |
| Chargement à la demande des fiches et détails d’événements ordinaires (services d’événement, `EventsPage.jsx`) | Détails Worker à la sélection; rendu Blitz, campagne, tour et jalon dans `app.js` | Partiel | Fixtures navigateur de PR #246, événements ordinaires et réponses imbriquées | Corriger les clés techniques visibles; continuer à vérifier les formes imbriquées et les récompenses. |
| Objectifs de jalons, conditions et progression (`backend/services/event-analysis.service.js`, `MilestoneAnalysis.jsx`) | `lib/event-analysis.js`, `lib/combat-plan.js`, panneau Objectifs | Partiel | Tests originaux 29/29 et LoSP ciblés 78/78 rapportés pour le jalon #246 | Garder chaque objectif non interprété visible avec son motif; étendre l’analyse seulement à partir de règles ou données attestées. |
| Poste de commandement : séries, combats faisables, prérequis, objectifs inconnus et récompenses (`command-center.service.js`, `command-center-plan.service.js`, `CommandCenter.jsx`) | `lib/command-center.js`, `lib/combat-plan.js`, rendu de carte et de fiche | Intégré, affichage à parfaire | Tests de services et navigateur de PR #246; contrôles Chromium/WebKit à 320–430 px | Vérifier les libellés de personnage et de récompense sans transformer des valeurs inconnues en zéros. |
| Noms français et portraits (`event-analysis.service.js` via cache statique Maddoxx) | `characterNameFr`; noms anglais d’analyse depuis les pages archivées `/game/v1/characters`, nom français de repli depuis le catalogue français | Partiel, source française officielle réutilisée | Tests API de pagination et intégrité des reçus; fixture navigateur Absorbing Man sans `nameFr`/`nameEn` | `nameKey` n’est utilisé qu’en affichage français et seulement s’il diffère de l’ID; l’anglais d’analyse ne reprend jamais ce champ. Contrôles Chromium/WebKit CI à venir. |
| Récompenses de lignes et de paliers (`CombatPlan.jsx`, `EventsPage.jsx`) | `renderCommandCenterReward`, `rewardListRows`, catalogue des ressources | Partiel | Tests de plan et fixtures de récompenses du poste | Maddoxx utilise déjà `name`, puis l’ID si absent. Compléter uniquement depuis un catalogue vérifié et garder un dernier recours explicite. |
| Recommandations de personnages et leviers (`event-analysis.service.js`, `EventPlan.jsx`, `LeverCard`) | `shared-upgrades.js`, recommandations partagées et leviers d’analyse | Comparaison des coûts officiels et stocks mutualisée sur plusieurs événements, publiée par PR #250 / Worker v299; optimisation XP N1–N4 avec routes au coût d’or minimal et au plus faible surplus dans la PR #253 | Tests ciblés; PR #253 : Event planner tests #231 et Chromium/WebKit #242 réussis | Les capacités ont des variantes distinctes; les bornes XP, étoiles partielles, prérequis manquants et ISO classe seule ne sont pas déclarés intégralement faisables. |
| Stock personnel et plan par événement (`inventory.service.js`, `useEventStock.js`, `EventPlan.jsx`) | Inventaire Scopely direct, stock local déclaré, plan avec valeurs connues | Intégré avec adaptation de sécurité | Tests d’isolation, inventaire et projections du Worker; validation roster réelle antérieure (390 personnages) | Le roster et l’inventaire personnels ne sont pas ajoutés à un nouveau stockage serveur par ce jalon. Les quantités absentes restent inconnues. |
| Coûts d’équipement et faisabilité de leviers | Recettes complètes `/game/v1/characters/{id}`; coûts ISO de classe par rang | Partiel; plafond artificiel à 20 retiré; pièces installées non observables dans le roster | Tests de recettes au-delà de 20, données manquantes, intégrité R2 et faisabilité partagée | Une recette complète peut être calculée seulement si les six pièces sont archivées. Un déficit face à la recette complète reste inconnu tant que les pièces déjà posées ne sont pas fournies. |
| Modules d’entraînement, or, composants, capacités et ISO-8 | Inventaire personnel reçu; tables officielles d’XP, étoiles, capacités et ISO-8 archivées | XP/or/modules, étoiles jaunes (or exact + intervalle de fragments), coûts de capacités et matrice ISO de référence intégrés par PR #249; comparaison multi-événements #250; combinaisons XP N1–N4 et routes selon le stock connu en PR #253 | Tests coûts #220; Event planner tests #231; Chromium/WebKit #242; tests de calcul et de stock | Aucun coût, composant, état installé ou stock absent ne doit être extrapolé. Les fragments, niveaux de matrice équipés, cristaux/fusions et limites de niveau joueur restent inconnus lorsqu’ils ne sont pas fournis. |
| Répartition multi-événements et agenda « Aujourd’hui » (étapes 4–5 de `MSF-section7-planificateur.md`) | Aucun module complet à ce jour | Absent de l’original; développement LoSP à venir | Aucun comparateur fonctionnel établi | Définir les contrats à partir des besoins réels; optimisation et gains restent inconnus tant que les coûts/progressions le sont. |
| Calibrage des gains et personnalisation locale des recommandations | Priorité de recommandation et préférences dans le planificateur | Partiel; préférences conservées localement | Tests unitaires et navigateur existants pour le tri local | Synchronisation interappareil reportée : ne pas modifier le stockage des préférences et ne pas créer de stockage serveur de données personnelles. Une identité stable, vérifiée et indépendante du rang sera nécessaire plus tard. |
| Lisibilité mobile et navigation | HTML/CSS vanilla, libellés français `gearTier`/`level`, recommandations en grille adaptative | Intégrée dans l’interface mobile; évaluation multi-ressources en PR #250 | GitHub Actions « Event planner tests » #220 et navigateurs mobiles #230 (Chromium/WebKit) réussis sur le head #250 | Le test réel iPhone reste groupé après plusieurs améliorations visibles. Les filtres et préférences locales sont conservés. |

La matrice pilote les corrections et les développements; elle n’est pas un chantier documentaire autonome. Les références Maddoxx sont consultées dans l’archive du 25 novembre (SHA-256 `39664f61c9cb22fe19786da96287c1e530267eb25229c24a94c78f7f8f423e84`), qui reste privée et n’est pas publiée dans GitHub.

#### Décision sur la synchronisation interappareil

Le stockage et les clés locales existantes des préférences sont conservés sans changement. La synchronisation interappareil est reportée : une empreinte de session n’établit pas une identité commune entre appareils, et ce besoin secondaire ne justifie pas une nouvelle enquête OAuth. Aucun nouveau stockage serveur de roster personnel, d’inventaire individuel ou d’historique individuel n’est autorisé. Cette décision ne bloque pas la parité d’affichage ni les développements LoSP.

#### Divergences d’affichage à traiter avant de déclarer la parité

- Les fiches qui retombent sur le rendu générique peuvent exposer des clés comme `gearTier` ou `level`; comparer chaque champ concerné au composant Maddoxx correspondant et localiser le libellé visible sans masquer la donnée utile.
- Le nom français doit utiliser une source française vérifiée; si elle manque, afficher un état indisponible plutôt que de présenter un ID ou une traduction supposée comme un nom confirmé.
- Pour une récompense sans nom français, rechercher d’abord une traduction existante dans les catalogues attestés. Maddoxx lui-même utilise l’ID lorsqu’aucun nom n’est fourni; le portage ne doit pas prétendre avoir une traduction qu’il ne possède pas.
- Les objectifs non analysés doivent rester repérables dans les fiches et le poste de commandement avec leur motif. Les cas non compris ne sont ni ignorés ni comptés.
- Les recommandations doivent rester lisibles sur petits écrans; conserver les détails repliables et la densité vérifiée dans l’original.

Les premières suites de la feuille de route LoSP après ces vérifications portent sur les coûts connus, les modules d’entraînement et l’or, puis les composants d’équipement, capacités et ISO-8, enfin la faisabilité selon le stock disponible. Les fonctions propres à LoSP (optimisation partagée, agenda multi-événements et calibrage) viendront ensuite. Les données manquantes restent marquées comme telles.

### Noms d’analyse et coûts ISO-8 vérifiés — 12 décembre 2026

- Les noms anglais proviennent des pages paginées du catalogue public déjà reçu dans l’archive R2. Chaque page doit passer la vérification du reçu, du hash, de la pagination, de l’unicité des IDs et de la complétude avant que le catalogue soit renvoyé. Cette lecture passe par l’API protégée propriétaire, ne requiert pas de session OAuth joueur et n’appelle pas Scopely.
- Pour l’affichage français, le catalogue local français conserve la priorité; `nameKey` sert de repli uniquement s’il diffère de l’ID. Il ne sert jamais de nom anglais pour analyser un objectif. Si aucun nom fiable n’est disponible, l’interface garde un libellé indisponible.
- Les recettes de classe ISO sont lues depuis l’objet public archivé vérifié et cumulées par classe et par rang. Elles ne couvrent pas les cristaux, la matrice, les fusions ni les prérequis; leur présence dans l’inventaire ne suffit donc jamais à déclarer l’amélioration ISO entière faisable. Un stock absent demeure inconnu.
- Les libellés techniques des améliorations `gearTier` et `level` sont traduits dans la vue française. Les objectifs non reconnus restent visibles avec leur description source. Les références techniques d’une récompense non traduite restent repliées sous « Référence technique », conformément à l’approche du composant Maddoxx qui montre `name` puis l’ID disponible.
- Validation locale du jalon précédent : 119 tests unitaires/API réussis, `node --check` et `git diff --check` réussis. Chromium et WebKit sont indisponibles dans cet environnement; les workflows navigateur GitHub restent à vérifier sur la tête sauvegardée.

### Déploiement #247 et qualification des coûts — 12 décembre 2026

La publication de la parité #247 est vérifiée : PR fusionnée au commit `0efd7716f174b98e709c63438dffa27afba49ce8`; workflow contrôlé « Controlled Cloudflare Worker deploy » run #25 (`49001342071`) réussi sur ce SHA. Cloudflare confirme `losp-roster-service` version #293 (`51940367-21a2-4946-8ecf-8bf269a1f5cc`), déploiement `20d13a8a-fcd9-49af-95c4-83484915abb2`, stratégie progressive et 100 % du trafic sur la version. Les bindings R2 et Durable Objects, les quatre crons et les flags contrôlés ont été conservés. Le compte propriétaire garde les droits admin/push; la PR #739 de `Keryas777/msf` reste ouverte en brouillon.

L’application Maddoxx originale ne contient pas le moteur de coûts LoSP; les familles et statuts ci-dessous pilotent ce développement spécifique. Les recettes restent séparées par nature et les dépenses de types différents ne sont jamais ramenées à un coût global unique.

| Famille | Source et données vérifiées | État du calcul LoSP | Limite constatée / suite |
|---|---|---|---|
| Niveau du personnage et XP | `characterLevelTotalXp` archivé (112 seuils) et `characterXpCosts` (4 conversions) | Intervalle XP possible conservé; recherche combinatoire N1–N4 au surplus minimal et au coût d’or minimal; route couverte calculée côté client uniquement avec quantités explicites (PR #253) | Le roster n’expose pas l’XP partielle. Le coût est une borne haute. La couverture des ressources ne garantit pas que le plafond du compte autorise le niveau cible; un stock insuffisant ne prouve pas l’impossibilité. |
| Or et modules d’entraînement | Or `SC` et modules dans `characterXpCosts`; `ItemCost.quantity` a une valeur par défaut officielle de 1 | Les ressources restent séparées; le plan affiche la route de coût d’or minimal et les alternatives distinctes selon le stock connu | Une quantité personnelle absente reste inconnue. Si les coûts officiels sont ambigus ou dépassent la borne de recherche, le moteur conserve l’estimation haute ou l’état inconnu. |
| Étoiles jaunes | `yellowStarTotalShards`, `yellowStarTotalCosts`, `CharacterInfo.starItems[0]`, inventaire `SHARD` | Coût exact en or; fragments exacts seulement si l’ID officiel du personnage et une quantité explicite sont disponibles; sinon intervalle vérifié et faisabilité inconnue | La réponse `SHARD` est strictement éphémère. Un identifiant ou une quantité absents restent inconnus; les sources personnage de la fiche et du catalogue, si toutes deux présentes, doivent correspondre. |
| Étoiles rouges | `activeRed` dans le roster | Coûts non disponibles dans les douze `upgradeData` documentés | Pas de coût ni de projection de faisabilité tant qu’une source officielle vérifiable n’est pas trouvée. |
| Diamants | Aucun champ de coût identifié dans l’API examinée ou la projection roster | Inconnu | Pas de valeur ni de progression supposée. |
| Capacités | `abilityLevelRequirements` et `abilityUpgradeCosts` archivés par type `basic/special/ultimate/passive`; rangs et niveau personnage présents dans le roster | Coûts exacts par aptitude et prérequis de niveau vérifiés; affichage intégré | Les aptitudes restent indépendantes; aucune addition entre capacités ni faisabilité lorsque le prérequis ou le stock est inconnu. |
| Équipement | `/game/v1/characters/{id}` avec `gearTiers=full` et `pieceFlatCost=full`; `CharacterInstance.gearSlots` et `GearSlot.level` du roster/catalogue | Coût exact lorsque les six emplacements sont connus; prérequis de niveau vérifiés par pièce; sinon borne haute | OpenAPI définit les emplacements d’un `GearTier` comme ceux qui permettent d’avancer au palier suivant. G20→G21 consomme donc les pièces de G20; l’absence de `slots` dans G21 est normale. Si un seuil de niveau ou le niveau personnel manque, la faisabilité reste inconnue. Échantillon de huit personnages : Captain America, Iron Man, Spider-Man, Wolverine, Loki, Luke Cage, Black Widow, Thor. |
| ISO-8 — classe de combat | `iso8AbilityUpgradeCosts`: cinq classes, coûts par rang | Calcul exact des ions de classe intégré; affiché comme coût partiel, jamais comme faisabilité ISO complète | Cristaux, matrice et prérequis sont des familles séparées. Même si les ions de classe sont couverts, l’amélioration ISO entière reste inconnue. |
| ISO-8 — cristaux et cinq caractéristiques | Définitions `iso8Abilities` présentes pour les classes; inventaire peut contenir des cristaux | Coûts par personnage/statistique non qualifiés | Les cinq caractéristiques vie, dégâts, armure, focalisation et résistance, les cristaux installés et leur association à chaque personnage ne sont pas suffisamment décrits par la projection roster actuelle. |
| ISO-8 — matrice, paliers et niveaux | `iso8MatrixLevelRequirements` et `iso8MatrixUpgradeCosts`, niveaux 1–4 archivés | Coût de référence cumulé exact et prérequis de niveau intégrés | Le roster ne transmet pas le rang de matrice installé; le coût restant et sa faisabilité sont inconnus. |
| ISO-8 — fusion et ions | `iso8FuseCosts` : cinq attributs par classe; réponse complète refusée en HTTP 472 | Partiel : un unique repli `itemFormat=id` est ajouté au collecteur différentiel par la PR #251; aucune réponse réduite réelle n’est encore qualifiée | Deux tests couvrent la réussite archivée sans altération de structure et le refus 472 du repli; contrôle du reçu/hash requis à la prochaine collecte | Ne calculer aucun coût de fusion avant d’avoir une réponse Scopely réelle, lue depuis R2 après vérification de son reçu, chemin, âge et hash. |
| Inventaire | Réponses personnelles présentes à la demande; catalogue de ressources français | Comparaison possible uniquement pour les quantités explicitement reçues | Aucun nouvel historique ou inventaire personnel serveur n’est ajouté. Une absence n’équivaut pas à zéro. |

#### Correction de portée du moteur dans la PR de coûts

- La requête officielle demande déjà `gearTiers=full` et `pieceFlatCost=full`; le plafond à 20 était une restriction locale. Les pièces de G20 alimentent le coût de G21 selon la définition OpenAPI des `GearTier.slots`. Les six booléens `gearSlots` sont transmis uniquement avec la requête de calcul en mémoire et permettent de retirer les pièces équipées du palier courant. Aucun état de roster n’est ajouté à R2 ou à une persistance durable.
- Les coûts ISO renvoient la portée `combat-class-only`. L’interface l’intitule « Coût de classe ISO-8 » et affiche séparément les catégories de coût encore inconnues. Le tri partagé et les étapes de palier ne marquent jamais une amélioration ISO entière faisable sur la seule base des ions de classe.
- Les recettes d’équipement manquent d’état installé si `gearSlots` est absent : le coût est alors une borne haute. Si la borne n’est pas couverte, le déficit et l’impossibilité restent inconnus. Quand les six drapeaux sont reçus, seules les pièces non équipées du palier courant et les recettes des paliers suivants sont comptées.
- Maddoxx n’a pas cette couche de calcul de coûts dans son application originale. Ces corrections sont LoSP-spécifiques; elles ne changent pas le statut de parité des modules originaux.

Jalon sauvegardé dans la PR #248, branche `work/maddoxx-cost-completeness-gear-iso`, SHA de code testé `d6ea38c4f8d9024c4fbfb81cdf4e45854bbf3d2f`, base `0efd7716f174b98e709c63438dffa27afba49ce8` :

- Tests planificateur locaux : 120/120; `node --check public/event-planner/app.js` et `git diff --check` propres.
- « Event planner tests » run `49004833935` (#214) : réussite.
- « Event planner mobile browsers » run `49004833989` (#224) : Chromium et WebKit réussis après correction du rendu des déficits de recette.
- « Worker OAuth tests » run `49004833928` (#1020) : 19 échecs. Les noms et les détails sont identiques à la référence du SHA #247, run `49001156365` (#1018); aucun fichier OAuth ne fait partie de la PR. Ce résultat n’est pas une régression du jalon.
- La PR #248 a été fusionnée au commit `d0194115fc57e5682b8c4c7c84eb95bf7c6cb2dd` puis publiée par le workflow contrôlé #26 sur la version Cloudflare `e9c75c7e-2d32-4319-8720-5f782b02dba3`; vérification indépendante : réussite, 100 % du trafic. L’accès propriétaire reste présent et la PR #739 de `Keryas777/msf` reste en brouillon.

### Intégration de plusieurs courbes officielles — PR #249 — 12 décembre 2026

La PR #249 a depuis été fusionnée et publiée. Les objets de l’archive R2 sont lus seulement après vérification du reçu, du chemin, des tailles, du hash et de l’âge. Le correctif accepte le run source immuable différent du run du contrôle différentiel récent; il ne relâche aucune vérification d’intégrité.

- XP : intervalle de XP restant dérivé des seuils officiels; coût maximal vérifié calculé en modules N1 et or `SC`, avec les deux ressources toujours séparées. Un stock couvrant la borne haute confirme la couverture des ressources; il ne confirme pas le plafond du joueur, dont le niveau n’est pas présent dans le roster exposé. Un stock inférieur ne prouve pas l’impossibilité.
- Capacités : `abilityUpgradeCosts` fournit le coût exact de l’aptitude et de chaque rang; `abilityLevelRequirements` vérifie le niveau du personnage. Les données de prérequis absentes ou non satisfaites bloquent toute conclusion de faisabilité.
- Étoiles jaunes : le coût officiel en or entre rangs est calculé séparément; le besoin de fragments reste l’intervalle vérifié de zéro au seuil différentiel, car le planificateur ne collecte pas encore le type personnel `SHARD`.
- Matrice ISO-8 : les coûts officiels et prérequis niveaux 1–4 sont intégrés comme référence complète. Le rang de matrice installé par personnage n’est pas fourni par la projection du roster; ce tableau ne prétend donc pas calculer le coût restant.
- Équipement : la documentation OpenAPI place les pièces nécessaires pour avancer au palier dans `GearTier.slots` de ce palier. Ainsi G20→G21 utilise les recettes de G20; l’absence de `slots` dans G21 a été retrouvée sur les huit fiches échantillonnées et correspond au palier terminal, non à une recette manquante pour G21. Les six booléens `gearSlots` et le niveau du personnage sont transmis uniquement en mémoire. Les pièces installées au palier courant sont retirées du coût; `GearSlot.level` contrôle le prérequis des pièces restantes. Un niveau ou seuil absent laisse le prérequis inconnu.
- Le champ officiel `ItemCost.quantity` ayant une valeur par défaut de 1, le moteur l’applique lorsqu’une quantité est omise dans les archives.
- `iso8FuseCosts` reste non vérifié dans R2 après un refus 472 du détail. Cette absence ne prouve pas l’absence de la famille dans le jeu. La documentation technique autorise le format réduit `itemFormat=id`; la cause de la réponse 472 ne sera considérée comme résolue qu’après réception d’une réponse officielle par ce format. La PR #251 ajoute une seule tentative de ce format dans l’archive différentielle existante. Toute intégration de coût attendra la vérification du reçu, du chemin, de l’âge et du hash de l’objet archivé.

### Tests et sauvegardes du jalon #249

- Tête GitHub de code validée : `154ae5963107775b93fd9fe8bc59c09778f57d11`; le dernier correctif transmet aussi le niveau du personnage et compare les seuils officiels `GearSlot.level`.
- Tests locaux exacts du planificateur : 223/223; `node --check public/event-planner/app.js` et `git diff --check` réussis.
- Workflow « Event planner tests » `49038187123` (#218) : réussite. « Event planner mobile browsers » `49038187154` (#228) : Chromium et WebKit réussis.
- « Worker OAuth tests » `49038187101` (#1025) échoue sur 19 tests. Le même ensemble de 19 intitulés échoue sur la référence du code déjà publié, `49004833928` (#1020); aucun fichier du planificateur automatique, du diagnostic R2 ou de l’administration concernés n’est modifié par cette PR. Ces résultats historiques ne sont pas une régression de ce jalon.
- À la validation de la PR #249, le dépôt conservait les droits `admin` du propriétaire; la PR #739 de `Keryas777/msf` reste ouverte et en brouillon.
- Aucun jeton, roster, inventaire, archive privée ou secret n’est commité. Le roster personnel et ses six drapeaux restent uniquement dans le traitement session-scopé déjà existant, sans écriture R2 ni préférence persistée.

Suite du jalon : faire passer le repli `itemFormat=id` par la prochaine collecte différentielle planifiée, vérifier le reçu et la structure, puis calculer la fusion ISO uniquement à partir d’un objet réellement archivé. Poursuivre l’optimisation multi-ressources avec les familles déjà vérifiées. Garder les étoiles rouges et diamants inconnus en l’absence d’une source vérifiée. La prochaine validation iPhone restera groupée autour de plusieurs fonctions visibles.

### Publication contrôlée #249 et comparaison multi-événements — 12 décembre 2026

- PR #249 a été fusionnée au commit `bf8256281414de43e00ce57df988c3da0feee9ce`. Le workflow existant « Controlled Cloudflare Worker deploy » run #27 (`49039250653`) a réussi après les vérifications exactes du commit et de la configuration.
- Cloudflare confirme le déploiement `2d18970c-e116-4d69-b140-c4034d90f8f2`, version Worker #297 (`127bba9d-a1dc-42cf-81cf-70d8c2ea1b18`) à 100 % du trafic. La version antérieure est #295. Les bindings et flags, le bucket `losp-roster-sessions`, la liaison service `LOSP_AUTH`, les trois Durable Objects et les quatre crons sont présents; aucune migration ni ressource personnelle n’a été ajoutée. Le compte propriétaire Cloudflare/GitHub est toujours `Keryas777` avec droits admin; PR #739 dans `Keryas777/msf` est toujours ouverte et brouillon.
- #249 alimente déjà le plan par événement avec les courbes officielles d’XP, étoiles jaunes, capacités et matrice ISO, sous leurs portées respectives. Les modules N1 et l’or restent des unités séparées; fragments jaunes inconnus, niveau joueur absent, rang installé de matrice non exposé et coûts ISO partiels empêchent une conclusion plus large.
- PR #250 (`work/maddoxx-shared-cost-feasibility`), head `07ee1d5242c82eb1e6b49d5e17cf29724896263f`, branche dédiée sur `main` `bf8256281414de43e00ce57df988c3da0feee9ce`, étend ces coûts à la recommandation mutualisée entre événements. Elle sépare les types de capacités, compare les vecteurs de matériaux par nature, distingue faisable, ressources couvertes avec incertitude restante, coût exact à réunir, prérequis bloquant et inconnu, et ne transforme pas le manque d’une borne haute ou d’un coût partiel en impossibilité.
- Tests locaux sur ce code : 210/210; tests dédiés aux recommandations partagées : 8/8; syntaxe et `git diff --check` propres. GitHub Actions #220 (`49040509705`) réussit les tests planificateur; #230 (`49040509859`) réussit Chromium et WebKit. Le workflow OAuth #1028 (`49040509707`) échoue sur les mêmes 19 intitulés que la référence préexistante #1020 (`49004833928`), vérifiés sans différence; aucun fichier OAuth n’est dans le diff Maddoxx.
- La présente mise à jour est ajoutée à PR #250 avant sa fusion conditionnelle. Les données privées restent hors du dépôt; aucune préférence locale, connexion, scope OAuth, stockage serveur ou architecture de production n’a été modifié.

### Publication contrôlée #250 et repli ISO-8 — 12 décembre 2026

- PR #250 a été fusionnée au commit `734947618583e267eba79e7e2c4f0fa9177ea2ab`. Le workflow existant « Controlled Cloudflare Worker deploy » a été déclenché explicitement sur ce SHA; run #28 (`49042004802`) réussi. Cloudflare confirme le déploiement `ad585ae3-c70b-4a2d-b7b2-61e4d13a80b4`, version Worker #299 (`e3877621-e27d-4eb1-9acd-5deec9906722`) à 100 % du trafic.
- La comparaison avant/après confirme les 33 bindings, flags de compatibilité, handlers, migrations Durable Objects et quatre expressions cron inchangés. Les contrôles d’accès propriétaire et de session restent appliqués; aucune ressource personnelle ni donnée OAuth n’a été ajoutée. La PR #739 de `Keryas777/msf` reste ouverte en brouillon.
- La version publiée intègre les recommandations de dépenses partagées entre événements : vecteurs de ressources séparés par nature, prérequis vérifiés, coûts exacts ou bornes avec incertitude, sans conclure à l’impossibilité à partir d’un coût partiel. Les coûts XP, capacités, étoiles jaunes et matrice ISO disponibles restent alimentés par leurs tables officielles archivées.
- Le défaut de format complet `iso8FuseCosts` (HTTP 472) est pris en charge dans la PR #251, branche `work/maddoxx-iso-fuse-cost-recovery`, par un repli unique `itemFormat=id` au sein du collecteur différentiel déjà programmé. PR #251 est fusionnée au commit `5b2da22b3b89f10e9dd9455c5e2a485aefc92976` et publiée par le workflow contrôlé #29 (`49044017590`) : Worker #301, version `6efc4dbf-4cd0-4ccb-93b7-1cdbaecaeefa`, 100 % du trafic. Le code retente seulement le format réduit; la réponse réelle, son reçu/hash et son schéma restent à vérifier à la prochaine collecte; aucun coût de fusion n’est encore calculé.
- Le workflow mobile #232 a réussi sous Chromium et WebKit. Le workflow OAuth #1031 conserve exactement les 19 échecs historiques de la référence #1030; aucune nouvelle anomalie du planificateur n’a été observée.
- La PR #251 n’altère ni les bindings, flags, handlers, migrations Durable Objects ou quatre crons vérifiés après déploiement. L’accès propriétaire est conservé et la PR #739 de `Keryas777/msf` reste ouverte en brouillon.

### Coût exact des étoiles jaunes avec le stock `SHARD` — 13 décembre 2026

- L’API personnelle `/player/v1/inventory?itemType=SHARD` réutilise le scope d’inventaire existant. Ce chemin est lu à chaque requête et ne lit ni n’écrit le Durable Object; il n’ajoute aucune donnée à R2, `localStorage` ou `sessionStorage`. Le navigateur garde le résultat en mémoire pendant l’ouverture courante; les identifiants `SHARD_*` ne sont pas ajoutés à l’écran d’inventaire général.
- Le rattachement personnage-fragment provient de `CharacterInfo.starItems[0]` dans les données publiques archivées avec reçu/hash vérifiés. Si l’identifiant n’apparaît que dans l’une des deux sources publiques vérifiées (catalogue paginé ou fiche personnage), il reste utilisable; si les deux sources sont présentes et se contredisent, aucune correspondance n’est retenue.
- Le coût de fragments devient exact uniquement quand l’identifiant vérifié et une quantité entière explicitement présente dans la réponse `SHARD` sont disponibles. La quantité est retranchée du seuil officiel restant; or et fragments restent des ressources distinctes. Absence, `null` ou quantité invalide ne deviennent jamais zéro. Un stock inférieur au coût exact donne un manque exact; un stock inférieur à une borne partielle reste indécis.
- Les tests ajoutés couvrent l’absence de stockage Durable Object, la lecture fraîche par requête, la correspondance officielle, le seuil exact, un stock nul explicite et une quantité absente. La suite complète Event Planner locale passe à 229/229 après ajout du test du levier de prérequis. Les binaires Chromium/WebKit n’étant pas installés dans l’environnement local, les parcours mobiles attendent les workflows GitHub de la PR.
- La première comparaison mobile a montré que le moteur ne créait pas de levier d’étoiles à partir d’un combat nommé bloqué par un prérequis. L’analyse crée maintenant un levier `yellowStars`, `gearTier` ou `level` seulement quand le changement connu satisfait toutes les exigences d’au moins une action bloquée. Une autre exigence encore insatisfaite ne rapporte aucun point potentiel; les actions restent dédupliquées par leur index dans le plan.

### Cache mémoire des fragments et contrôle ISO-8 après Worker #301 — 13–14 décembre 2026

- Le bouton « Réafficher l’inventaire » réutilise désormais la promesse de lecture SHARD conservée dans la Map mémoire de la page. L’assertion navigateur existante reste inchangée. Le bouton principal « Actualiser » invalide les trois lectures d’inventaire en mémoire et permet une nouvelle collecte explicite. Le Worker continue à appeler directement Scopely pour SHARD, sans lecture ni écriture Durable Object. La réponse ne passe ni dans R2 ni dans localStorage ou sessionStorage; le cache mémoire est vidé à la déconnexion ou au changement de compte.
- Contrôle R2 en lecture seule le 14 décembre à 16:26 UTC : l’archive initiale `game-archive/v1/active.json` pointe toujours vers `ced5b23f-504c-428b-9ca8-02171f2a21ef`, terminée avec lacunes. Le run différentiel planifié `9483286c-b6a2-4275-a6de-e6bd3bb36906` (créneau du 14 décembre à 01:00 Europe/Paris) est toujours en cours (`checking`) : 6 752 tâches vérifiées sur 11 722, dont 34 changées, 6 302 inchangées et 416 échecs. `lastOutcome=http-404` est un indicateur général, pas un résultat propre à ISO-8.
- Le checkpoint du run indique `scanPhase=done`, `readIndex=110`, `readOffset=55`. Le lot durable `tasks/0000205.json`, écrit à 04:06:10 UTC, contient `/game/v1/upgradeData` et n’a pas encore été atteint par le curseur au moment du contrôle. La réponse de cette racine et ses détails liés n’ont donc pas encore été observés dans ce run.
- Le registre de reprise du détail complet `/game/v1/upgradeData/iso8FuseCosts` indique `reason=http-472`, 12 tentatives, dernière le `2026-12-12T07:11:09Z` dans le run `dfed47c2-6a04-403e-8a34-b5fc6d977c0c`, et `nextAt=2026-12-19T07:11:09Z`. Le scanner des reprises directes n’accepte que les entrées ayant moins de `MAX_RECOVERY_RUNS=3` tentatives; ce détail à 12 tentatives n’est donc pas réintroduit par ce scanner, même après `nextAt`. Cela ne bloque pas la tâche de racine déjà placée dans le run planifié : si sa réponse liste `iso8FuseCosts`, la découverte liée peut remettre ce détail en file.
- Aucun pointeur différentiel actuel pour le détail complet n’a été retrouvé. Aucun pointeur, reçu ou registre de reprise exploitable pour `/game/v1/upgradeData/iso8FuseCosts?itemFormat=id` n’a été retrouvé non plus. Le seul HTTP 472 qualifié reste celui de la représentation complète le 12 décembre; le run du 14 décembre n’a pas encore atteint le point qui permettrait de savoir si Scopely répond de nouveau 472, autrement, ou fournit les données. Le format réduit ne sera tenté qu’après un nouveau 472 du détail complet. Aucun démarrage manuel de collecte n’a été déclenché.
- Qualification des étoiles rouges et diamants : le manuel OpenAPI beta 0.2.1 du 5 novembre énumère 12 `upgradeData` officiels, dont les coûts jaunes, aptitudes et ISO-8, sans famille de coût étoiles rouges ou diamants. Le client officiel 10.5 contient des noms de fonctions et d’identifiants d’interface associés aux red stars et purple diamonds, mais aucune table de coûts vérifiable n’a été qualifiée dans les sources examinées. Ces deux coûts restent inconnus; aucune valeur n’est inférée du seul code d’interface.

### Optimisation des modules XP — premier jalon — 13 décembre 2026

- La route haute d’entraînement ne repose plus sur le seul module N1 lorsque les coûts officiels archivés présentent aussi N2, N3 et N4. Le calcul compare les combinaisons en XP entiers, conserve le besoin maximal vérifié issu de l’intervalle du personnage et additionne l’or séparément des modules.
- Deux stratégies théoriques sont calculées : le plus faible surplus d’XP et le coût minimal en or. Toute différence indique explicitement les modules, l’XP distribuée et l’or correspondant. Les modules absents de l’inventaire ne sont pas assimilés à un stock nul.
- Une route « couverte » est déterminée uniquement côté navigateur depuis le snapshot d’inventaire déjà chargé en mémoire. Elle exige une quantité entière explicitement présente pour chaque module utilisé et pour l’or. Le calcul ne transmet pas cet inventaire et n’ajoute aucune persistance. Sans route couverte, le résultat reste théorique et ne prouve pas l’impossibilité.
- Le calcul est borné à un million d’unités XP afin de garder un temps et une mémoire compatibles avec Safari mobile. Si cette borne est dépassée ou si la table officielle est ambiguë, l’optimiseur reste inconnu et l’affichage conserve la route haute précédente.
- Les tests unitaires couvrent les combinaisons mixtes N4/N2, le stock explicite et inconnu, l’or, les stratégies coût/surplus et la limite de recherche. La suite locale Event Planner passe à 233/233; Chromium local passe sur Playwright 1.56.1. Les workflows GitHub Event planner tests #231 et mobiles #242 passent, dont Chromium et WebKit. Worker OAuth #1043 échoue sur 19 tests; les 19 intitulés correspondent exactement au run de référence #49176098723 (1002/1021 contre 998/1017), sans nouvel échec. La PR #253 reste en brouillon au SHA `583bab44fe1cecf42d89e0107e66db20fda3a25f` en attendant la revue finale. Le joueur doit encore vérifier que son plafond de niveau autorise la cible : la couverture des ressources ne garantit pas la progression.

### Optimisation stratégique multi-événements — travaux du 14 décembre 2026

- Une couche déterministe complémentaire conserve le plan historique et ses trois recommandations compactes. L’analyse expose désormais jusqu’à 1 200 candidats de personnages pour la recherche; le moteur demande les coûts d’un échantillon diversifié de 48 cibles au maximum pour un ensemble de paliers donné. Les coûts sont lus par le point d’accès officiel existant, dix cibles par requête; la recherche et la liste des cibles restent en mémoire de la page.
- Le moteur de recherche compare les routes XP officielles disponibles (stock couvert, or minimal et surplus XP minimal) comme des vecteurs de ressources distincts. Il conserve les coûts exacts ou bornes hautes vérifiées; un coût partiel, un stock absent ou une borne non couverte n’est jamais converti en coût nul ni en impossibilité.
- Les mêmes améliorations de personnage, combats, connexions quotidiennes et dépenses de ressource sont mutualisés entre les événements où ils produisent effectivement des points. Les prérequis sont ordonnés; une amélioration ne rapporte pas les points d’un combat bloqué tant que ce combat n’est pas aussi choisi. Les paliers et leurs récompenses restent évalués événement par événement.
- Les critères d’affichage priorisent d’abord l’atteinte des cibles sélectionnées, puis départagent selon l’or, les modules d’entraînement, les matériaux explicitement marqués rares, les événements ou l’événement prioritaire. Les alternatives non dominées restent disponibles. Aucun score de points commun aux événements ni aucune valeur monétaire inventée n’est utilisé.
- La recherche énumère exhaustivement les petits espaces (au plus 3 000 combinaisons et 24 options); au-delà, elle est bornée à 192 états, 50 000 expansions, 320 options et cinq alternatives affichées. L’interface précise qu’une recherche bornée ne garantit pas l’optimum global et signale les coûts candidats laissés de côté.
- Mesure locale déterministe sur six événements, 300 personnages et 900 candidats par événement : environ 60 ms pour analyser les événements, 323 ms pour optimiser 48 cibles de coût, soit 383 ms au total dans Node sur l’environnement de développement. Ce résultat n’est pas une mesure Safari iPhone; la validation mobile reste à effectuer via les workflows Chromium/WebKit, puis lors du prochain parcours iPhone groupé.
- Suite exacte du workflow planificateur exécutée localement : 253/253 réussis; vérifications de syntaxe et `git diff --check` réussies. Sur le head PR `76baa317c9405f056eb91c0166eb9779b73355c5`, le run planificateur `49333187611` passe; le run navigateur mobile `49333187619` passe sous Chromium et WebKit. Le run Worker OAuth `49333187627` conserve 19 échecs identiques, bloc par bloc, à la référence historique `49181720021`. Le binaire Chromium local est absent/incomplet dans cet environnement; la qualification navigateur s’appuie donc sur ces workflows GitHub. La branche de travail est `work/maddoxx-multi-event-optimizer`, issue de `main` au SHA fusionné de la PR #253 `bfa9103214c060531612f167824528513a18f037`. Aucun changement OAuth/OIDC, de préférence locale, de session, d’accès propriétaire ou de stockage personnel serveur n’est inclus; la PR #739 de `Keryas777/msf` reste en brouillon.

### Publication de l’optimiseur stratégique multi-événements — 14 décembre 2026

- La PR #254 est fusionnée dans `main` au commit `0440b0e2ad7b55ff8c49067a69bbe98cdc684597`. Les workflows finaux du head `de5d94f40c642ffbd2b4111a71b1d9685c4babaf` passent pour les 253 tests planificateur et les parcours Chromium/WebKit. Le workflow OAuth garde les 19 échecs historiques, identiques bloc par bloc à la référence `49181720021` après normalisation des numéros et durées.
- Le workflow de déploiement contrôlé #32 (`49337302541`) a réussi en déployant explicitement ce SHA. Cloudflare confirme le déploiement actif `c61dd7b5-527a-42a1-b3b5-f9f8b70003fa`, 100 % du trafic sur le Worker #307, version `4f2a014c-2305-445b-9061-02bd8c308ea0`, créée le `2026-12-14T16:38:27Z`.
- La version active conserve le tag de migration `personal-event-cache-v1`, les classes Durable Objects existantes, le binding R2 `CAPTAIN_BUCKET`, le service `LOSP_AUTH`, les assets et les flags vérifiés par le prévol du workflow. Aucun stockage personnel serveur ni nouveau binding n’est introduit par cet optimiseur. L’accès propriétaire reste actif et la PR #739 de `Keryas777/msf` reste en brouillon.
- La validation d’un parcours complet sur Safari iPhone reste regroupée avec le prochain essai réel du joueur; les réussites Chromium/WebKit ne sont pas présentées comme une validation iPhone.

### Correction des données observées sur iPhone — 14 décembre 2026

- Convergence calendrier : `public/event-planner/lib/calendar.js` reprend les règles de `Keryas777/msf/docs/evenements.js` (source vérifiée : blob `f4dd7a75a2102f49f91ef54d6621a6107e269510`). Les données personnelles enrichissent les entrées retenues sans ajouter les événements hors catalogue; les identifiants ORBE ÉCHO du cas réel sont couverts par la non-régression.
- Catalogue personnages : le référentiel statique contient 539 entrées dont 396 jouables, avec les noms français dans `nameKey`; l’archive publique anglaise complète a 539 identifiants, 534 noms officiels et cinq entrées non jouables sans nom. Le chargement tolère ces cinq lignes sans perdre les noms des personnages jouables; `nameKey` égal à l’identifiant n’est accepté que si l’archive officielle atteste ce même nom.
- Détails d’événement : les fiches anglaise et française sont isolées dans le cache par langue et chargées à la demande dans le planificateur. Les correspondances de scoring et d’objectifs utilisent les identifiants structurés lorsqu’ils sont présents, puis l’index en repli.
- Coûts XP : les pointeurs officiels `characterLevelTotalXp` et `characterXpCosts` ont des reçus récents du run différentiel `9483286c-b6a2-4275-a6de-e6bd3bb36906`; les structures archivées calculent 109→110 (XP 1 à 448 000, route haute 8 960 modules N1 et 2 822 400 or) et 95→100 (XP 880 801 à 1 054 400, route haute 21 088 modules N1 et 6 642 720 or). Les coûts sont calculés indépendamment du stock; une fixture anonymisée confirme les coûts et les modules requis. Une source stockée depuis plus de 30 jours reste vérifiable si un reçu `unchanged` récent confirme le même hash et que l’objet passe encore les contrôles d’intégrité; `checkedAt`, et non l’âge de stockage seul, établit la fraîcheur de la source.
- Pagination inventaire : une réponse plus courte que le total annoncé échoue maintenant de façon explicite. Les diagnostics propriétaires donnent états, compteurs, pagination et contrôle des coûts XP sans afficher d’identifiants ni de quantités personnelles. Les fragments restent éphémères; les déclarations de stock restent locales à l’ouverture.
- Validation locale du lot : 168 tests réussis après les correctifs; le test navigateur local ne peut pas démarrer faute de binaire Playwright. Les runs Chromium/WebKit GitHub du commit `65f208b807a9258ff31b49e1583a33c82a49286e` ont échoué sur un fixture de calendrier portant un `locationHint` hors règles LoSP; ce fixture a été corrigé pour refléter le catalogue admissible. Le nouveau run GitHub est attendu sur le head final avant toute fusion.


### Stabilité du roster après validation iPhone V312 — 15 décembre 2026

- Le relevé Safari a montré une baisse de 55 000 points de potentiel gratuit après la disparition des recommandations, alors que le score personnel restait à 275 750. Les interactions de changement d’onglet et le bouton d’ouverture du plan ne déclenchaient pas de récupération du roster; l’expiration du cache Worker de cinq minutes, à elle seule, ne peut pas effacer l’état JavaScript déjà chargé.
- L’audit du chemin de lecture a isolé un défaut reproductible : un échec temporaire pendant `loadOverview` pouvait remplacer un roster valide par une valeur indisponible, tandis qu’une réponse d’erreur restait mémorisée dans le cache de requêtes du navigateur. Les journaux de l’iPhone ne contiennent ni rechargement de page ni statut HTTP entre 13:55 et 14:00; ce chemin est une cause technique cohérente, mais le déclencheur historique exact n’est pas démontrable.
- Le roster normalisé est maintenant partagé en mémoire par toutes les vues et, pour couvrir un rechargement de page, peut être repris dans `sessionStorage` uniquement pendant la session courante et au maximum 15 minutes depuis `retrievedAt`. Le marqueur de namespace doit correspondre au statut authentifié et à l’autorisation roster personnelle. Changement de compte, déconnexion, révocation ou perte de scope effacent le snapshot; les erreurs transitoires ne sont pas mémorisées. Une nouvelle lecture valide remplace le snapshot provisoire. Aucune durée du cache Worker n’a été allongée et aucun stockage serveur ou permanent n’a été ajouté.
- Le test navigateur utilise un roster de 393 personnages et exerce le chargement, les recommandations, les objectifs, la planification, l’expiration du cache de cinq minutes, une erreur temporaire, la reprise après erreur, deux rechargements, la limite de fraîcheur de 15 minutes, le changement de compte et la déconnexion. Il vérifie que les vues gardent la même analyse et que les dépenses ne sont pas présentées comme garanties avec un roster provisoire. Les rafraîchissements asynchrones des fixtures sont synchronisés avant les simulations de panne.
- Les objectifs dont les compteurs confirment déjà le plafond gardent leur progression acquise, même si la faisabilité d’actions futures dépend d’un roster absent. Les coûts XP et les erreurs techniques de récupération restent distincts : une erreur temporaire de coût peut être retentée après un court délai et n’est pas transformée en coût nul. Les bornes vérifiées et la couverture de stock continuent d’être évaluées séparément.
- La correction mobile replie les sections terminées et les détails de récompenses, compacte les portraits et les panneaux de stratégie, et explicite le nombre de paliers réellement fournis quand une réponse ne publie pas le total. La validation Chromium/WebKit couvre aussi le parcours de planification et les états de roster.
- Qualification GitHub sur le head `755b11372b60c583f58fc689ce03ecb95d25aa5a` : Event planner tests `49557227291` réussit; Event planner mobile browsers `49557227298` réussit sous Chromium et WebKit. Worker OAuth `49557227311` échoue sur 19 tests; les 19 noms sont identiques à la référence `49524299288`, sans nouvel échec. La validation Safari iPhone reste nécessaire pour confirmer le comportement en production; la réussite navigateur n’est pas présentée comme une validation iPhone.
- La PR corrective #258 est ouverte sur `work/maddoxx-iphone-roster-stability`. Aucun changement OAuth/OIDC, de préférences locales, de session durable, d’accès propriétaire ou de stockage personnel serveur n’est inclus. La PR #739 de `Keryas777/msf` reste en brouillon.
