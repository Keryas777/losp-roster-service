# Maddoxx — vague 2.5

## Périmètre et état initial

Liste et fiche d’analyse uniquement. Les interfaces Plan solo et Plan global conservent leur présentation. Référence main au début de la reprise `50c38a3b323aace4fc359b77d8f2cf50cc6feebe`. Worker V394 actif à 100 % à la vérification initiale, version `92f358df-eddf-4cab-8cdd-6a5aa45a0e34`, 33 bindings et 4 crons. PR #261 et #739 conservées en brouillon. Accès propriétaire inchangé.

## Corrections

1. **Récompenses du palier visé** — Le résumé rejetait une sélection devenue inférieure au score, tandis que l’aperçu des récompenses la conservait. Les deux utilisent désormais `overviewTargetTier`. La sélection reste valable si elle est encore supérieure au score. Sans palier supérieur ou score connu, aucun aperçu trompeur. Tests successifs 62 à 65 et fin de progression.
2. **Grille** — Le symbole occupait une ligne supplémentaire. Il est placé à côté de l’illustration, avec une quantité requise légèrement réduite. Les quatre colonnes et le bloc or indépendant sont conservés. Le scénario mobile utilise 14 composants avec stocks variés et illustrations officielles réutilisées.
3. **Actualisation** — Les réponses personnelles restaient en mémoire après leur résolution et les détails pouvaient être réutilisés sans limite. Les rafraîchissements explicites, la réouverture d’une fiche et le retour au premier plan actualisent les données personnelles, avec regroupement des requêtes en cours et protection contre les réponses périmées. Les compteurs de la liste et du détail sont rapprochés par identité non ambiguë. Un prérequis satisfait sans compteur fiable reste une action réalisable à progression inconnue, sans gain chiffré. Un compteur saturé reste terminé. Les différences d’inventaire conservent les ressources non modifiées. Les calculs communs sont réutilisés.
4. **Sources sans plafond** — Les lignes sans illustration n’occupent plus de colonne vide. Le singulier est utilisé pour un point.
5. **Ignorer et réintégrer** — La fiche ouverte conservait son ancien bouton après modification de la liste. Le bouton est synchronisé sur la préférence commune, en place, dans les deux sens et entre onglets. La délégation de clic capture l’action avant toute modification du bouton.

Fichiers principaux `public/event-planner/app.js`, `public/event-planner/lib/event-analysis.js`, `public/event-planner/lib/overview-presentation.js`, `public/event-planner/styles.css`, `src/event-planner-cache.js`. Les tests sont dans `tests/event-planner/wave25.test.js`, `tests/event-planner-api.test.mjs` et `tests/event-planner.browser.spec.mjs`.

## Qualification

Les parcours de navigateur simulent une amélioration G20 vers G21, une progression partielle puis un compteur saturé, avec contrôle du rafraîchissement et des projections. Les tests de moteur distinguent zéro et inconnu, vérifient les sources contradictoires et les identités ambiguës. Les tests du cache couvrent les requêtes simultanées et les inventaires différentiels.

Hauteurs de la grille de 14 composants en pixels CSS, avant → après

| Largeur | Chromium | WebKit |
| --- | --- | --- |
| 320 | 567 → 515 | 559 → 499 |
| 375 | 532 → 481 | 523 → 467 |
| 390 | 538 → 487 | 523 → 467 |
| 430 | 482 → 431 | 467 → 423 |

Les mesures proviennent de fixtures reproductibles, pas du compte personnel du joueur. Les parcours complets Chromium et WebKit passent sans débordement horizontal. Les cinq échecs de collecte différentielle de la suite générale ont été reproduits sur le commit de référence avec les mêmes noms.

## Limites

Les données personnelles réelles ne sont pas accessibles dans le navigateur de qualification. Un compteur absent des réponses de Scopely reste inconnu et ne contribue pas à la projection. La validation physique sur Safari iPhone reste nécessaire. Les références de publication seront ajoutées après le contrôle de production.

## Résultats avant fusion

- Tests ciblés locaux : 435/435.
- Suite générale locale : 1 224/1 229. Les cinq échecs sont exactement ceux de la base 1 217/1 222.
- Suites navigateur complètes Chromium et WebKit réussies. Largeurs 320, 375, 390 et 430 px.
- La trace de test simule simultanément l’Homme-taupe et Docteur Fatalis, de G20 à G21. Score 1 543 500, gain restant 0 avant amélioration, 20 000 après, puis 15 000 après progression partielle et 0 après saturation. Projection finale 1 563 500 après amélioration, sans double comptage.
- Les contrôles de réouverture et de retour au premier plan vérifient les demandes de données fraîches. Les captures utilisent des données de test, aucune session personnelle.
- PR technique #303. Le contrôle automatique de la suite générale signale les cinq échecs historiques de collecte différentielle.

## Publication et contrôle de production

- PR technique #303 fusionnée, commit `890beef2255c90b5fe49af8582187fdeaeccd771`.
- Contrôles du dernier commit `811285d81f1476cc4a55dd0c6757289505b2cf68` : tests du planificateur et navigateurs réussis, fiabilité des collectes réussie. La suite générale conserve les cinq échecs de référence.
- Déploiement contrôlé GitHub Actions 50950513407 réussi. Wrangler a publié V395 `030fc767-88ba-48de-841d-625fd3637c27`.
- Au contrôle suivant, Cloudflare servait V396 `fb224f17-b434-4911-91b2-c99ea7304dc6` à 100 %, déploiement `95070c25-0132-4b14-afe7-244f4af56a16`. Cette version ultérieure contient les marqueurs du nouveau traitement des rafraîchissements et inventaires. Son origine exacte reste à rapprocher du déploiement contrôlé V395.
- 33 bindings, 4 crons et bindings de protection présents. Le point d’entrée privé redirige vers Cloudflare Access. Le rendu avec une session personnelle réelle n’a pas été vérifié.
- PR #261 et #739 toujours ouvertes en brouillon. Aucun achat ni service supplémentaire.
