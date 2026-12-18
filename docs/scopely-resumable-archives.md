# Archives personnelles reprises par lots

Le collecteur demande d'abord une grande page (10 000 éléments à titre de
sonde, sans supposer que Scopely l'accepte). Il utilise ensuite la taille
effective annoncée. Les réponses 422 sur la première page, 472 ou trop grandes
déclenchent une réduction et une nouvelle exécution cohérente, immédiatement
si le budget le permet. Les pages indépendantes sont demandées par groupes
d'au plus trois après connaissance du total. Le budget est calculé à partir
des 50 sous-requêtes Workers Free et d'une réserve pour le contexte, les
verrous, les vérifications et les écritures. Une reprise intervient si ce
budget est épuisé. Les empreintes SHA-256 des réponses sont conservées dans le
manifeste. Les métriques indiquent les GET et invocations de collecte. Le fichier
`progress.json` appartient à un compte, une famille et une exécution. Le verrou
existant protège chaque lot. Les pages sources restent dans leur répertoire
d'exécution. Un manifeste n'est publié qu'après vérification du total annoncé,
des pages et du consentement local. Le pointeur `latest.json` précédent reste
disponible jusqu'à cette publication. Les pages d'une autre exécution ne sont
jamais ajoutées à celle-ci.

Les marqueurs `asOf` et les empreintes fournis par Scopely sont comparés lorsqu'ils
sont disponibles. Un marqueur égal ne garantit pas à lui seul un instantané
transactionnel. Une reprise sans marqueur commun ne publie pas de manifeste
complet. Une pagination sans total vérifiable ne produit pas de manifeste
complet. Une réponse 472 réduit la taille de page dans une nouvelle exécution
pour éviter de mélanger des décalages. Une réponse 429 conserve le point de
reprise et la campagne applique son délai, augmenté de Retry-After si fourni.
Les erreurs de cohérence abandonnent le point de reprise. Les pages restent
soumises à la conservation existante de sept jours.

L'explorateur lit les anciens lots partiels sous contrôle des autorisations,
sans appel Scopely ni duplication. Les pages sont sélectionnées dans une seule
exécution et les secrets sont expurgés avant transmission. Le balayage est
borné à 20 000 objets par préfixe. Si les compteurs d'une grande exécution ne
peuvent pas être vérifiés dans le budget de lecture, ils restent inconnus.

## Stratégie d'inventaire

L'OpenAPI beta 0.2.1 expose `itemType` facultatif, `page`, `perPage`, `since`,
`quantityFormat` et les formats d'expansion. Le collecteur conserve la lecture
sans filtre. Les sept catégories documentées sont GEAR, ISOITEM, SHARD, RS,
COSTUME, CONSUMABLE et ABILITY_MATERIAL. Une interrogation par catégorie peut
servir à une investigation ciblée, avec sept premières pages au minimum et
les pages supplémentaires de chaque catégorie. À 1 473 lignes et 100 par page,
une lecture globale demande au moins 15 GET si le total reste stable. Les
opérations R2 comprennent une écriture source et une écriture de checkpoint
par page inachevée, puis le manifeste et le pointeur. Les reprises et erreurs
peuvent augmenter ce coût.

Le paramètre `since` n'est pas utilisé pour reconstruire l'inventaire. La
sémantique des suppressions, quantités nulles et changements de catégorie
n'a pas été démontrée. Un 344 ne remplace pas un instantané complet.

## Identité

Un sujet OIDC est enregistré sous forme d'empreinte HMAC uniquement après
validation de signature, émetteur, audience et dates. La preuve est liée à la
session durable existante et supprimée lors de la suppression du grant.
Aucun jeton d'identité ni sujet brut n'est conservé. Les sessions anciennes
restent indéterminées jusqu'à une authentification normale ultérieure.
Un sujet Scopely commun ne prouve pas nécessairement un compte MSF unique.
Les sessions ne sont donc pas fusionnées sur cette seule preuve. Aucun
rapprochement par pseudonyme et aucun scope supplémentaire ne sont ajoutés.

## Rattrapage et comparaison

Le bouton « Compléter les inventaires manquants » réutilise la campagne
existante et ses contrôles d'approbation et de scopes. Il ignore les archives
complètes encore valides et ne relance aucune autre famille. La date de la
campagne quotidienne précédente reste la référence pour sa planification.
Les comptes hors alliances approuvées restent exclus.

Le bouton de comparaison de l'administration archive sur demande les sept
variantes du compte sélectionné, une à la fois, dans des préfixes distincts
de l'inventaire global. Les mêmes contrôles OAuth, verrous, reprises et règles
de rétention s'appliquent. L'explorateur lit une variante R2 en sélectionnant
son paramètre itemType. Aucun appel complémentaire n'est automatisé tant que
son apport n'a pas été démontré. Les métadonnées de pagination confirment la
complétude de la réponse reçue, sans garantir la couverture de toutes les
ressources affichées dans le jeu.

## Associations MSF et ressources

La vérification explicite des associations utilise le compte OAuth de chaque
session et son scope d'alliance. Elle vérifie la fiche d'alliance avant et après
la lecture des membres. Seule une empreinte HMAC du membre marqué `isSelf` dans
ce contexte est conservée. Elle ne constitue pas un identifiant MSF universel
et ne permet une comparaison qu'à contexte et version identiques. Les noms et
les identifiants de membres bruts ne servent jamais au rapprochement.

La comparaison de production des sept filtres a trouvé uniquement des
identifiants déjà présents dans la réponse globale. Celle-ci contient aussi
des familles hors de ces filtres. Les référentiels de jeu identifient notamment
SC (Gold), HC (Power Cores), ISO8-TIER-0-CURRENCY (T1 Ions) et
ISO8-TIER-1-A-CURRENCY (T2 Level 1 Ions). Leur présence dans le catalogue
ne fournit pas leur solde personnel. Aucun filtre supplémentaire n'est activé
automatiquement faute de gain de couverture démontré.
