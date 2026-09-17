# Plan: Customer Defect Trends recovery — Stage 4

## Context (required)

Start only Stage 4 from fetched `origin/codex/cdt-recovery` at `1c896b172825baa9532535c1a86c43a1018472c3`. Worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`; branch: `codex/cdt-recovery-s4`. Stage 3 remains closed at merge `f82cb4206c240b7f3f3b9397441db07cd8604f4b`, PR 871, packet `a6ca239b93da23dfeb9b745e53607923c9f247a3e44db347a8200a22fd9c971d`.

The fresh-session first command passed. The handoff and transition receipt hashes match the external terminal attestation. All nine frozen planning inputs match revision 11's digest set; their absent copies were restored as untracked inputs from the kept Stage 3 worktree. Contract revision 11 remains unchanged, SHA-256 `fa95ed1f599478533952f45b4ff747fb722a58af95d9dbc465af71b95156e767`.

Authority: the frozen recovery plan and data/UI specification §Stage 4, requirements R02/R03/R06/R10/R11/R13/R15, and the user's instruction to start Stage 4 only. The canonical work-item index records current source evidence, exact paths and consumer bindings. Current inspection identifies lost complaint/comment context, unsafe plan-availability fallbacks, execution joins without complete product/check identity, a scenario-derived requirement denominator, and absent structured test detail in the case packet.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Ownership and verification | Propose revision 12 containing exact Stage 4 files and executable checks already required by the frozen scope | Revision 11 only names evidence/classification directories and omits required API, runtime, UI and shared-client work | Rebind packet/reviews; no source-data migration |
| Historical body | Cloud v2 exact page version, separately hashed retained response/content, validated version availability | Latest export with page creation time | Reacquire affected historical evidence; retain old receipts |
| Execution identity | Original run/check/attempt/plan/product identities, explicit equivalence evidence and deterministic event order | Title/Feature/tool-SHA joins or report-total expansion | Rebuild derived cells and invalidate dependent claims |
| Requirement denominator | Independent requirement inventory with supported/gap/unknown cells | Treat a test scenario list as the requirement census | Recompute coverage; retain inventory versions |
| Case compatibility | Add versioned test evidence while retaining Stage 3 case identity and six-node order | Replace lookup sidecars or put a release bundle into case context | Reader migration and pinned-version compatibility tests |
| Publication | Retained case and release bundle versions with explicit references and separate publication outcomes | Claim two pointers update atomically | Repoint validated versions; preserve failed and conflicting history |
| Evidence limits | Finite acquisition attempts for six pilots, typed permission/retention/version/identity/cap outcomes | Interpret absence or a cap as no testing | A later bounded acquisition can extend evidence without rewriting it |

## Assumptions & open questions (required)

The pilots are BCIN-6936, BCIN-6968, BCDA-9507, BCDA-8065, BCFR-4871 and BCED-4942. The queue remains data-driven. Later BCIN-9122 evidence is a required negative example, not historical validation of a 25.11 complaint. New test names describe proposed RED tests; no implementation or product acceptance is claimed by this plan.

The user authorized Stage 4 preparation. No existing Stage 4 canonical execution packet or its approval was found. `docs/agents/implementation-plans.md` requires the canonical index, passing readiness result, two independent reviews and user implementation-plan approval before code dispatch. The proposed amendment does not alter other stages, the milestone, integration target, model policy, original plan hashes or prior accepted evidence.

Provider API research is recorded in [stage4-provider-capability.md](stage4-provider-capability.md). Live access and retention are acquisition outcomes, not assumed successes. Missing historical data must remain visible with the actual attempt and next lookup. No blanket completeness claim is authorized by the acquisition budget.

## Out of scope (required)

Stage 5 or later work; all-24-metric completion; new causal proof or prevention activation; full customer/Feature recrawl; global `CURRENT.json` writes; notifications or external issue edits; merging main; unrelated QPO/CQT and prototype work; modifying frozen authority or reference bytes. Stage 4 may publish additive, validated case/bundle versions after its execution packet is approved.

## Numbered work items (required)

Canonical index: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/implementation-plan.json`. It owns exact RED/GREEN bindings, schemas, state/identity policy, paths, literal commands, rollback and dependencies.

1. **S4.1 — Complaint context and historical source acquisition:** preserve comment-101 links, explicit Confluence continuation, implicated old release folders and exact historical content; retain every bounded outcome.
2. **S4.2 — Planner availability and full identity:** remove start-time fallback, enforce run/read budgets, preserve colliding run IDs and select by complete origin/version/hash identity.
3. **S4.3 — Original execution and applicability:** consume retained original attempts, retain every state/rerun, require product/check/plan identities and reasoned applicability.
4. **S4.4 — Independent requirement and coverage cells:** produce auditable supported/gap/unknown cells, feed existing calculators and preserve classification proof gates.
5. **S4.5 — Publication and existing investigation detail:** publish exact version references; expose historical assertions, attempts, later evidence and matrix navigation within restored C.
6. **S4.6 — Acquisition and acceptance evidence:** exercise focused tests, capture six real source-attempt dossiers and desktop/mobile review, then seek evidence acceptance before Stage 4 closure.

Execute in dependency order from the canonical index. Parent stays orchestrator; bounded code slices use the loaded `implementer` role, GPT-5.6 Sol/high. The repository role file agrees with the loaded role; host runtime-resolution telemetry is unavailable and must not be claimed.

## Planning readiness reviews (required)

### Cold implementer review

Completed independently; all findings resolved at planning level, no open material findings. Canonical digest `6acd9f5eb0af3c733553e512a998e3b61fd3353ac837c75ef0cd7336893fa9ee`. Report location: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/cold-implementer-review.json`.

### Cross-stage contract review

Completed separately; all findings resolved at planning level, no open material findings. Same canonical digest as the cold review. Report location: `docs/handoffs/evidence/customer-defect-trends-recovery/s4/cross-stage-contract-review.json`.

An `open-material` finding blocks dispatch. Passing the structural checker is planning evidence only. Both report bindings are verified before user review; source/execution claims still require actual RED/GREEN and acquisition evidence.

## Stage closure gate hook (required for staged work)

The proposed `stage4-contract-amendment.json` records the literal read-only hook from this worktree: `node tools/cdt-recovery/scripts/check.mjs --stage 4 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/closure-receipt.json --evidence-root /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4`. Expected result: `cdt-stage-gate-result/v1`, stage `4`, gate `stage-evidence`, status `ready`, empty issues and exact plan/contract/approved dispatch-packet digests. Approval and the dispatch digest remain pending; no placeholder is a passing receipt.

## Stages (required for multi-stage work)

**Integration branch:** `codex/cdt-recovery`. This session is limited to Stage 4. Closure requires `ship` and `stage-done` after evidence acceptance; Stage 5 needs its own fresh root session.

### Stage 4 — Connect historical test definitions and actual executions

**Milestone:** The six pilot dossiers distinguish historical applicable tests and actual executions from later, unrelated or unavailable evidence, with auditable coverage cells.

**Branch:** `codex/cdt-recovery-s4`.

**Files touched:** Exact paths in the canonical index and proposed amendment. New domain modules have mirrored tests; no flat module collection or unowned helper files.

**Work items:** S4.1, S4.2, S4.3, S4.4, S4.5, S4.6.

**Verification — automated (blocking)**

| ID | Check | Command | Pass criterion |
|---|---|---|---|
| A4.1 | Historical sources and explicit storage extraction | `npx vitest run skills/customer-defect-trends/scripts/test/refresh/evidenceBinding.test.mjs skills/customer-defect-trends/scripts/test/evidence/complaint.test.mjs skills/customer-defect-trends/scripts/test/evidence/collect.test.mjs skills/customer-defect-trends/scripts/test/evidence/confluence.test.mjs skills/customer-defect-trends/scripts/test/evidence/lookup.test.mjs skills/customer-defect-trends/scripts/test/evidence/historicalSource.test.mjs skills/customer-defect-trends/scripts/test/evidence/historicalContent.test.mjs skills/customer-defect-trends/scripts/test/evidence/acquisitionReceipt.test.mjs skills/customer-defect-trends/scripts/test/source/search.test.mjs lib/confluence/tests/read-client.test.mjs lib/confluence/tests/version-content.test.mjs skills/customer-defect-trends/scripts/test/evidence/storageAssertions.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.2 | Planner timing and identity | `npx vitest run skills/customer-defect-trends/scripts/test/evidence/planner.test.mjs skills/customer-defect-trends/scripts/test/evidence/applicability.test.mjs skills/customer-defect-trends/scripts/test/evidence/lookup.test.mjs skills/customer-defect-trends/scripts/test/evidence/collect.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.3 | Original attempts and applicability | `npx vitest run skills/customer-defect-trends/scripts/test/evidence/execution.test.mjs skills/customer-defect-trends/scripts/test/evidence/executionStore.test.mjs skills/customer-defect-trends/scripts/test/delivery/artifact.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.4 | QA execution compatibility | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/statusAggregate.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/checkJournal.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/consumeCompatibility.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.5 | Independent requirement and analytics bindings | `npx vitest run skills/customer-defect-trends/scripts/test/evidence/coverageCells.test.mjs skills/customer-defect-trends/scripts/test/evidence/ledger.test.mjs skills/customer-defect-trends/scripts/test/evidence/lookup.test.mjs skills/customer-defect-trends/scripts/test/analytics/coverage.test.mjs skills/customer-defect-trends/scripts/test/analytics/matrix.test.mjs skills/customer-defect-trends/scripts/test/classification/evidenceRules.test.mjs skills/customer-defect-trends/scripts/test/evidence/testEvidenceSchema.test.mjs skills/customer-defect-trends/scripts/test/evidence/requirementInventory.test.mjs skills/customer-defect-trends/scripts/test/evidence/coverageAnalytics.test.mjs skills/customer-defect-trends/scripts/test/evidence/sanitize.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.6 | Case publication and pinned APIs | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/publishCaseTests.test.mjs skills/customer-defect-trends/scripts/test/investigation/casePacket.test.mjs skills/customer-defect-trends/scripts/test/investigation/caseProjection.test.mjs skills/customer-defect-trends/scripts/test/refresh/caseEvidence.test.mjs skills/customer-defect-trends/scripts/test/http/cases.test.mjs skills/customer-defect-trends/scripts/test/http/testMatrix.test.mjs skills/customer-defect-trends/scripts/test/runtime/ingestCohort.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.7 | Historical browser journeys | `env CDT_RECOVERY_BROWSER_OUTPUT=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s4 npx playwright test skills/customer-defect-trends/scripts/test/browser/recovery/applicability.spec.mjs --config=skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs --workers=1` | Exit 0; exact required tests discovered and passed; no skips |
| A4.8 | Browser state and rendering | `npx vitest run skills/customer-defect-trends/scripts/test/browser/investigation/render.test.mjs skills/customer-defect-trends/scripts/test/browser/investigation/api.test.mjs skills/customer-defect-trends/scripts/test/browser/test-evidence/state.test.mjs skills/customer-defect-trends/scripts/test/browser/recovery/discovery.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.9 | Actual CLI source adapter wiring | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/historicalAcquisitionCli.test.mjs skills/customer-defect-trends/scripts/test/runtime/historicalAcquisitionConfig.test.mjs skills/customer-defect-trends/scripts/test/runtime/historicalAcquisitionBudget.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.10 | Retained C and origins browser regression | `env CDT_RECOVERY_BROWSER_OUTPUT=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends-recovery/s4/regression npx playwright test --config skills/customer-defect-trends/scripts/test/browser/recovery/playwright.config.mjs investigation.spec.mjs origins.spec.mjs origin-observations.spec.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.11 | Stage4 capture and independent identity | `npx vitest run tools/cdt-recovery/test/evidence/stage4Capture.test.mjs tools/cdt-recovery/test/evidence/stage4Identity.test.mjs` | Exit 0; exact required tests discovered and passed; no skips |
| A4.12 | CDT and shared-client regression | `npx vitest run skills/customer-defect-trends/scripts/test tools/cdt-recovery/test lib/confluence/tests` | Exit 0; exact required tests discovered and passed; no skips |
| A4.13 | Repository regression | `npm test` | Exit 0; exact required tests discovered and passed; no skips |

The amendment expands executable argv and exact expected test titles from the canonical work-item bindings. A/E evidence roots are under the primary checkout output tree, never this managed worktree's output.

**Verification — eyeball (human, evidence pre-captured)**

| ID | What to look at | How to get there | Good result | Evidence artifact |
|---|---|---|---|---|
| E4.1 | Six cases, code/test matrix, historical assertion and original attempt | `node tools/cdt-recovery/scripts/capture.mjs --stage 4 --url http://127.0.0.1:4320/ --mode live --output-root /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/live-capture --identity /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/capture-identity.json` | A reader can explain what was tested, artifact/configuration, time and applicability; later evidence is visibly separate; actual unavailable reason and next lookup shown; C queue/six nodes preserved on desktop/mobile | Primary `output/customer-defect-trends/recovery/2026-09-15-stage4/s4/code-test-review.html`, six acquisition receipts, API/matrix hashes and PNGs |

If 4320 is unavailable, retain the failed live attempt and capture a separately identified candidate instance. Candidate evidence requires explicit acceptance as such and never counts as production-instance acceptance.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Historical versus later/unrelated evidence distinguished | A4.1, A4.2, A4.3, A4.6, A4.7, E4.1 |
| Actual executions preserve identity and applicability | A4.1, A4.2, A4.3, A4.6, A4.7, E4.1 |
| Coverage cells and unavailable searches are auditable for six pilots | A4.1, A4.5, A4.6, A4.11, E4.1 |
| Retained behavior and publication integrity | A4.4, A4.6, A4.8, A4.10, A4.12, A4.13, E4.1 |

## Rollback and evidence preservation

Revert only Stage 4-owned code and select prior validated case/bundle versions where compatible. Preserve source bytes, acquisition receipts, original attempt/rerun history and human decisions. Changed or contradicted evidence invalidates dependent derived claims; reverting a reader must not reactivate an unverified accepted testing classification. Never roll back by deleting history or rewriting global `CURRENT.json`.

## Reviewed execution bindings

See [stage4-data-contract.md](stage4-data-contract.md) for the independent requirement producer, compound identities, release deduplication, analytics adapter and raw/public digest domains. The canonical stageBinding contains the numeric acquisition protocol; S4.5 binds its v2 budget-file serialization and real CLI adapters. Limits are 120 remote requests, 900000 ms, concurrency 1, at most one retry, 30 local runs, 120 files and 128 MiB total. Every request/read/retry is charged before I/O; missing scope remains explicit.

Prepare independent capture identity after publication with:

```bash
node tools/cdt-recovery/scripts/prepare-stage4-capture.mjs --source-manifest /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/preparation/historical-source-manifest.json --publication-receipt /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/acquisition/publication-receipt.json --output /Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/capture-identity.json
```

## Ready for implementation-plan approval

Structural readiness is `ready:true` with no issues; proposed revision12 validates with no contract-schema issues. The active revision11 is unchanged. Both independent reports bind canonical index `6acd9f5eb0af3c733553e512a998e3b61fd3353ac837c75ef0cd7336893fa9ee`; the candidate revision12 contract hashes to `676ee7c4a89a0c83b9441bb23b166d33bc3f5de2c7b90e6127c7d670672e587c`. Approval applies to this six-item index, the hash-bound focused data/provider specifications and the exact amendment proposal. Product implementation and A/E evidence have not begun.
