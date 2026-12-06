# Maddoxx account-link provenance — isolated publication

## Scope

This change ports only the R2 account-link evidence and the authenticated personal-roster reader from the existing Maddoxx draft to current `main`. It does not merge or publish the planner UI changes in PR #218 or the MSF entry changes in PR #739.

The planner's existing owner gate, captain cookie, encrypted grant, refresh coordinator, scopes, cron, collector account selection, R2 bucket, and Durable Objects remain in use. The roster endpoint reads the latest approved R2 snapshot and reports zero upstream calls. It does not fall back to a live Scopely roster request or to a different member row.

## Proof and expiry rules

- The preferred proof is a purpose-separated HMAC of the exact durable captain session selected for the collection, attached to the completed manifest only after the collector finishes.
- A different session can match a member row only through an `isSelf` observation from the existing captain-coverage route and a binding over the alliance ID, provider membership version, all current member IDs, and each roster-sharing bit. The same context is verified against the captured membership envelope and selected R2 row.
- Member IDs and session keys are never written into the association fields or returned to the browser. HMAC values are not returned.
- Old snapshots without a complete proof are not retroactively attributed. Missing, stale, revoked, inconsistent, or ambiguous proof fails closed.
- Evidence is added only to existing R2 index/manifest objects; no new object family, history, OAuth identity, binding, or lifecycle is introduced. A normal alliance-card refresh does not rewrite an index containing a still-current proof, so it cannot reset that object’s existing seven-day lifecycle timer. Expired or changed-version proofs are removed when the index is next updated.
- Revocation removes the collector-session association using R2 ETag conditional writes, preserving a newer manifest if a collection publishes concurrently.

## Validation performed

The account-link, alliance-coverage, captain-persistence, private-roster-batch and event-planner API suites cover context changes, account switching, revocation races, no cross-member fallback, owner proof, and R2-only roster reads. A scheduled R2 read supplies the captured date and character rows to the same API shape consumed by the existing planner engine.

No live Scopely request or collection is performed by these tests.

## Production checkpoint

Before this isolated change, Cloudflare reported active deployment `73ff7fae-41a0-463e-905a-9096349e3073` at 100% on version `f132ddee-08cd-4e96-9b6a-ea869bf9ea8d`. The existing R2, service, and Durable Object bindings were present. Existing owner gates are unchanged. The next ordinary scheduled collection is the first opportunity for this code to emit new provenance; no manual collection is authorized.

## Checkpoint CI — 5 décembre 2026

- Current `main`: `b0b573f09843ebd38b959b499c3c7dc9d8b2e3b4`.
- Technical PR #236 is open in draft at head `46b7a44d84f3048ddfd335973d8c12b47b2bf4a6`; the branch contains only the 18 provenance, reader, test, workflow and documentation files listed in the PR.
- Focused account-link/coverage/captain persistence/private batch/API/reader suites: 92/92 locally.
- Event planner engine and Worker adapter: 120/120 on GitHub Actions run `47523877868`.
- Mobile browser checks: Chromium and WebKit succeeded on run `47523877848`.
- OAuth observation unit and Chromium/WebKit checks succeeded on run `47523877853`; trophy-history checks succeeded on run `47523877961`.
- Worker OAuth suite: 922/941. A clean worktree of the exact `main` SHA above reproduced the same 19 failures at 910/929; the failing test names are in the late/invited roster scheduler, DD9/differential budgets, R2 explorer and R2 admin UI areas.
- Invited-alliance admin suite: 169/172. Its three R2 admin UI failures are outside this diff and were already known on the current main line.
- Cloudflare still reports deployment `73ff7fae-41a0-463e-905a-9096349e3073`, version `f132ddee-08cd-4e96-9b6a-ea869bf9ea8d`, at 100%. No deployment, personal Scopely request or manual collection was performed in this checkpoint.
- PR #218 and PR #739 remain open drafts; this technical PR does not merge either one.

## Validation update — 5 décembre 2026, 14:25 Paris

- Latest technical branch head: `ed958f554f9a1ad7d8e59014cfa364f61379e3c4`. Current `main` remains `b0b573f09843ebd38b959b499c3c7dc9d8b2e3b4`.
- The R2 index refresh now avoids rewriting a same-version, still-valid proof-bearing object; otherwise a routine refresh could reset the object lifecycle timer and retain the pseudonymous proof beyond seven days. The proof expires with the existing object lifecycle; expired or changed-version records are stripped on the next ordinary update.
- The previous GitHub upload had truncated `tests/captain-persistence.test.mjs`; the file was restored byte-for-byte from the tested local source in commit `ed958f554f9a1ad7d8e59014cfa364f61379e3c4` (50,795 bytes). The exact-head Event Planner test workflow is now green (run `47524837682`); mobile browser workflow `47524837644`, OAuth observation workflow `47524837632`, and trophy history workflow `47524837631` are green.
- The six targeted provenance, coverage, captain persistence, private roster, and Event Planner roster suites pass locally (92 tests). The full Worker OAuth workflow reports 922/941, with the same 19 baseline failures reproduced on clean `main` at the checkpoint above: late/invited roster scheduling (3), DD9/differential budget expectations (5), expired-record assumptions in the R2 explorer (8), and existing R2 admin UI expectations (3). The invited-alliance admin workflow reports 169/172; the same three R2 admin UI expectations are outside this diff and fail on baseline. No new failure is attributable to this PR.
- `CAPTAIN_COVERAGE_ENABLED` remains `false` for scheduled cross-session coverage. The existing authenticated `/captain/coverage` page remains available and can attach a snapshot-scoped `isSelf` proof when a non-collector opens that page with an already-active durable session. This page performs its existing alliance-card and membership reads; it is not called by the Maddoxx roster reader. The reader itself performs R2 reads only. The primary collector session needs no coverage-page step because the completed manifest binds the exact session used by that collection.
- No production deployment, Scopely call, authentication, manual collection, flag, scope, cron, binding, or session change was made. PR #218 and PR #739 remain drafts. Next gate: publish this isolated technical PR from current `main`, then wait for the next ordinary collection and verify its proof before requesting a simple planner open on iPhone.


## Publication finale avec Maddoxx — 6 décembre 2026

La correction technique de provenance issue de la PR #236 a été fusionnée auparavant dans main au SHA c1bd43b5b2410301957463926e44438f8cbe8784. La PR #218 a ensuite été synchronisée à ce main, puis fusionnée au SHA 4a02d4f50994fe2a6e659c26c335e09bd5901028. Les formulations historiques ci-dessus qui indiquent que les PR #218/#236 restent ouvertes ou que leur publication est à venir sont remplacées par cet état final. La PR #739 reste ouverte en brouillon.

Déploiement contrôlé depuis main : GitHub Actions run 47590329778, succès après vérification du SHA exact et de la configuration existante. Cloudflare actif : deployment f5c2b010-aae7-410b-b37b-fd8b07ea8a1a, version 34df0405-6a4e-4b67-b794-3d7ab3210161, trafic 100 %. La rétention R2 et le contexte de preuve restent ceux décrits ci-dessus; aucune collecte ou requête personnelle Scopely n’a été déclenchée par la publication.

Contrôles du lecteur et de la sécurité : 163 tests ciblés locaux réussis; suites Event Planner, navigateur mobile Chromium/WebKit, laboratoire WebKit et historique trophées réussies. Les 19 échecs de la suite globale Worker OAuth et les trois échecs de l’administration R2 invitée sont hors diff Maddoxx; les mêmes échecs Worker OAuth existent sur le main précédent au run 47525366885.
