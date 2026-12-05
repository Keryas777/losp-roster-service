# Maddoxx account-link provenance — isolated publication

## Scope

This change ports only the R2 account-link evidence and the authenticated personal-roster reader from the existing Maddoxx draft to current `main`. It does not merge or publish the planner UI changes in PR #218 or the MSF entry changes in PR #739.

The planner's existing owner gate, captain cookie, encrypted grant, refresh coordinator, scopes, cron, collector account selection, R2 bucket, and Durable Objects remain in use. The roster endpoint reads the latest approved R2 snapshot and reports zero upstream calls. It does not fall back to a live Scopely roster request or to a different member row.

## Proof and expiry rules

- The preferred proof is a purpose-separated HMAC of the exact durable captain session selected for the collection, attached to the completed manifest only after the collector finishes.
- A different session can match a member row only through an `isSelf` observation from the existing captain-coverage route and a binding over the alliance ID, provider membership version, all current member IDs, and each roster-sharing bit. The same context is verified against the captured membership envelope and selected R2 row.
- Member IDs and session keys are never written into the association fields or returned to the browser. HMAC values are not returned.
- Old snapshots without a complete proof are not retroactively attributed. Missing, stale, revoked, inconsistent, or ambiguous proof fails closed.
- Evidence is added only to existing R2 index/manifest objects; no new object family, history, OAuth identity, binding, or lifecycle is introduced. Existing seven-day retention bounds the evidence.
- Revocation removes the collector-session association using R2 ETag conditional writes, preserving a newer manifest if a collection publishes concurrently.

## Validation performed

The account-link, alliance-coverage, captain-persistence, private-roster-batch and event-planner API suites cover context changes, account switching, revocation races, no cross-member fallback, owner proof, and R2-only roster reads. A scheduled R2 read supplies the captured date and character rows to the same API shape consumed by the existing planner engine.

No live Scopely request or collection is performed by these tests.

## Production checkpoint

Before this isolated change, Cloudflare reported active deployment `73ff7fae-41a0-463e-905a-9096349e3073` at 100% on version `f132ddee-08cd-4e96-9b6a-ea869bf9ea8d`. The existing R2, service, and Durable Object bindings were present. Existing owner gates are unchanged. The next ordinary scheduled collection is the first opportunity for this code to emit new provenance; no manual collection is authorized.
