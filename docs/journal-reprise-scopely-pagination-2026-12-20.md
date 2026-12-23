# Journal de reprise de la pagination Scopely

## Publication du 20 décembre 2026

- PR [294](https://github.com/Keryas777/losp-roster-service/pull/294) fusionnée.
- Tête qualifiée a815eab30579d0a5774e5c5febf020c53d9e0fd6.
- Commit de fusion 552580d1b754fe521e20446ccfab12c942466b4b.
- [Déploiement contrôlé 69](https://github.com/Keryas777/losp-roster-service/actions/runs/50647956985) réussi.
- Version Cloudflare cd6eaab5-6b63-4b7c-a9c7-30425818838f active à 100 %, 33 bindings et quatre crons vérifiés.
- Chromium et WebKit réussis sur GitHub Actions. Suite globale 1 198/1 203, cinq échecs historiques dans les tests DD9 et de budget partagé.
- Tests ciblés locaux réussis. Le Worker simulé récupère 1 424 lignes en 15 appels avec un fournisseur limitant les pages à 100. Les tests de fusion couvrent également 400, 2 000, 5 000 et 10 000 lignes.

## Qualification privée en attente

L’accès Cloudflare demande un code de connexion. Le formulaire de connexion est prêt dans le navigateur. Après authentification, consulter l’inventaire autorisé, vérifier le total annoncé, le nombre de lignes, les identifiants distincts, la durée et les appels réels. Rechercher les monnaies dans les réponses originales et qualifier les exports. Aucun solde ni jeton ne doit être publié.

Lien privé [Explorateur Scopely](https://losp-roster-service.deliriousfan7.workers.dev/admin/scopely-explorer).

## Reproduction

`node --test tests/scopely-pagination.test.mjs tests/admin-scopely-explorer.test.mjs tests/player-extras-archive.test.mjs`

`BROWSER=chromium node tests/admin-scopely-explorer.browser.spec.mjs`

`BROWSER=webkit node tests/admin-scopely-explorer.browser.spec.mjs`

## Correctif du 23 décembre 2026

Une limitation fournisseur reçue après une première page pouvait être suivie d’une nouvelle requête immédiate. Le Worker transmet maintenant le statut et Retry-After dans les réponses partielles. Le navigateur conserve les pages reçues, attend selon l’indication du fournisseur et reprend à la première page manquante. Les erreurs non temporaires interrompent la route en conservant ses données partielles. Les protections OAuth restent inchangées.

Qualification locale avec `node --test tests/scopely-pagination.test.mjs tests/admin-scopely-explorer.test.mjs` — 41 tests réussis, dont interruption HTTP 429 au milieu d’un lot et reprise sans perte de pages. Aucun nouveau solde ni jeton personnel enregistré. Le maximum réel accepté par Scopely reste à mesurer sur une session autorisée.
