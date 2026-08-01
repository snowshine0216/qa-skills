# Plan: BCIN-8194 Phase 7 and dashboard repair

## Context

The frozen run `20260801T011742Z-58caaecb` reproduces two execution-target blockers, eight
unbound P0/P1 campaigns, twenty manual-gate requirements, and twelve dashboard/run-trace
defects. The approved design is
`docs/superpowers/specs/2026-08-01-bcin-8194-phase7-dashboard-repair-design.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Non-UI execution | Tagged surface/route target | Fake UI coordinate | High |
| Dependency binding | Per-scenario typed binding | Global fixture-required flag | High |
| Compatibility | Schema v2 plus v1 reader | Mutate v1 semantics | High |
| Trace identity | Separate attempt and material round | Infer round from filenames | Medium |
| Historic evidence | Append-only projection repair | Rewrite frozen trace | High |

## Assumptions & open questions

- The operator approved this plan on 2026-08-01.
- Current manual-gate owner and evidence schemas must be confirmed before replacement Arm A
  enters Phase 7; the 2026-07-28 assignment is not silently reusable.
- The exact field names may be simplified during red-green cycles if observable semantics and
  v1 compatibility remain unchanged.

## Out of scope

- Mutating or resuming the frozen run.
- Assigning a manual-gate owner on the operator's behalf.
- Starting Arm B.
- Merging the final integration branch into `main` without explicit approval.

## Stages

**Integration branch:** `codex/bcin-8194-phase7-dashboard-repair`

### Stage 1 — Execution-contract repair

**Milestone:** Manual/API campaigns have honest non-UI targets and every P0/P1 scenario has a
validated typed dependency disposition before promotion.

**Branch:** `codex/bcin-8194-phase7-dashboard-repair-s1`

**Files touched:** `skills/qa-plan-orchestrator/scripts/lib/execution/*`, classifier prompt and
finalization seams, `skills/qa-browser-test/scripts/lib/coverage-contract/executionContractV3.mjs`,
adjacent tests, `skills/qa-plan-orchestrator/SKILL.md`, and an ADR.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Contract producer and consumer | `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution/ skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs skills/qa-plan-orchestrator/scripts/test/objectsManifestPrompt.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/` | Exit 0 |
| A2 | Orchestrator ratchet | `npm run ratchet:qpo` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Contract fixture | Open the generated contract fixture | API/manual targets are route targets; P0/P1 bindings name typed prerequisites | `output/verification/bcin-8194-phase7-repair/s1/contract.json` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Honest non-UI targets | A1, E1 |
| Typed P0/P1 dispositions | A1, E1 |
| Pre-promotion failure | A1, A2 |

### Stage 2 — Trace truth and accounting

**Milestone:** Phase cards attribute current errors, materialized inputs, completed material
rounds, and exact outputs without false missing rows or double counts.

**Branch:** `codex/bcin-8194-phase7-dashboard-repair-s2`

**Files touched:** phase trace/declared-I/O producers, review-round path resolvers,
`lib/run-trace/errorAnalysis.mjs`, dashboard view model, and adjacent tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Declared I/O and trace | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/ lib/run-trace/` | Exit 0 |
| A2 | Trace ratchet | `npm run ratchet:trace` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Replayed phase cards | Open the generated dashboard fixture | Findings 1-7 and 9 are absent; successful rounds remain distinct | `output/verification/bcin-8194-phase7-repair/s2/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Current error and deduplicated counts | A1, E1 |
| Honest Phase 7 materialized input | A1, E1 |
| Actual review/compression rounds and outputs | A1, E1 |

### Stage 3 — Dashboard evidence usability

**Milestone:** Operators can navigate complete evidence and understand resolved return cycles,
carried UX evidence, and the verified 18-ID baseline.

**Branch:** `codex/bcin-8194-phase7-dashboard-repair-s3`

**Files touched:** artifact lookup, dashboard view/rendering, dashboard tests, and
`docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Lookup and dashboard | `npx vitest run skills/qa-plan-orchestrator/scripts/test/artifact/ tools/run-dashboard/ lib/run-trace/` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Dashboard navigation | Open the generated dashboard fixture | Nested evidence opens; returns read resolved; Phase 0.5 names carried evidence | `output/verification/bcin-8194-phase7-repair/s3/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Complete clickable lookup | A1, E1 |
| Resolved return and carried-evidence explanations | A1, E1 |
| Eighteen-ID baseline | A1 |

### Stage 4 — Integration and replacement Arm A readiness

**Milestone:** The repair branch passes all scoped and repository-wide gates, next-task prompts
and handoff are current, and a new Arm A command is ready without starting Arm B.

**Branch:** `codex/bcin-8194-phase7-dashboard-repair`

**Files touched:** next-task prompts and `docs/handoffs/2026-08-01-bcin-8194-phase7-dashboard-repair.md`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Required scoped gates | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace && npx vitest run tools/run-dashboard/ lib/run-trace/` | Exit 0 |
| A2 | Repository suite | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Continuation package | Open updated next-task prompt and handoff | Fresh Arm A only; owner confirmation before Phase 7; Arm B blocked | `docs/handoffs/2026-08-01-bcin-8194-phase7-dashboard-repair.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All gates pass | A1, A2 |
| Continuation instructions are current | E1 |
| Frozen-run and Arm B protections remain explicit | E1 |

### Stage 5 — Independent-review hardening

**Milestone:** Every Critical/Important review finding is fixed test-first, including the
end-to-end frozen-manifest runtime path, and independent re-review is clean.

**Branch:** `codex/bcin-8194-phase7-dashboard-repair-s5`

**Files touched:** execution-contract projection/runtime seams, alias normalization, legacy
dashboard attribution, phase tracing, and adjacent regression tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Review regressions | `npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/executionContractV3.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionRuntime.test.mjs skills/qa-plan-orchestrator/scripts/test/execution/fixtureFeasibilityContract.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs` | Exit 0 |
| A2 | Contract regression and ratchets | `npx vitest run skills/qa-plan-orchestrator/scripts/test/execution/ skills/qa-plan-orchestrator/scripts/test/final/phase7PlanPromotion.test.mjs skills/qa-plan-orchestrator/scripts/test/objectsManifestPrompt.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/ && npm run ratchet:qbt && npm run ratchet:qpo && npm run ratchet:trace` | Exit 0 |
| A3 | Repository suite | `npm test` | Exit 0 |

**Verification — eyeball (independent review)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Four review blockers | Inspect Stage 5 diff and runtime reproduction | Explicit API target never becomes browser-runnable; alias, legacy halt, and trace paths are correct | Independent reviewer verdict: no Critical or Important findings |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Frozen explicit route targets remain manual through runtime rehydration | A1, A2, E1 |
| Typed dependency aliases bind after normalization | A1, E1 |
| Frozen dashboard reasons and partial trace inputs remain truthful/non-interfering | A1, E1 |
| Integration remains repository-green | A3 |

## Dashboard/run-trace defect acceptance matrix

| # | Required behavior | Stage |
|---|---|---:|
| 1 | Phase 7 shows its own promotion halt, not Phase 2.5's historical reason | 2 |
| 2 | Materialized and reread `objects_to_create.json` is present | 2 |
| 3 | One promotion refusal counts once | 2 |
| 4 | Phase 5a successful r2 outputs are distinct from failed r1 | 2 |
| 5 | Phase 4a/4c do not declare speculative next-round paths | 2 |
| 6 | Two Phase 2.5 validation failures count as two | 2 |
| 7 | Phase 3 declares ledger Markdown and JSON | 2 |
| 8 | Phase 2 indexes nested patches/responses/sibling plans with clickable links | 3 |
| 9 | Phase 5b/6 declare exact versioned review/checkpoint inputs | 2 |
| 10 | Closed Phase 5b/6 cards show `return_to_phase` resolved | 3 |
| 11 | Phase 0.5 explains carried-evidence closure | 3 |
| 12 | The prompt documents the executable 18-ID baseline | 3 |
