# Journal de reprise de la pagination Scopely

## Publication du 20 décembre 2026

- PR [294](https://github.com/Keryas777/losp-roster-service/pull/294) fusionnée.
- Tête qualifiée a815eab30579d0a5774e5c5febf020c53d9e0fd6.
- Commit de fusion 552580d1b754fe521e20446ccfab12c942466b4b.
- [Déploiement contrôlé 69](https://github.com/Keryas777/losp-roster-service/actions/runs/50647956985) réussi.
- Version Cloudflare cd6eaab5-6b63-4b7c-a9c7-30425818838f active à 100 %, 33 bindings et quatre crons vérifiés.
- Chromium et WebKit réussis sur GitHub Actions. Suite globale 1 198/1 203, cinq échecs historiques dans les tests DD9 et de budget partagé.
- Tests ciblés locaux réussis. Le Worker simulé récupère 1 424 lignes en 15 appels avec un fournisseur limitant les pages à 100. Les tests de fusion couvrent également 400, 2 000, 5 000 et 10 000 lignes.

## Qualification privée

La consultation d’archives privées est disponible après authentification Cloudflare Access. Une qualification réelle est consignée ci-dessous. Aucun solde ni jeton personnel ne doit être publié.

Lien privé [Explorateur Scopely](https://losp-roster-service.deliriousfan7.workers.dev/admin/scopely-explorer).

## Reproduction

`node --test tests/scopely-pagination.test.mjs tests/admin-scopely-explorer.test.mjs tests/player-extras-archive.test.mjs`

`BROWSER=chromium node tests/admin-scopely-explorer.browser.spec.mjs`

`BROWSER=webkit node tests/admin-scopely-explorer.browser.spec.mjs`

## Correctif du 23 décembre 2026

Une limitation fournisseur reçue après une première page pouvait être suivie d’une nouvelle requête immédiate. Le Worker transmet maintenant le statut et Retry-After dans les réponses partielles. Le navigateur conserve les pages reçues, attend selon l’indication du fournisseur et reprend à la première page manquante. Les erreurs non temporaires interrompent la route en conservant ses données partielles. Les protections OAuth restent inchangées.

Qualification locale avec `node --test tests/scopely-pagination.test.mjs tests/admin-scopely-explorer.test.mjs` — 41 tests réussis, dont interruption HTTP 429 au milieu d’un lot et reprise sans perte de pages. Aucun nouveau solde ni jeton personnel enregistré. Le maximum réel accepté par Scopely reste à mesurer sur une session autorisée.

## Publication et contrôle du 23 décembre 2026

- PR [320](https://github.com/Keryas777/losp-roster-service/pull/320) fusionnée, commit 5845345825d2a5436a083a9091c8da8bbca3d295. Tête testée 72341eb0f1e43c5833f639b1c349c73239b72c0f.
- [Déploiement contrôlé 71](https://github.com/Keryas777/losp-roster-service/actions/runs/51328604152) réussi. Version ce14e1ab-f7ac-4a27-b485-f17c8d6a600c active à 100 %, 33 bindings et quatre crons vérifiés.
- [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/51328204074) réussis. [Tests Worker](https://github.com/Keryas777/losp-roster-service/actions/runs/51328204000) réussis. Suite globale 1 258/1 263, cinq échecs historiques inchangés.
- Après publication, consultation privée d’une archive R2 complète et recherche numérique sur toutes les données chargées réussies, sans appel Scopely. Les références distinctes et les lignes restent comptées séparément. Les données individuelles restent privées.
- Cette vérification ne mesure pas le plafond actuel de Scopely ni un solde personnel. Pour une qualification en direct, utiliser une session OAuth autorisée et comparer les métadonnées fournisseur au total reçu.

## Qualification directe et publication finale du 23 décembre 2026

Une session disposant déjà du consentement explorateur a permis une collecte réelle de l’inventaire sans filtre. Le total annoncé a correspondu aux lignes reçues en une page. La recherche d’un intervalle historique d’or a parcouru les données chargées sans correspondance. Aucun solde ni identifiant personnel n’est conservé dans ce journal. Le plafond maximal du fournisseur et le solde courant restent inconnus.

La qualification a révélé un avertissement contradictoire affiché après confirmation de la complétude. La PR [322](https://github.com/Keryas777/losp-roster-service/pull/322) le corrige et ajoute un test navigateur. Commit fusionné 1fafb55dcae33e491ce73eebbe62ff51a360f0b7.

- [Déploiement contrôlé 72](https://github.com/Keryas777/losp-roster-service/actions/runs/51330970947) réussi.
- Version Cloudflare 71fc040a-0d17-45f6-bd2b-23a2c9ee50ee active à 100 %, 33 bindings et quatre crons vérifiés.
- [Chromium et WebKit](https://github.com/Keryas777/losp-roster-service/actions/runs/51330469504) réussis. Suite globale 1 258/1 263, cinq échecs historiques DD9 et budget partagé inchangés.
