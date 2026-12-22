# Incident Worker 1102 — 22 décembre 2026

## Constat

Le Ray ID a6dffcb45b56f5a9 correspond à GET /admin/events-planner, V403,
503, outcome exceededCpu, CPU mesuré 10 ms et durée 746 ms. La télémétrie
ne fournit pas de pile d'exécution permettant d'attribuer ces 10 ms à une
instruction précise. Les dépassements supplémentaires observés sur la période
concernent aussi des invocations du cron à la minute. Ils sont distincts du
Ray ID HTTP.

## Publications

Le workflow GitHub 51075917111 a publié V401 depuis 55f702c1.
Cloudflare Workers Builds a ensuite exécuté `npx wrangler deploy` sur chaque
push main, avec Wrangler 4.176.2. Le build 8854e1a7-b523-48cd-9202-1c5ab8015937
a publié V402 depuis ce même commit. Le build
9e74e221-5209-48ea-904b-db38cc255c0d a publié V403 depuis le commit documentaire
ef12fede. Le workflow contrôlé utilise Wrangler 4.131.0.
Les empreintes des scripts V400, V402 et V403 sont identiques et diffèrent de
V401. Le commit de la vague 2.7 et ses quatre fichiers statiques restent présents
sur main. Le déclencheur Workers Builds a été exclu de tous les chemins pour
éviter les déploiements concurrents. Le workflow GitHub contrôlé reste actif.

## Corrections

- Vérification Access conservée. Cache borné des clés et signatures déjà
  vérifiées, avec expiration au plus tard à celle du JWT et du JWKS.
  Les contrôles des claims et de la liste des propriétaires restent exécutés.
- Chargement des routes administratives à la demande.
- Traitement différentiel réparti sur les ticks à partir du volume des réponses,
  avec reprise du curseur existant. Les limites de collecte et la cadence restent
  inchangées. Un résultat volumineux individuel peut encore nécessiter une
  investigation si les dépassements persistent.
- Publication contrôlée avec contrôle de la version active avant fusion de
  l'incident, provenance Git dans l'annotation, vérification après déploiement
  des bindings, des crons et de l'accès privé.

## Qualification locale

Suite générale 1 235/1 240, avec les cinq échecs historiques de collecte
différentielle. Suite du workflow de planification 445/445. Test supplémentaire
de reprise des réponses volumineuses et contrôles de cache Access réussis.
Les quatre empreintes statiques de la vague 2.7 correspondent au journal
technique. La stabilité après publication doit être vérifiée dans la télémétrie
et sur une session propriétaire réelle.

## Contrôle après V404

La V404 a servi les routes privées observées avec succès. Les journaux du
cron ont néanmoins montré des pics jusqu'à 326 ms de CPU, corrélés aux
passages du collecteur différentiel en cours. Ces passages relisent les
objets archivés et traitent les réponses fournisseur. Le budget par passage
compte désormais aussi les relectures des objets et passe à 256 Kio.
La réponse individuelle est finalisée avant de rendre la main au passage
suivant. Aucun curseur, plafond quotidien ou consentement n'est réinitialisé.
La corrélation ne permet pas d'attribuer chaque milliseconde à une fonction.
