# Plan: QA browser-test trace parity and scoped BCIN-8194 pilot

## Context

`qa-plan-orchestrator` records a complete run narrative for its phases: start/final
provenance, declared and observed I/O, LLM dispatch/completion, structured gates,
sticky trace-write failures, and failures that happen while loading phase state.
`qa-browser-test` already uses the shared run-trace substrate, but review found five
material gaps:

- Stage 5/6 manifest dispatch and unit completion can use different call identities,
  so one logical LLM call appears twice and its usage can be double-counted
  (`skills/qa-browser-test/scripts/lib/trace/llmTrace.mjs`,
  `skills/qa-browser-test/scripts/lib/trace/unitTrace.mjs`).
- A later state save can overwrite `run.json.trace_write_failures` written by the
  recorder (`skills/qa-browser-test/scripts/lib/run-context/workflowState.mjs`).
- Browser-test run initialization/finalization does not stamp the shared provenance
  fields used by the dashboard (`skills/qa-browser-test/scripts/lib/run-context/runIdentity.mjs`).
- Only initialization and final-report outputs are statically declared, and the
  workflow emits no structured gate records
  (`skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs`).
- State load and reconciliation happen before the stage trace bracket, leaving early
  failures invisible (`skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs`).

The pilot also needs a durable scenario filter. Existing `--scenario` behavior reaches
execution as an exact-ID filter, but the requested pilot needs `--scenario priority:P0`,
resume-safe scope persistence, scoped completion semantics, and an explicit dashboard
projection that does not mutate the source execution contract.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Scenario expression | Preserve exact IDs and add `priority:P0` | Add a separate `--priority` flag | Medium: CLI, docs, tests, and saved scope would all change |
| Scope persistence | Freeze the first expression and resolved IDs in `execution_scope.json`; mirror summary in `run.json` | Re-evaluate the CLI/environment on every resume | High: resumed runs could silently change denominators and dispatched work |
| Conflicting resume | Refuse a later non-equivalent selector | Let the latest flag replace the saved selector | Low code cost, high audit-risk cost |
| Source plan/contract | Keep immutable; project excluded scenarios as `out_of_scope` in run artifacts and reports | Rewrite/filter the source manifest | High: provenance hashes and planner/browser contract boundaries would be invalidated |
| LLM identity | One shared unit-aware call ID from dispatch through completion for fan-out stages | Keep manifest and unit calls separate and deduplicate in the dashboard | High: every downstream usage consumer would need heuristic reconciliation |
| Trace failures | Merge recorder-written sticky fields from disk at every workflow-state save | Depend on save ordering | Low implementation cost, high recurrence risk |
| Stage evidence | Declare stable paths, observe dynamic outputs, and emit structured gate rows at decision boundaries | Infer everything in the dashboard from directory contents | Medium: inference is ambiguous and loses gate decisions/reasons |
| Pilot breadth | Run only P0 cases, one browser lane | Run P0 and P1 together | Low: P1 can be a later run after P0 proves trace completeness |
| Dashboard process | Run branch code on port 4317 while reading the main repository's output root | Keep the existing main-checkout dashboard | Low, but the wrong choice makes the pilot unable to prove the branch changes |

## Assumptions & open questions

- The finalized BCIN-8194 plan and v3 execution contract under the main repository's
  output root remain the pilot input; the exact run is validated immediately before
  execution.
- A product scenario may pass, fail, or block. The exit gate is trace completeness and
  correct scoping, not a forced all-pass product result.
- The live environment may require credentials or browser evidence from the user. Code
  and synthetic verification proceed first; request evidence only if the live pilot is
  genuinely blocked after local/environment discovery.
- No open design question blocks implementation.

## Out of scope

- Changing `qa-plan-orchestrator` behavior.
- Rewriting the BCIN-8194 source QA plan or execution contract.
- Running P1/P2 cases during the pilot.
- Fixing product defects discovered by the pilot.
- General dashboard redesign unrelated to trace completeness and scoped-run disclosure.

## Stages

**Integration branch:** `codex/future-work-20260801`. Work remains on this approved
feature branch unless a later shipping request explicitly authorizes PR/merge work.

### Stage 1 — Trace identity, durability, and provenance

**Milestone:** One Stage 5/6 unit produces one LLM call and one usage record, trace-write
failures survive every state save, provenance is stamped at start/finalization, and
state-load failures appear inside the failed stage trace.

**Files touched:** browser-test trace, run-context, and dispatch modules plus focused tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Trace identity and sticky-state regressions | `npx vitest run skills/qa-browser-test/scripts/test/trace skills/qa-browser-test/scripts/test/run-context` | Exit 0 |
| A2 | Dispatch bracket regression | `npx vitest run skills/qa-browser-test/scripts/test/pipeline` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — this stage changes machine-owned trace invariants only.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One logical unit has one call/usage identity | A1 |
| Sticky failures and provenance survive saves | A1 |
| Load/reconcile failures are stage-traced | A2 |

### Stage 2 — Complete stage evidence and gates

**Milestone:** Every reserved browser-test stage exposes stable declared outputs,
dynamic observed artifacts, and structured decision-gate rows consumable by the
dashboard.

**Files touched:** browser-test declared-I/O and gate instrumentation, shared dashboard
view-model/rendering only where needed, and contract tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Stage evidence and gate contract | `npx vitest run skills/qa-browser-test/scripts/test/trace skills/qa-browser-test/scripts/test/pipeline` | Exit 0 |
| A2 | Dashboard consumes the trace contract | `npx vitest run tools/run-dashboard lib/run-trace` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic traced browser-test run | Open its detail page on `http://localhost:4317` | Every stage names inputs, prompts/invocations where applicable, outputs, and gates without blank or duplicated LLM rows | `output/verification/qa-browser-test/trace-contract/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Stable/dynamic outputs are attributed to their producer stage | A1, E1 |
| Gate decisions and reasons are structured and visible | A1, A2, E1 |

### Stage 3 — Durable `--scenario` scope

**Milestone:** `--scenario priority:P0` selects only P0 cases, exact-ID filtering remains
compatible, the first scope is frozen across resume, conflicts/unknown selectors fail
closed, source manifests remain unchanged, and reports/dashboard disclose excluded cases
as `out_of_scope`.

**Files touched:** CLI, execution-scope, v1/v2/v3 selection/completion, reporting,
dashboard projection, `SKILL.md`, and focused tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CLI and scope persistence | `npx vitest run skills/qa-browser-test/scripts/test/pipeline skills/qa-browser-test/scripts/test/run-context` | Exit 0 |
| A2 | v1/v2/v3 scheduling and completion | `npx vitest run skills/qa-browser-test/scripts/test/scenario-execution skills/qa-browser-test/scripts/test/coverage-contract` | Exit 0 |
| A3 | Scoped reporting/dashboard | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting tools/run-dashboard` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Synthetic P0-only run | Open its detail page on `http://localhost:4317` | Scope says `priority:P0`; selected P0 cases are included; all other priorities are visibly `out_of_scope`; totals use the scoped denominator | `output/verification/qa-browser-test/scenario-scope/dashboard/` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| P0 and exact-ID selectors resolve deterministically | A1, A2 |
| Resume inherits and conflicts fail closed | A1 |
| Reports preserve source artifacts and disclose scope | A3, E1 |

### Stage 4 — Integrated repository gates

**Milestone:** Browser-test and trace ratchets plus the full repository test gate pass on
the integrated implementation.

**Files touched:** no feature files beyond regression repairs revealed by the gates.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Browser-test ratchet | `npm run ratchet:qbt` | Exit 0 |
| A2 | Trace ratchet | `npm run ratchet:trace` | Exit 0 |
| A3 | Repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

Eyeball: none — visual dashboard behavior is covered by Stages 2, 3, and 5.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Scoped and full regression gates pass | A1, A2, A3 |

### Stage 5 — BCIN-8194 P0 live pilot and handoff

**Milestone:** A real BCIN-8194 run dispatches only P0 cases and the port-4317 dashboard
traces every stage's user prompt, invocation input/output, LLM prompt/output, artifacts,
gates, and provenance; all obstacles are recorded for later enhancement.

**Files touched:** immutable verification evidence, progress ledger, final handoff, and
copy-ready prompts.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Pilot scope audit | `node skills/qa-browser-test/scripts/verifyPilotTrace.mjs --feature BCIN-8194 --scenario priority:P0 --dashboard-url http://localhost:4317` | Exit 0; no P1/P2 dispatch and every reserved stage has the required trace evidence or an explicit not-applicable reason |
| A2 | Artifact integrity | `npm run ratchet:qbt && npm run ratchet:trace` | Exit 0 after pilot artifacts are written |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live BCIN-8194 P0 detail page | Open the recorded run URL on `http://localhost:4317` | Each stage is independently auditable; inputs/outputs and prompt lineage are readable; no duplicate calls or unexplained blanks | `output/verification/qa-browser-test/BCIN-8194/<run-id>/dashboard/` |
| E2 | Pilot obstacle register | Open `pilot-obstacles.md` in the verification bundle | Every obstacle has stage, category, impact, evidence, workaround, enhancement, and owner; empty categories explicitly say none | `output/verification/qa-browser-test/BCIN-8194/<run-id>/pilot-obstacles.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Only P0 cases were dispatched | A1 |
| Every stage is traceable in the branch dashboard | A1, E1 |
| Obstacles are durable and actionable | E2 |
| Final trace gates still pass | A2 |

## Exit gate

The work is complete only when Stage 5 passes with a real BCIN-8194 P0 run. The evidence
bundle must contain `dashboard-api.json`, `traceability-matrix.json`, dashboard screenshots,
and `pilot-obstacles.md`. Product failures do not fail this engineering exit gate if they
are truthfully represented; missing or misleading trace evidence does.
