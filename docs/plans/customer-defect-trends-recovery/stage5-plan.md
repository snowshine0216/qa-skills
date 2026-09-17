# Plan: Customer Defect Trends recovery — Stage 5

User approval: `user-message:2026-09-16-approve-and-implement-stage5` accepted this focused plan, D5-STATS, D5-BUDGET, D5-SKIPS, and the prospective contract amendment. Execution contract is now revision 14. Dispatch packet digest `8ce96954f38b4efeb89959707d2f9cb58ce0a9294204b06ba63eead670f0fb7d`. This document is no longer a preparation-only draft.

## Context (required)

Stage 4 closed into `codex/cdt-recovery` at `b7edd0db2`. Stage 5 uses `codex/cdt-recovery-s5` and keeps `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`. The active execution contract is revision 14. This focused plan and [canonical work-item index](stage5/implementation-plan.json) are the approved Stage 5 execution bindings. They are not a fulfillment receipt.

Current source inspection on 2026-09-15 establishes: `analytics/compute.mjs:windowOf` stamps blanket `mature:true`; `analytics/assemble.mjs:completeMetricSet` takes the first duplicate ID; `executionMetrics.mjs:buildExecutionMetrics` filters completed attempts before both denominators; `runtime/ingestBundle.mjs:analyticsForBundle` passes `sources.input` directly and adds PR proxy churn; `analytics/summarize.mjs:summarizeMetrics` omits readiness and missingness; `manager-events.mjs:onMetricOrFinding` commits the returned drawer without checking whether release selection changed. HTTP metric reads already implement pinned release contexts: preserve and extend them. Stage 4 `evidence/coverageAnalytics.mjs:buildCoverageAnalyticsInput` already rejects pooling incompatible evidence scopes: preserve it. Stage 2 source-observation projection already exists: preserve it.

Parent's diagnostic focused baseline executed 228 tests with no failures or skips. These tests do not establish Stage 5 fulfillment. Current contract titles `24 metric inventory` and `source to UI calculations` are not discovered test identities. Replace them prospectively with the exact titles and paths in the index. Proposed new test identities must first be authored and discovered during RED; they are not claimed as existing passes.

Authority: main recovery plan Stage 5; `quantitative-implementation.md` sections 1–5 and 7; `requirements-and-evidence.md`; Stage 4 transition receipt and coverage data contract. Sources are retained under the primary checkout. Source audit currently finds 28/30 Stage 4 family rows not attempted, two incomplete planner captures, no independently complete requirement inventory, and no artifact-backed release census. August 2026/26.09 attempts cannot certify historical 25.11 coverage. Every acquired release must still display all 24 explicit dispositions.

## Decisions likely to change (required)

| Decision | Proposed choice | Alternative | Reversal cost |
|---|---|---|---|
| D5-STATS: uncertainty | Implement the companion specification's conservative simultaneous exact-binomial bounds only for a justified predeclared independent Bernoulli design. One comparison uses global alpha .05 over two arm intervals (per-arm .025); four confirmatory hypotheses use global alpha .05 over eight arm intervals (per-arm .00625). Finite descriptive census and ineligible designs retain exact tables with `inference-not-eligible`, without a sampling interval. Outcome-informed choices stay exploratory. | A separately specified design-appropriate method, approved before implementation. | Change numeric helper, method version, fixture results and all dependent bundle digests. |
| D5-BUDGET: supplemental attempts | Reuse hash-verified Stage 3/4 sources first. Execute only [source-attempt-proposal.json](stage5/source-attempt-proposal.json): exact retained files and3 known Confluence history/body candidates,6 nominal requests,12 maximum including one retry each,180 seconds,concurrency1,no continuation/redirect. The discovery checkpoint produces any later exact locator/scope/budget proposal. Missing adapters remain not-attempted. | Authorize a separately bounded source scope after locator inventory. | New receipt lineage and source-readiness revisions; original captures remain immutable. |
| D5-SKIPS: root regression | Reuse only the Stage 4 approved exact 20 unrelated hash-bound skips for Stage 5 `npm test`, subject to unchanged file/fullName/source digest and guard reason. All Stage 5 mandatory tests must execute and pass with zero skips. | Execute the skipped corpus cases under their required environments. | Evidence recapture only. The Stage 4 A4.13 exception does not automatically authorize this proposal. |
| Contract ownership/checks | Replace Stage 5's two directory-only owners with the index's exact code/test/capture paths, and bind A5.1–A5.8 below. | Keep r13 unchanged, which cannot dispatch required runtime/projection/browser/capture work. | Prospective contract revision and packet rehash; predecessor evidence stays unchanged. |

## Assumptions & open questions (required)

D5-STATS, D5-BUDGET and D5-SKIPS require the parent's authority reconciliation and user decision where unresolved. The source inventory is acquisition work; missing source fields must not be disguised as a policy decision or a searched absence. An unavailable-after-search disposition requires actual bounded search evidence and an accepted limitation at closure. A mandatory source field still not-attempted remains open. `customer-first-discovery-share` is the existing explicitly deferred exception; no new first-discovery definition or acquisition is authorized.

## Out of scope (required)

Stage 6 mechanism/action lifecycle and new findings destination redesign; preventive trials; external writes; new source-of-truth release census inferred from the six pilots; QPO/CQT changes; main merge. Preserve Statistics, Customer origins, independent Feature inventories, investigation C hierarchy, human decisions, removals/conflicts and idempotent publication.

## Numbered work items (required)

1. **S5.1 — Typed evidence inputs and acquisition readiness.** Validate exact scope, canonical identities, per-member maturity, field provenance and raw canonical receipt mapping. Keep I/O at the runtime boundary and existing coverage adapter.
2. **S5.2 — Correct denominators, proof and comparison gates.** Correct all-attempt infrastructure denominator; retain completed applicable detection denominator, independent Q, overlap/union and mature census gates. Separate canonical delivery churn from captured PR proxy. Preserve CDA proof joins. Implement the proposed uncertainty policy only after D5-STATS is resolved.
3. **S5.3 — Persist and serve the 24 canonical results.** Assemble captured evidence through ingest; version definition/calculation changes; round-trip source readiness, memberships and comparison metadata through actual disk readers and pinned manager/detail endpoints.
4. **S5.4 — Metric and comparison presentation.** Preserve Statistics and route/navigation context. Show all 24 status/readiness rows, exact member drawers and comparison eligibility; invalidate stale drawers on release switch and preserve mobile readability.
5. **S5.5 — Real source attempts and complete fulfillment evidence.** Execute declared bounded reads, reconcile every source→field→calculator→bundle→API→UI path for all 24 IDs and three releases, capture desktop/mobile evidence, close Stage 5 only through its approved closure workflow.

The index gives exact ownership, RED/GREEN inputs/assertions, contracts, failure behavior, dependencies and rollback. No additional work-item IDs are introduced. Implementers receive only the approved packet. S5.1–S5.4 can use hermetic inputs while S5.5 requires real provenance and genuine dispositions.

## Planning readiness reviews (required)

### Cold implementer review

Completed independently in [cold-implementer-review.json](stage5/cold-implementer-review.json). The reviewer resolved the gate, acquisition-entry, capture and cutoff-allowlist findings against revision 2. Only D5-STATS, D5-BUDGET and D5-SKIPS remain open; planned RED/GREEN tests are not executed product evidence.

### Cross-stage contract review

Completed separately in [cross-stage-contract-review.json](stage5/cross-stage-contract-review.json). The inference-axis and closure-consumer findings are resolved at planning level. The review verified the 76-file ownership union, current adapter limits, per-case cutoffs, and the 36-file local replay allowance. The three policy decisions remain open.

`open-material` blocks implementation. Checker output in `stage5/readiness.json` records current blockers; it is not approval.

## Stage closure gate hook (required for staged work)

The canonical index records a literal executable hook: `node tools/cdt-recovery/scripts/check.mjs --stage 5 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5/closure-receipt.json --evidence-root /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5` from the kept worktree. Expected schema is `cdt-stage-gate-result/v1`, status `ready`, gate `stage-evidence`, stageId `5`, exact approved plan/packet/contract SHA-256 and empty issues. Current expected packet digest is null because no approved packet exists. Parent must freeze exact digests in the approved dispatch packet; null is an intentional preparation blocker, never a wildcard. Implement verifies presence; ship/stage-done executes the argv only after tests, captures and user acceptance. Missing digest, nonzero exit or mismatch blocks closure.

## Stages

**Integration branch:** `codex/cdt-recovery`. Stage 5 branch: `codex/cdt-recovery-s5`. Keep the existing worktree; no main merge.

### Stage 5 — Complete the quantitative metric and comparison surfaces

**Milestone:** All 24 metric IDs have tested production presentation and real source-attempt dispositions, and eligible release/surface comparisons reconcile to their exact populations.

**Work items:** S5.1, S5.2, S5.3, S5.4, S5.5. **Files touched:** exact `greenChange.files` union in the canonical index. Directory grants do not substitute for that set.

**Verification — automated (blocking)**

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| A5.1 | Scope, source readiness and all calculator contracts | `npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/delivery/churn.test.mjs skills/customer-defect-trends/scripts/test/delivery/diff.test.mjs skills/customer-defect-trends/scripts/test/evidence/acquisitionReceipt.test.mjs` | Exit 0; exact S5.1/S5.2 test titles in index discovered and passed; zero mandatory skips. |
| A5.2 | Persisted production consumers | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/ingestBundle.test.mjs skills/customer-defect-trends/scripts/test/projection/quantitative.test.mjs skills/customer-defect-trends/scripts/test/projection/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/http/metrics.test.mjs` | Exit 0; 24 distinct IDs for each persisted release; all exact member/source hashes and pin assertions pass. |
| A5.3 | Metric render and request state | `npx vitest run skills/customer-defect-trends/scripts/test/browser/render-metrics.test.mjs skills/customer-defect-trends/scripts/test/browser/metric-state.test.mjs` | Exit 0; no stale selected-release drawer, dropped reasons or misleading proxy label. |
| A5.4 | Persisted browser metric journeys | `env CDT_RECOVERY_BROWSER_OUTPUT=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s5/metrics npx playwright test --config skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs metrics.spec.mjs --reporter=list` | Four named journeys plus comparison journey discovered in both desktop/mobile projects; zero failures/skips. |
| A5.5 | Fulfillment and capture rejection tests | `npx vitest run tools/cdt-recovery/test/evidence/stage5Capture.test.mjs tools/cdt-recovery/test/evidence/stage5Fulfillment.test.mjs tools/cdt-recovery/test/evidence/gateClosure.test.mjs` | Reject missing/duplicate metric, unattempted mandatory source, mismatched original digest, fabricated population and expected-as-observed asset identity. |
| A5.6 | Retained navigation/investigation behavior | `env CDT_RECOVERY_BROWSER_OUTPUT=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s5/regression npx playwright test --config skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs origins.spec.mjs investigation.spec.mjs applicability.spec.mjs` | Exit 0, all discovered tests execute; no regression of preserved surfaces. |
| A5.7 | Repository regression | `npm test` | Exit 0; D5-SKIPS governs only an explicitly approved exact skip census; all Stage 5 mandatory titles passed. |
| A5.8 | Real acquisition CLI boundary | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/metricAcquisition.test.mjs` | Exact two acquisition titles execute; dry-run zero reads, real adapters bounded, original receipts/checkpoint preserved and no publication. |

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to inspect | How to get there | Specific good result | Evidence |
|---|---|---|---|---|
| E5.1 | All metric dispositions and member drawer | Actual `http://127.0.0.1:4320/statistics`, select 25.12→25.11→25.08 while drawer open; open each status class and numerator/denominator | Every release exposes 24 IDs; measured/proxy/withheld/deferred and acquisition status are legible; scope, unknowns and next action explain absent data; old drawer never appears under a new release; all members browse beyond first visible rows. | Primary s5 `metric-review.html`, API responses, trace, desktop 1440×1000 and mobile 390×844 PNGs. |
| E5.2 | Eligible comparison and actual noneligible populations | Statistics comparison section for selected release/surface; open four cells and exclusions | Exact numerator/denominator rows match members; overlapping surfaces disclose multi-label totals; unsupported comparisons remain explicit; confidence/multiplicity/unbounded labels are readable. Hermetic eligible demonstration is visibly distinguished from actual release evidence. | Primary s5 `comparison-review.html`, exact table/member JSON and both viewports. |

A failed 4320 attempt remains evidence. Candidate-isolated capture can demonstrate implementation, but requires explicit acceptance as such and cannot be relabelled production-instance acceptance. Do not restart 4320 or replace production CURRENT to obtain screenshots.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All 24 metric IDs tested through production presentation | A5.1, A5.2, A5.3, A5.4, E5.1 |
| Real source-attempt dispositions | A5.1, A5.5, S5.5 fulfillment receipt, E5.1 |
| Eligible release/surface comparisons reconcile to exact populations | A5.1, A5.2, A5.4, A5.5, E5.2 |
| Retained surfaces remain usable | A5.6, A5.7, A5.8, E5.1 |

## Compatibility and rollback

Version changed metric definitions and calculation policy; retain old bundles and explicit legacy reads. Legacy absent readiness becomes not-attempted/legacy-metadata-missing, never captured-complete. Older certified numeric definitions remain labelled with original version and cannot pool with current definition. Invalid new bundle validation leaves prior valid pointer intact. Revert Stage 5 code and select prior validated bundle versions without erasing source bytes, original receipt IDs, human decisions, case versions or comparison policy history. Stage 6 receives the selected version's exact evidence and cannot reinterpret accepted lineage as CDA proof.

## Review revision 2 — concrete execution bindings

Initial plan/index and independent reviews are archived under primary s5/preparation/planning-r1. Both independent reviewers rechecked this revision and resolved the mechanical gaps in their reports. The current canonical index digest is `1e7d7d9559c2a8f85d145543ae9c1a8a2a72a3378ae356c5ac3c4904ba71ac44`.

- Metric statuses remain the existing five-value enum. `comparison.uncertainty.eligibility={status:not-evaluable,reason:inference-not-eligible}` preserves a computed descriptive table.
- `closureOutcomes.mjs:closureEvidence` loads and verifies the same fulfillment artifact bound inside effective E5.1/E5.2 receipts, calls `validateStage5Fulfillment`, and contributes its result to `closureValidationOutcomes` and approval eligibility. Actual gate tests reject missing/tampered/unattempted fulfillment even when generic receipts pass.
- The exact acquisition CLI, manifest/config schema, existing Confluence adapters, charged transport and persisted source→assembler handoff are in `S5.5.contract.acquisitionEntry`. The first-pass checkpoint is discovery only; unknown later source scopes are an explicit research prerequisite and cannot close acquisition.
- Capture argv and independently prepared expected identity are in `S5.5.contract.captureEntry`; actual spec titles are `S5-METRIC-FULFILLMENT`→E5.1 and `S5-COMPARISON-POPULATIONS`→E5.2 in both recovery-desktop/recovery-mobile. Candidate fixtures remain distinct from live acceptance.
- Prospective complete Stage5 ownership/check replacement is [contract-amendment.json](stage5/contract-amendment.json); execution-contract remains r13.

Exact skip census: `docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/skip-policy-proposal.json`, SHA-256 `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`. Its20 rows remain a Stage5 approval proposal. Root test command-local environment is `CLARIFICATION_RECALL_CORPUS_GATE=1 GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=maintenance.auto GIT_CONFIG_VALUE_0=false`; no global configuration change. Mandatory supplemental whitespace command remains `git diff --check` with exit0; it is not misrepresented as a discovered test.

## Source authority resolution — 2026-09-16

The three mandatory source families the first-pass discovery left `not-attempted` were resolved as follows. Evidence root `EV=/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5`; every artifact below is hash-bound inside `EV/closure-receipt.json`.

| Contract field | Receipt kind | Resolution | Evidence |
|---|---|---|---|
| diff and predecessor inventory | `product-manifest` | **Attempted and captured.** Registry of record is `https://jfrog.internal.microstrategy.com/artifactory/mstr-maven-manifests-local`, GA pins under `GA/com/microstrategy/<branch>/<artifact>/<version>/<artifact>-<version>.json`. 20 bounded GETs, 10 manifests retained (web-dossier + BIWeb for m2507, m2508, m2510, m2511, m2512), body shape `component → {version, commit_hash}`. Predecessor rule: immediate prior GA branch (25.08←25.07, 25.11←25.10, 25.12←25.11); 25.07/25.10 are predecessors only. Credential `JFROG_TOKEN` from the operator shell, value never persisted. | `EV/acquisition/registry/{registry-attempt.mjs,receipts.json,source-index.json,attempt-log.json,README.md}` |
| coverage instrumentation or typed unavailability | `coverage-instrumentation` | **Typed unavailability, user-accepted.** No line-level instrumentation report tied to a delivered artifact exists: retained corpus (RP5 inspection) has none; 7 registry searches (`jacoco*`, `*.lcov`, `lcov*`, `coverage*.xml`, `*istanbul*`, `cobertura*`, `clover*`) hit only third-party remote caches; owner confirmed. First-pass `coverage-instrumentation` receipts (qa-browser-test scenario manifests) are excluded from this field because they are not line instrumentation. `changed-code-coverage` presents `unavailable-after-search / source-unavailable` for all three releases. | `EV/acquisition/limitations/{build-limitations.mjs,receipts.json,attempt-log.json}`, `EV/fulfillment/limitations.json` |
| exposure or typed unavailability | `exposure-source` | **Typed unavailability, user-accepted.** No compatible occurrence/exposure feed (unit + scale) exists; corpus names Pendo / `window.telemetry` without endpoint and ServiceNow case IDs without counts; owner confirmed. `exposure-normalized-incident-rate` presents `unavailable-after-search / source-unavailable` for all three releases. | same as above |

User acceptance reference: cursor-chat 2026-09-16T12:24+08:00, "i think instrumentation and exposure is a limination and we can enhance later, make sure it's documented somewhere and refresh handoff". Registry authority reference: cursor-chat 2026-09-16T12:17+08:00.

Enhancement path (out of Stage 5 scope, not started): (1) publish a per-build JaCoCo/Istanbul report keyed by the GA manifest `commit_hash`, then re-run the Stage 5 acquisition so `coverage-instrumentation` becomes `captured`; (2) expose a per-release usage feed (upgrade attempts / sessions / tenants with declared unit and scale) plus an occurrence join, then re-run for `exposure-source`. Both re-runs flow through `EV/fulfillment/build-fulfillment.mjs` unchanged; no relabelling is involved.

Resulting fulfillment (`EV/fulfillment/stage5-fulfillment.json`, SHA-256 `be708545ecf6d518749654837d5c74e522f913c0cf8537d83acd5246152a15f2`): 72 rows = 63 `captured-complete`, 6 `unavailable-after-search` (accepted), 3 `deferred` (`customer-first-discovery-share`); `validateStage5Fulfillment` valid with zero issues.
