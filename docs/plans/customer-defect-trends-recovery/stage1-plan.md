# Plan: Stage 1 — Restore coherent live release data and original correctness

## Context

Stage 1 implementation was approved by `user-message:2026-09-13-approve-stage1-packet` and is implemented. The live inventories now contain the same 31/19/8 members with population 942; 1,355 domain tests and 12 browser journeys pass. Human E1.1/E1.2 evidence acceptance remains pending. The Stage 0 terminal attestation, installed workflow proof, source data and foreign work were verified. Stop after Stage 1 closure.

The canonical index is [implementation-plan.json](../../handoffs/evidence/customer-defect-trends-recovery/s1/implementation-plan.json), with exactly S1.1–S1.5, S1.G1, S1.Q1, and S1.Q2. It supplies executable work-item contracts; [data and UI implementation](data-and-ui-implementation.md#stage-1--correct-persisted-release-reads-legacy-migration-and-refresh-invariants) supplies the full acceptance fixtures. All existing owner paths and source hashes were checked in this worktree at base `66c04fb676abe68b83ad795639195b7bdf4b2ece`.

Baseline source evidence before implementation: `http/serve.mjs` returned the manager projection untouched for a default request and called the bundle projection for explicit selection. Bundle projection gated Feature rows on full-inventory. The publisher protected only prior full-inventory bundles. The post-assessment projection/export order was already correct and was preserved; persisted evidence-change conflict handling required a separate correction.

Entry production evidence is in `live-baseline.json`: snapshot `2026-09-08T08-05-54-444Z` held 25.12 v2 partial version `2a6d62130aebd8deb7621bf3` with 31 persisted Feature keys but zero displayed rows; 25.11 had 19 and 25.08 had 8. The implemented, reviewed upgrade selects v3 partial `5c0421fb3884017517eb5367` with identical 31 members, preserving the v2 bytes and unknown certification. The original 25.11/25.08 versions and default 25.08 selection remain. No recrawl was used. Current evidence is `live/reconciliation.json` and `release-reconciliation.html` under the primary evidence root.

The parent executed 160 existing domain tests in 22 files with zero failures/skips (`baseline-domain-tests.json`). This establishes a fresh diagnostic baseline, not coverage of new assertions. Reuse remains conditional on complete independently reviewed dependency manifests.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Default selection | Persisted manager featureRelease, with persisted features.release fallback; explicit request overrides | Hardcode newest/25.12 | Low reader change, potentially large population mislabelling; rejected |
| Partial inventory | Explicit validated v3 inventory/evidence readiness | Trust every partial v1/v2 bundle | New version required; retain original bytes and rollback pointer |
| Live 25.12 recovery | Preserve captured v2 artifacts; validate and create v3 metadata candidate | Re-crawl or re-publish legacy sidecars | Avoid source drift; conversion can be rolled back by prior version |
| Certification | Missing query/test provenance remains unknown/withheld | Invent receipts or measured zero | No silent upgrade; later acquisition may create a new version |
| Refresh order | Preserve existing post-assessment projection/export unless final consumer test fails | Rewrite based on superficial call-order reading | Low; regression evidence must justify any production change |
| Evidence | Immutable existing bytes plus dependency-bound reuse | Re-capture all unchanged evidence | Preserve provenance; rerun only affected claims |

## Assumptions & open questions

No unresolved product choice remains. The original canonical index and approval are preserved; technical ownership and exact observed test-name amendments are recorded in `dispatch-packet-final.json` with contract revision 6. Historical Stage 0 approval is not used as Stage 1 approval. Evidence acceptance, gate, integration and terminal handoff remain separate steps.

The explicit v2-to-v3 conversion is the bounded response to newly observed live state: reuse the validated captured artifacts, validate release identity and unique membership, retain original artifact/source digests, mark absent receipts unknown, and publish only a new content-derived version under the existing lock/pin checks. v1 25.11/25.08 full bundles remain unchanged. Preserve existing cohort.sourceDigests in its original domain; record raw input-byte SHA in migration.sourceDigests separately from manifest.artifacts digestOf(parsedArtifact). Stage1 partial v3 allows inventory reads only: captured analytics bytes remain preserved, numeric metrics require existing full-inventory certification. Legacy migration remains fixture/CLI capability for missing-pointer cases, with default dry-run.

## Out of scope

Stages 2–7, redesigned navigation or C layout, metric formula completion, historical test acquisition, fresh whole-portfolio crawl, external actions, auto-acceptance, protected-branch merges and foreign QPO/CQT work. Preserve Statistics, existing investigation slots, both integration branches, all initial staged/unstaged/untracked foreign bytes. Parent's `initial-index.txt` and `protected-worktree-manifest.json` bind that protection.

## Numbered work items

1. **S1.1 — one production selected-release reader** (R06/R09): extract createPublishedReadOptions, exercise default/explicit real disk reads, exact selected context, corruption, legacy discovery, retained pins and lineage-only state. Fixture default 25.12 is separate from live default 25.08.
2. **S1.2 — provenance-preserving migration and conversion** (R06/R09): pure legacy candidate/reconciliation plus explicit dry-run/publish runtime/CLI; also buildValidatedReleaseUpgradeCandidate for existing partial v2. Wrong release, duplicate keys, malformed PRs and stale dependency pins block publication. Withhold unbound analytics. Never rewrite original v2 bytes.
3. **S1.3 — v3 inventory/readiness and compatible consumers** (R06/R09): validate count/member/source binding, preserve explicit v1/v2 behavior, independent readableInventory/readableMetrics, additive shared context envelope (snapshot/review/lineage/release/bundle, case null, actual definition policy or null), exact retained-context detail reads and explicit 409 routing, and retained last readable pointer after required failure. Optional gaps never hide a valid census.
4. **S1.4 — calendar, population and reviewed-history regressions** (R01/R05/R06): retain all twelve months/year boundary/raw labels/idempotency; full comments/changelog for Done and reopened records including comment101; earliest valid mapped completion and current-status denominator; removal/reentry, human conflict and crash/resume guarantees. Final projection/export must bind finalized hashes. Add RED tests for missing guarantees and change only reproduced failures; existing passing behavior is preserved.
5. **S1.5 — source/API/browser reconciliation and bounded closure** (R01/R05/R06/R09): real persisted desktop/mobile journeys, three live inventory member diffs, source/context hashes, isolated pointer rollback evidence; user release-data acceptance, Stage 1 integration/handoff through ship and stage-done, then stop.

Dispatch S1.1 first with full-inventory fixtures and its exact first-load equivalence filter (25.12 and 25.08 defaults); S1.3 schema/readiness depends on S1.1; S1.2 migration depends on S1.3. S1.5 executes the entire HTTP regression contract after both. Canonical IDs retain S1.1–S1.5 order but the typed dependency graph governs execution. S1.4 is independent and may run in parallel under disjoint ownership. No cyclic item edge implies authorization to use an unimplemented contract.

## Planning readiness reviews

### Cold implementer review

Completed by `/root/stage1_cold_review`. Six findings cover all work items; material findings are resolved in the proposal. The primary `cold-review.json` binds canonical index digest `839b8e591304e9ace0366b09ab2f552b1791a12ebb6b6d0b0c8d213c8fbcf77a`. This is planning review, not implementation verification or user approval.

### Cross-stage contract review

Completed by `/root/stage1_cross_review`. Five findings are resolved in the proposal, covering DTO/context compatibility, sequencing, digest provenance, test discovery and evidence gates. Primary `cross-review.json` binds the same canonical index digest. The reviewer independently verified the live reader populations and 33 source/pointer hashes.

## Stage closure gate hook

The authoritative executable hook, including its exact typed expected result and digests, is in the primary `closure-dispatch-packet.proposed.json`. The entry packet is `dispatch-packet-final.json`; entry validation passed. The closure packet adds observed ownership, topology and installation bindings. Its inventory-dependent digest is deliberately stored outside the repository rather than embedded in a file that contributes to that same inventory. Never execute the final gate before user evidence acceptance. The literal invocation is:

```json
{
  "argv": [
    "node",
    "tools/cdt-recovery/scripts/check.mjs",
    "--stage",
    "1",
    "--contract",
    "docs/plans/customer-defect-trends-recovery/execution-contract.json",
    "--receipt",
    "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/stage-receipt.json",
    "--evidence-root",
    "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1"
  ],
  "cwd": "/Users/xuyin/.codex/worktrees/a2cf/qa-skills",
  "contractPath": "docs/plans/customer-defect-trends-recovery/execution-contract.json",
  "receiptPath": "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/stage-receipt.json",
  "evidenceRoot": "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1"
}
```

## Stages

**Integration branch:** `codex/cdt-recovery`.

### Stage 1 — Restore coherent live release data and original correctness

**Milestone:** All three acquired release inventories are independently readable from persisted bundles, and refresh/calendar behavior preserves the correct population and reviewed history.

**Branch:** `codex/cdt-recovery-s1`.

**Files touched:** exact greenChange paths in the canonical index. No directory-wide permission. S1.3 also owns existing `http/pin.mjs`, `http/reads.mjs`, `http/router.mjs` and proposed `http/releaseContext.mjs`: context-bearing manager/metric clients send URL-encoded JSON `context`; stale_context preserves expected/actual and returns409, malformed context returns400, missing metric404. Retain legacy top-level fields and bundle-only stale_release_selection code at409. No deferred Stage2 fix is needed for Stage1 pin safety. Additional entry ownership amendment must include `scripts/cli.mjs`, HTTP/runtime/migration modules, `static/render-feature-details.mjs`, mirrored tests and the Stage 1 plan/evidence projections; existing Stage 1 roots do not authorize all of these. Any extra code owner needs a packet amendment first.

**Work items:** S1.1, S1.2, S1.3, S1.4, S1.5, S1.G1, S1.Q1, S1.Q2.

**Verification — automated (blocking)**

| ID | Check | Literal command | Pass criterion |
|---|---|---|---|
| A1.1 | Production disk, migration, bundle/readiness | `npx vitest run skills/customer-defect-trends/scripts/test/http/releaseSelectionContract.test.mjs skills/customer-defect-trends/scripts/test/http/releaseSelectionFailures.test.mjs skills/customer-defect-trends/scripts/test/migration/legacyRelease.test.mjs skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs skills/customer-defect-trends/scripts/test/refresh/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/projection/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseReadiness.test.mjs` | Named packet tests discovered; zero failures/skips; exact 2/1/1 fixture members and retained pointer negatives |
| A1.aux | Calendar/source/refresh/history | `npx vitest run skills/customer-defect-trends/scripts/test/series skills/customer-defect-trends/scripts/test/clock skills/customer-defect-trends/scripts/test/source skills/customer-defect-trends/scripts/test/refresh` | Zero failures/skips, final hashes and history asserted, all12 months/population reconciliation |
| A1.2 | Entire CDT domain | `npx vitest run skills/customer-defect-trends/scripts/test` | Exit 0; actual discovery recorded; zero failures |
| A1.3 | Persisted browser | `env CDT_RECOVERY_BROWSER_OUTPUT=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s1 PLAYWRIGHT_JSON_OUTPUT_FILE=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s1/report.json npx playwright test skills/customer-defect-trends/scripts/test/browser/recovery/release-data.spec.mjs --config=skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs --workers=1 --reporter=list,json --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s1/test-results` | All six exact browser titles in both recovery-desktop/recovery-mobile; no successful-route interception, no failures/skips |

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Falsifiable good result | Evidence |
|---|---|---|---|---|
| E1.1 | Three inventories and calendar population | Open primary `release-reconciliation.html` with candidate served URL and source hashes; production `http://127.0.0.1:4320/` only after actual identity binding | 25.12 visible as captured with unknown certification; 25.11/25.08 retain independent members and revisions; labels distinguish known zero, missing, failed and lineage-only; desktop/mobile readable; Statistics and C preserved | HTML, API hashes, desktop/mobile PNGs and exact member diff under primary s1 |
| E1.2 | Mobile inventories, history and failure states | Open mobile captures in primary `release-reconciliation.html`, with linked `rollback-reconciliation.json` and final-history receipt | All three inventories and certification reasons remain readable without clipped content; source/history pointer trace retains immutable versions and reviewed history | Mobile PNGs/API hashes plus linked isolated rollback and history receipts |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All three acquired release inventories independently readable from persisted bundles | A1.1, A1.3, E1.1, E1.2 |
| Refresh/calendar preserves correct population | A1.aux, A1.2, E1.1 |
| Refresh/calendar preserves reviewed history and failure safety | A1.1, A1.aux, A1.2, E1.1, E1.2 |

## Evidence, reuse and rollback

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/`. Mutable runs and captures never use worktree output. Browser results use primary `output/playwright/customer-defect-trends-recovery/s1`. Canonical pathIndex evidence paths are proposed sanitized tracked receipts containing hashes/provenance only; no raw customer data is committed. Reuse the S0 accepted baseline and newly captured domain baseline only when complete input manifests show unchanged dependencies; original bytes and acceptance references stay immutable. Every changed claim receives targeted fresh evidence.

Before any publication, reconcile all three current bundles and source hashes. Live dated 31/19/8 counts are observed anchors, never fabricated current-authority assertions. The known 25.12 capture eliminates recrawl and legacy migration publication; validate an explicit v3 metadata candidate dry-run and preserve original v2 version. Failure leaves current pointer unchanged. A rollback uses a validated pointer selection, never manual JSON history replacement. If lineage or decisions advanced, regenerate derived data against newer history rather than restoring old lineage. Final acceptance cannot substitute an isolated candidate for an unrelated 4320 server.
