# QA-plan-orchestrator Static Streamlined v6 Execution Plan

> **For agentic workers:** REQUIRED SUB-SKILLS: use `superpowers:executing-plans`, `superpowers:subagent-driven-development`, and `superpowers:test-driven-development`. Do not pause between stages; the operator approved continuous execution of all profiles.

**Status:** Approved for continuous execution on 2026-08-05.

**Goal:** Implement and run the BCIN-8194 static streamlined v6 experiment for all three fixed profiles (S4, S5, and S6), then report comparative comprehensiveness, scenario coverage, elapsed time, calls, and exact-or-estimated token cost.

**Architecture:** Add an experiment-only benchmark beside v4 and v5. It imports portable frozen baselines, mechanically expands a source-anchored coverage matrix, pins one immutable call sequence per profile, writes every call through the shared run-trace format, and applies two independent blind semantic evaluations to each measured repeat. No content-driven router, production phase removal, publication, notification, or source refetch is part of v6.

**Tech stack:** Node.js ESM, JSON/Markdown fixtures, SHA-256 identity binding, JSONL run traces, Vitest, the shared dashboard at `http://127.0.0.1:4317/`, and Codex subagents for the declared generation/evaluation calls.

## Global constraints

- Feature is exactly `BCIN-8194`.
- Preserve Jira, Confluence, GitHub/PR, Figma, wiki, and XF source families byte-for-byte with source snapshot digest `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`.
- Preserve boilerplate digest `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`.
- Run one pilot and three measured repeats for each of S4, S5, and S6. The design’s stop-at-first-pass transition is overridden for this execution by the operator’s request to run all profiles; no other exit gate changes.
- S4 has exactly four generation calls, S5 exactly five, and S6 exactly six. There are no retries or content-driven branches within a trial.
- Evaluation calls are instrumented separately and excluded from generation-call counts.
- Two blind evaluators independently score all 53 reference scenarios per measured repeat; the deterministic conservative join owns the experiment score.
- Keep official golden status `unscored`; the 100-point analyst score is explicitly experimental.
- Record missing usage as unmeasurable, never zero. Estimated tokens must identify the estimator; exact counters must identify the runtime source.
- A pilot blocks repeats only for profile/source/template/prompt/registry identity, output schema, call order, missing artifacts, unmeasured completed calls, or trace incompleteness. Pilot semantic weakness remains diagnostic.
- Benchmark finalization is dry-run only with `publish_authorization: not_requested_benchmark`.
- Use TDD for implementation changes and preserve every failed trial under its original ID.

## Context

The v5 cohort showed that a richer boilerplate retained more information but still needed refactoring in all three repeats. Its responsibility-level recommendation was to keep authoritative coverage construction, canonical drafting, cross-functional review, checkpoint/quality review, and final repair while deleting content-driven routing. The approved v6 design at `docs/superpowers/specs/2026-08-05-qpo-static-streamlined-v6-design.md` turns those responsibilities into three fixed profiles.

The reusable v5 harness under `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/` already provides source freezing, run-trace emission, token-sidecar estimation, dashboard-compatible reports, and a 53-scenario normalization path. V6 will reuse those pure mechanisms but replace the dynamic state machine with a pinned profile contract and stricter spine/ledger/matrix/audit identities.

The dashboard registry at `tools/run-dashboard/skillRegistry.mjs` currently understands production QPO, v4, and v5. V6 needs a profile-aware entry whose reserved stages come from each run’s pinned call sequence; stages absent from a profile are `not_reserved`, not dynamically skipped.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Experiment progression | Run S4, S5, and S6 completely | Stop after first passing cohort | Low; aggregation policy only |
| Workflow selection | Immutable profile data | Dynamic next-action router | Medium; routing would invalidate causal comparison |
| S4 construction | Fuse ledger and draft | Separate them | Low; S5 is the predeclared reversal |
| S4/S5 review | One unified audit | Split coverage/XF from checkpoint/quality | Low; S6 is the predeclared reversal |
| Matrix completeness | Mechanical registry projection | Let the model choose matrices | Medium; would weaken repeatability and source-gap detection |
| Semantic judgment | Two blind evaluators plus conservative join | One comparison call | Low; evaluator count is isolated from synthesis |
| Baseline storage | Committed digest-bound portable fixtures | Depend on absolute output paths | Low now, high after worktree cleanup |
| Dashboard integration | Shared run-trace dashboard | Separate experiment viewer | Medium; duplicates observability logic |
| Production impact | None | Remove production phases after this run | High; requires a later migration decision |

## Assumptions & open questions

- The latest “go with all of them” instruction supersedes only the design’s early-stop rule; the quality thresholds and profile definitions remain unchanged.
- The frozen v4 control’s 53 priority scenarios remain a provisional semantic reference suitable for analyst comparison but not golden promotion.
- The existing v5 source snapshot is the intake authority; no live Jira, Confluence, PR, Figma, wiki, or XF retrieval is needed.
- Runtime model token counters may be unavailable. The existing byte-based estimator is acceptable when persisted and labeled `estimated`.
- No open question blocks execution.

## Out of scope

- Editing production `qa-plan-orchestrator` phase behavior or its canonical template.
- Adding S7, dynamic routing, in-trial retries, or an unbounded call budget.
- Refetching or changing any intake source.
- Human promotion of BCIN-8194 obligations to an approved golden.
- Executing the generated browser scenarios.
- Publishing plans, sending Feishu/Teams notifications, pushing, opening a PR, or merging.

## Stages

**Integration branch:** `codex/qpo-dynamic-template-v5` — v6 continues on the already-isolated experiment branch approved by the operator.

### Stage 1 — Portable fixtures, profile contracts, and deterministic matrices

#### Task 1 — Build portable identities and matrix contracts

**Milestone:** The benchmark can prepare digest-bound S4/S5/S6 runs from portable source and baseline fixtures, and its mechanical matrix projection rejects any missing, extra, or unanchored coordinate.

**Branch:** `codex/qpo-dynamic-template-v5`

**Files touched:** `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/config/**`, `fixtures/**`, `templates/**`, `lib/profileContract.mjs`, `lib/matrixRegistry.mjs`, `lib/preparation.mjs`, and focused tests.

**Steps:**

- [x] Import the three exact v4 baseline plan bytes and v5 cohort/report identities into committed fixtures, then bind them in `baselines.json`.
- [x] Copy the v5 boilerplate bytes unchanged and assert its known digest.
- [x] Author `matrix-registry-v1.json` from the frozen sources with the nine approved inventory rows, exact expansion modes, values/tuples, and source anchors.
- [x] Write failing tests for profile identity, call order/budget, canonical prompt-bundle hashing, revision/generation fields, and digest drift.
- [x] Write failing tests for each expansion mode and for missing source anchors, missing coordinates, extras, duplicates, and wrong ordering.
- [x] Implement pure profile and matrix contracts, then implement effectful preparation around them.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Profile and fixture identities | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/profileContract.test.mjs skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/preparation.test.mjs` | Exit 0; all three exact sequences and all pinned digests pass |
| A2 | Matrix expansion | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/matrixRegistry.test.mjs` | Exit 0; exact projection and every mutation guard pass |
| A3 | Portable baseline digests | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs verify-fixtures` | Exit 0; no absolute-path dependency and every digest matches |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Matrix registry | Open the committed registry and rendered inventory summary | All nine named matrices have bounded values, source anchors, and explicit expansion rules; no product outcomes are invented | `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/stage-1-registry-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Runs are reproducible from portable fixtures | A1, A3 |
| Matrix inventory is exact and source-anchored | A2, E1 |

### Stage 2 — Static call harness, artifact contracts, scoring, and dashboard instrumentation

#### Task 2 — Build the static harness and observability contracts

**Milestone:** A prepared run advances only through its pinned static sequence, rejects wrong-stage or malformed output, closes every generation/evaluation trace with truthful usage, and renders correctly in the shared dashboard.

**Files touched:** `lib/artifactContracts.mjs`, `lib/prompts.mjs`, `lib/staticWorkflow.mjs`, `lib/armExecution.mjs`, `lib/usage.mjs`, `lib/verification.mjs`, `lib/semanticEvaluation.mjs`, `lib/scoring.mjs`, `lib/pipeline.mjs`, `lib/runContext.mjs`, `run.mjs`, `tools/run-dashboard/skillRegistry.mjs`, and tests.

**Steps:**

- [x] Write failing tests for the mandatory outputs and embedded identity of every responsibility.
- [x] Write failing tests proving static advancement cannot reorder, add, skip, retry, or route from generated content.
- [x] Implement profile-bound prompt/manifest emission and stage completion with prompt/output/usage receipts.
- [x] Implement deterministic spine/ledger/final bindings, canonical-layer, source-family, journey, matrix, audit-object, finding-resolution, and final-disposition validators.
- [x] Commit the two blind evaluator prompt/rubric files and implement seeded randomization, exact 53-row validation, conservative join, agreement, retention, and adjudication halt.
- [x] Implement the 100-point score and cohort gates as pure functions.
- [x] Register the v6 profile-aware pipeline and test `not_reserved` behavior.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Static workflow and output identity | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/staticWorkflow.test.mjs skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/artifactContracts.test.mjs` | Exit 0; illegal routes and wrong producers are rejected |
| A2 | Semantic and analyst scoring | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/semanticEvaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test/scoring.test.mjs` | Exit 0; 53-row join and 100-point rubric pass fixtures |
| A3 | End-to-end harness | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test` | Exit 0; pilot/repeat fixture flows close traces and reports |
| A4 | Dashboard registry | `npx vitest run tools/run-dashboard/tests/skillRegistry.test.mjs tools/run-dashboard/tests/runDirScan.test.mjs tools/run-dashboard/tests/server.test.mjs` | Exit 0; v6 profiles render their reserved stages |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Instrumented fixture run | Open the v6 fixture in the local dashboard | Profile, sequence, digests, artifacts, validation, calls, tokens, and elapsed time are legible; absent stages are not_reserved | `output/playwright/qpo-static-streamlined-v6/fixture-dashboard.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Workflow is static and identity-bound | A1, A3 |
| Scoring is deterministic and conservative | A2 |
| Complete process is dashboard-visible | A3, A4, E1 |

### Stage 3 — S4 pilot and three-repeat cohort

#### Task 3 — Execute and score S4

**Milestone:** S4 produces one contract-valid pilot and three valid four-call repeats, each blindly scored against all 53 reference scenarios and fully instrumented.

**Files touched:** runtime output plus `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s4-*`.

**Steps:**

- [x] Run `s4-pilot-1`; validate only pilot contract gates before continuing.
- [x] Run `s4-repeat-1`, `s4-repeat-2`, and `s4-repeat-3` with identical profile/source/template/prompt/registry digests.
- [x] Run two independent blind semantic evaluators per repeat and calculate the conservative join.
- [x] Aggregate scenario counts, P0 counts, semantic verdicts, agreement, score, calls, elapsed time, and token totals without hiding failures.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | S4 pilot contract | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs verify --profile static-s4 --trial-id s4-pilot-1 --pilot` | Exit 0; exact four-call contract and complete telemetry |
| A2 | S4 cohort | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs aggregate --profile static-s4 --cohort s4-repeat-1,s4-repeat-2,s4-repeat-3` | Exit 0 for a valid cohort; quality verdict is pass or fail, never missing |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | S4 result quality | Open S4 cohort report and representative final plan | Scenario mappings are concrete, matrix gaps explicit, and the four-call fusion’s omissions are named | `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s4-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Four-call workflow completes reproducibly | A1, A2 |
| All 53 scenarios are evaluated twice | A2, E1 |

### Stage 4 — S5 pilot and three-repeat cohort

#### Task 4 — Execute and score S5

**Milestone:** S5 produces one contract-valid pilot and three valid five-call repeats, isolating the quality/cost effect of separating ledger construction from canonical drafting.

**Files touched:** runtime output plus `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s5-*`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | S5 pilot | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs verify --profile static-s5 --trial-id s5-pilot-1 --pilot` | Exit 0; exact five-call contract |
| A2 | S5 cohort | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs aggregate --profile static-s5 --cohort s5-repeat-1,s5-repeat-2,s5-repeat-3` | Exit 0 for a valid cohort; complete quality and efficiency report |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | S5 delta | Compare S5 and S4 cohort reports | Ledger/draft separation has a measurable scenario, retention, stability, or audit-closure delta with its added call cost | `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s5-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Five-call workflow is reproducible | A1, A2 |
| Ledger separation’s marginal value is measurable | A2, E1 |

### Stage 5 — S6 pilot and three-repeat cohort

#### Task 5 — Execute and score S6

**Milestone:** S6 produces one contract-valid pilot and three valid six-call repeats, isolating the quality/cost effect of separating coverage/XF audit from checkpoint/quality audit.

**Files touched:** runtime output plus `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s6-*`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | S6 pilot | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs verify --profile static-s6 --trial-id s6-pilot-1 --pilot` | Exit 0; exact six-call contract |
| A2 | S6 cohort | `node skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/run.mjs aggregate --profile static-s6 --cohort s6-repeat-1,s6-repeat-2,s6-repeat-3` | Exit 0 for a valid cohort; complete quality and efficiency report |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | S6 delta | Compare S6, S5, and S4 cohort reports | Audit separation’s marginal benefit is explicit and not inferred from raw scenario count alone | `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/s6-review.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Six-call workflow is reproducible | A1, A2 |
| Audit separation’s marginal value is measurable | A2, E1 |

### Stage 6 — Comparative final report, live dashboard evidence, and commit

#### Task 6 — Compare, verify, and commit

**Milestone:** One committed report ranks S4/S5/S6 and prior baselines by analyst score, semantic comprehensiveness, scenario totals, token cost, calls, and elapsed time, with every conclusion traceable to dashboard-visible artifacts.

**Files touched:** `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/final-report.md`, `cohort-summary.json`, per-profile reviews, dashboard screenshots, and implementation files.

**Steps:**

- [x] Calculate median/range and per-repeat rows for score, full/partial/missing/skipped, scenario/P0 counts, calls, tokens, and time.
- [x] Compare quality gained per added call against S4, S5, S6, v5, and control; recommend the lowest-responsibility static workflow supported by the evidence.
- [x] Cluster missing and partial reference scenarios and assign coverage-construction, audit-capacity, contract/harness, or reference-uncertainty causes.
- [x] Verify all v6 runs at `http://127.0.0.1:4317/` and capture representative desktop evidence.
- [x] Run focused tests, ratchets, and full `npm test`; inspect the final diff for secrets and unrelated changes.
- [ ] Commit the harness, fixtures, plans, reports, and findings without pushing.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | All v6 tests | `npx vitest run skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/test tools/run-dashboard/tests/skillRegistry.test.mjs` | Exit 0 |
| A2 | Architecture ratchets | `npm run ratchet:trace && npm run ratchet:qpo` | Exit 0; no new violations |
| A3 | Repository suite | `npm test` | Exit 0; zero failures |
| A4 | Dashboard availability | `curl -fsS http://127.0.0.1:4317/` | HTTP 200 and v6 feature records returned by its API |
| A5 | Report completeness | `jq -e '.status == "no_profile_selected" and all(.profiles[]; .evaluation_calls == 2 and (.trials | length) == 3)' docs/superpowers/plans/evidence/qpo-static-streamlined-v6/cohort-summary.json` | Exit 0; all 9 repeats, 6 evaluator calls per profile, scores, costs, times, and scenario counts present |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final comparative report | Open `final-report.md` | Winner/recommendation follows the declared gates; failed repeats remain visible; cost and quality are not conflated | `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/final-report.md` |
| E2 | Dashboard trace | Open representative S4/S5/S6 run details at `http://127.0.0.1:4317/` | Profiles show exact reserved stages, calls, artifacts, findings, token source, elapsed time, and comparison results | `output/playwright/qpo-static-streamlined-v6/final-dashboard.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All profiles are compared on quality and efficiency | A5, E1 |
| Conclusions are instrumented and inspectable | A4, E2 |
| Committed findings are regression-safe | A1, A2, A3 |

## Execution result

All three profiles completed under revision 3 with one valid pilot and three measured repeats each. S4, S5, and S6 all failed the declared quality gate, so the terminal status is `no_profile_selected`. S4 is the recommended experimental skeleton, with dynamic routing removed and a conditional fifth format/binding verification responsibility if the next four-call cohort cannot satisfy exact contracts.

The complete scores, scenario counts, costs, timings, invalid-pilot accounting, error analysis, and responsibility recommendation are recorded in `docs/superpowers/plans/evidence/qpo-static-streamlined-v6/final-report.md` and `cohort-summary.json`.
