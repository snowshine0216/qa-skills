---
name: qa-browser-test
disable-model-invocation: true
description: >
  Browser-based test execution for QA plans — 10-stage pipeline. Knowledge retrieval
  and capture are delegated to skills/strategy-test; subagents invoke Skill({skill:"strategy-test"}) lazily and capture findings via bin/strategy-test-run.
command: bash skills/qa-browser-test/scripts/run.sh
---

## Preamble (run first)

```bash
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, stop and read
`${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` before anything else.

# qa-browser-test

Human overview: [README.md](README.md).

Executes QA test scenarios against a running test environment using the `playwright-cli` skill.
Takes a `qa_plan_final.md` (from qa-plan-orchestrator) and produces structured test results
with learning capture. Browser interaction is delegated to `Skill({skill:"strategy-test"})`;
subagents load only the topic files they need (lazy retrieval).

**Changelog:** 2026-05-04 — per-unit rework. Existing run dirs are not resumable; re-run from `--qa-plan`. See [docs/superpowers/specs/2026-05-04-qa-browser-test-per-unit-rework-design.md](../../docs/superpowers/specs/2026-05-04-qa-browser-test-per-unit-rework-design.md). 2026-07 — coverage-contract v2 (ADR 0024): a `qa_plan_final.md` that declares any `Iterates:` member activates a frozen `coverage_execution_manifest.json` (`coverage_contract_version: 2`) generated at Stage 3; see **Coverage Contract v2** below. Plans with no `Iterates:` members are unaffected (v1 behavior, byte-identical). 2026-07-23 — canonical sharded run artifacts (ADR 0027): every NEW v2 run stores progress as the `test_progress/` directory and every new object manifest as `objects_to_create/`; legacy monoliths stay readable, but mutating one requires the explicit `migrate-run-artifacts` verb — see **Canonical Run Artifacts & Migration** below. 2026-07-23 — manifest identity authority + schema-versioned tagged checks: the frozen manifest owns unit/check identity (freeze-time seeding, quarantine, manifest-derived denominators), every v2 mutation path fails closed without a readable frozen manifest (`V2_MANIFEST_REQUIRED`), and `manifest_schema_version` lets a pre-existing v1 manifest resume forever without spurious staleness — see **Manifest Schema Versioning & Fail-Closed v2 Contract** below.

## Documentation

Start with the [QA planning-to-browser-testing lifecycle guide](../../docs/qa-plan-testing-lifecycle.md). Use the [workflow overview](docs/workflow-diagram.html) for the execution path and the [execution-and-recovery technical zoom-in](docs/execution-and-recovery.html) for frozen identity, recovery decisions, and resume boundaries. These repository documents are the stable references; do not link to mutable run output.

## Pipeline
For an active execution policy, call `advance-dispatch-pool` before Stage 6 admission and
at most 30 seconds apart while work remains active. Executors use `record-checkpoint`, read
their generation-bound response before browser interaction, and use `ack-control` at a safe
stop boundary. See [adaptive execution](references/adaptive-execution.md).

| Stage | Name | Description | Output |
|-------|------|-------------|--------|
| 1 | Init | Validate inputs, create output dir, run `strategy-test-run begin` | `task.json`, `run.json`, `context/` |
| 2 | Dependency Classification | `qa-dep-classifier` writes (or audits + enriches) `objects_to_create.json` — see `templates/objects_to_create.md` | `objects_to_create.json` + optional `objects_audit_report.md` |
| 2.5 | Profile Collection | Orchestrator collects missing/conflicting profile fields | `profiles_snapshot.json` |
| 2.7 | Test Object Manifest | one row per fixture alias (bound scenarios, access, inventory candidates, decision); exclusive clones for mutating binders, see [reference/fixture-isolation.md](reference/fixture-isolation.md); `--objects-manifest-only` writes it and exits, see [reference/cli-flags.md](reference/cli-flags.md) `--objects-manifest-only` | `test_objects_manifest.{json,md}` |
| 3 | Test Plan Creation | v2 plans: planner stages grounded JSON checkpoint descriptions before canonical initialization; complete prose determines sharding, then the Setup wave runs. Orchestrator generates + freezes `coverage_execution_manifest.json` (`coverage_contract_version: 2`) first; `qa-test-planner` fills the canonical `test_progress/` store shard-by-shard in resumable waves (v1: monolithic `test_progress.md`) — see `templates/test_progress.md`, **Coverage Contract v2**, and **Canonical Run Artifacts & Migration** below. Opt-in `--reuse-plan-from <runDir>` copies frozen Stage 3/4 artifacts only when a complete fingerprint matches; invalidated runs are ineligible. | `coverage_execution_manifest.json` (v2 only), `test_progress/` (v2) / `test_progress.md` (v1) |
| 4 | Review | `qa-test-reviewer` validates the plan against rubrics. v2: a non-waivable deterministic structural gate (manifest ⇄ projection) runs first, then per-target reviews (header + every shard, content-hash-bound, per-shard rewrite rounds); only qualitative findings reach the review-exhaustion three-choice flow — see **Coverage Contract v2** | `reviews/test-plan/` (v2) / `review_result.md` (v1) |
| 4.5 | User Plan Approval | Pauses for human review against an immutable snapshot digest; supports `--skip-confirm` | `user_approval_result.json` |
| 5 | Object Creation | Independent objects/files overlap up to `QA_BROWSER_LANES`; matrix, dependencies, and same-object retries stay serial. See **Stage 5 Protocol**. | `objects_to_create.json` updated, `objects/<name>/{result,meta,usage}.json + screenshots/` per object |
| 6 | Test Execution | Per-scenario subagents (`qa-scenario-executor`) drive browser; capture findings via `bin/strategy-test-run capture-finding`. v2: each dispatched unit reports its manifest-owned checks independently by `check_id`, never merged even when batched; Unsupported execution units are never dispatched | `scenarios/<id>/result.json` (v2: + `check_results[]`), screenshots |
| 7 | Knowledge Save | `bin/strategy-test-run finalize` → `cost_report.{json,md}`, staged strategy-test edits | `cost_report.*` |
| 8 | Final Report | `qa-run-summarizer` → `final_report.md`. Units excluded by the frozen execution scope are summarized once, per source-scenario family, in an `## Excluded by scope` block (never as per-unit "not executed" blocks); the Summary tally keeps them as `out_of_scope`. On completion the feature-level `<KEY>/campaign_report.{md,json}` is regenerated best-effort — one row per source-scenario family across every active run, latest status with `<run-id> · segment <k>` provenance, invalidated runs listed apart (also after `--invalidate` and on demand via `--campaign-report <KEY>`; see `reference/campaign-report.md`). | `final_report.md` |
| 8.6 | Re-verification Report | `reproReportBuilder.mjs` joins per-scenario artifacts → `reverification_data.json`; `qa-repro-reporter` writes `reverification_report.md` (fail/blocked dossiers). Skipped when zero fail/blocked. | `reverification_data.json`, `reverification_report.md` |
| 8.5 | Suggestion Generation | `improvement-suggester` reads `cost_report.json` → `improvement_suggestions.md` | `improvement_suggestions.md` |
| 9 | GitHub Issues | Files issues via `gh issue create` | `github_issues_filed.json` |

> Status resolution (Stages 6 & 8): an in-scope scenario with a missing or off-enum `result.status`, or one that produced no `result.json` at all, counts as **blocked** (never `pass`). A unit excluded by the frozen `--scenario` scope is reported separately as `out_of_scope`, never as blocked or as an executor crash. For a v2 run, the overall status is a **strict** precedence over `check_results[]`/execution units — `fail > blocked > partial > pass_with_parity > pass` — see **Coverage Contract v2** below for what each label means.

## Filesystem Layout

Each Stage 5 object is contained under `objects/<name>/`:
- `result.json` — subagent output (status, location, errors[])
- `meta.json` — orchestrator commit metadata (agent, findings, usage)
- `usage.json` — token cost sidecar (written by subagent)
- `screenshots/` — screenshot directory (pinned per unit by the spawn manifest)

Each Stage 6 scenario is contained under `scenarios/<id>/`:
- `result.json`, `meta.json`, `usage.json`, `screenshots/` (v2: `result.json` also carries
  `check_results[]`, `coverage_depth`, `contract_version`, `env_build_identity`)

`<runDir>/coverage_execution_manifest.json` (v2 only) — frozen, content-hashed source of
truth for every execution unit and check. `<runDir>/carried_results.json` — prior passing
checks eligible to carry forward on a manifest regen (present only when non-empty).

Orphaned screenshots land in `_orphan_screenshots/<timestamp>/`.

## Coverage Contract v2

A plan with any `Iterates:` member activates **coverage-contract v2** (ADR 0024) at Stage 3:
`coverage_execution_manifest.json` is generated once, frozen, and content-hashed — its
`coverage_contract_version: 2` marker and every unit id / `check_id` are immutable identity,
copied verbatim by every downstream agent. Plans with no `Iterates:` members run the
unchanged v1 path.

- **Execution units:** each scenario's `Applies to:` matrix expands into units classified
  `browser` (dispatched to `qa-scenario-executor`) or `unsupported`. An **Unsupported
  execution unit** (the v2 rename of v1's Manual Execution) is outside the browser-executable
  allowlist — listed under `## Unsupported Execution Units` for coverage accounting only, and
  must NEVER be written as a unit section, dispatched, or reported pass/skip/delegated.
- **Checks are manifest-owned:** every `(dimension, value)` member gets an immutable
  `check_id` (master = exhaustive, secondary = one parity-sampled canary). A dispatched unit
  may own several checks at once — a batched dispatch is a scheduling optimization, never an
  identity merge; the executor reports each check's outcome independently by `check_id`, via
  `scripts/lib/scenario-execution/markCheckCli.mjs mark-check <runDir> <unitId> <check_id> --status
  pass|fail|blocked --evidence '<json>'` (appends to the check journal that
  `deriveCheckResults` reads to build `check_results[]`). **`--evidence` is required for
  every terminal status** — `checkJournal` rejects a pass/fail/blocked carrying empty
  evidence with `EVIDENCE_REQUIRED` (exit 3) and does NOT record the transition, so a bare
  invocation silently loses the verdict and the unit degrades to `partial`. Executors must
  run it unpiped: piping masks exit 3.
- **Status aggregation is strict precedence** (`statusAggregate.mjs`): `fail > blocked >
  partial > pass_with_parity > pass`. `partial` covers an in-scope Unsupported unit, a
  missing `check_results[]` entry, an unresolved activated conditional check, or incomplete
  coverage. `pass_with_parity` = every master + required-secondary check passed AND the
  manifest declares some secondary coverage (qualified label always wins when parity-sampled
  coverage exists). `pass` = same completeness but with NO secondary coverage declared. A
  review waiver only qualifies the result (`review_waived: true`) — it never changes the
  status itself.
- **Review exhaustion — three-choice operator gate:** Stage 4's deterministic structural gate
  is never waivable (any mismatch resets Stage 3/4 for regeneration). Once that gate is clean,
  if qualitative review findings still fail after the rewrite-round budget, the orchestrator
  pauses for one of three choices in `review_exhaustion_result.json`: `retry_batch` (grant
  another rewrite batch), `proceed_at_risk` (waive and complete Stage 4), or `stop` (halt).

### Manifest Schema Versioning & Fail-Closed v2 Contract

- **`manifest_schema_version`:** absent = legacy v1 (every manifest frozen before this release), which resumes forever through the frozen `buildManifestLegacy` builder so it never spuriously hash-mismatches as the current builder moves on. New manifests freeze with `manifest_schema_version: 2`. Freeze rejects an unrecognizable or duplicate `execution_units[].id` (`MANIFEST_UNIT_ID_INVALID` / `MANIFEST_UNIT_ID_DUPLICATE`) — a repeated `Applies to:` coordinate must be fixed in the plan.
- **Checks are a tagged union:** `check_kind: 'iteration'` (per declared `(dimension, value)` member) or `'acceptance'` (one per expected-bearing step, for every zero-iteration source scenario per browser unit, content-addressed, with optionally surface-scoped `acceptance_fixture_bindings`). Acceptance checks never enter failure-expansion.
- **Fail-closed v2 identity:** a run carrying a `coverage_contract_version: 2` marker or a v2-shaped unit id, without a readable valid frozen manifest, throws `V2_MANIFEST_REQUIRED` before any mutation — execution dispatch, progress reconcile, reconcile-from-disk repair, and **object commits too** (all of which share one v2-signal definition in `runV2Guard.mjs`). Serial and parallel dispatch share one `evaluateUnitEligibility`, so a pending-but-ineligible unit blocks identically either way.
- **Blocked persistence:** a scheduling-blocked unit's `status_reason` is `{code, detail}` (`DEPENDENCY_UNMET` / `SETUP_BLOCKED` / `RETRY_EXHAUSTED` / `OBJECT_COMPONENT_NOT_READY`). Resuming reopens any blocked unit whose condition has cleared — except `RETRY_EXHAUSTED`, which stays terminal. A materialized unit outside the frozen manifest's set is never dropped; it goes to `quarantined_scenarios.json`.

## Coverage Contract v3 — Planner Execution Contract Consumption

When the planner ships a `qa_execution_contract.json` sidecar next to `qa_plan_final.md`
(schema v1, `browser_coverage_contract_version: 3`), Stage 1 copies it into `context/` and
the rollout gate decides how it is consumed.

- **Rollout mode** — `QA_EXECUTION_CONTRACT_MODE` = `off` | `shadow` | `enforce` (**default**). `off` ignores the sidecar entirely (ROLLBACK: flipping back to `off` never deletes artifacts). `shadow` validates the sidecar, freezes `coverage_contract_shadow.json` for comparison, and executes legacy v1/v2. **`enforce` is the ACTIVE Milestone-B mode** for enhanced plans; old plans without a sidecar still fall back to legacy. An unknown mode value throws — never silently maps to off.
- **Live `enforce`** — validates + digest-checks + freezes `coverage_execution_manifest.json` (`coverage_contract_version: 3`), then executes the frozen v3 units directly without creating a legacy/v2 progress store. Stage 4.5 approval is bound to that immutable manifest digest. Runtime uses `selectRunnableUnits`, `propagationEventsForFailure`, `activationEventsAfterMasterPass`, `appendUnitEvent`, `aggregateV3Run`, `computeAmplificationMetrics`, `buildFeedbackResults`, and `writeFeedbackResults`; rollback remains a mode flip to `off` or `shadow`.
- **Fail-closed** — modern output requires adjacent `qa_clarification_closure.json` (`--legacy-plan` / `QA_CLARIFICATION_LEGACY=1` permits absence only; mode `off` does not skip it; present-invalid never falls back). A MISSING execution sidecar on an old plan falls back to legacy v1/v2 in every mode; a PRESENT sidecar that fails producer schema validation (cross-skill import from `qa-plan-orchestrator/.../executionContractSchema.mjs`) or digest-mismatches throws in shadow AND enforce — never partially interpreted.
- **Scheduling** — one evidence-first master unit per campaign at its recorded coordinate (never every authoring surface); P0/P1 before P2/P3; mandatory canaries unlock only on master pass; budget canaries unlock only while realized amplification remains <= 2.0; a failed master blocks dependents/non-diagnostic canaries (declared diagnostics activate instead) but never independent P0/P1 work; fixture failure blocks that fixture's consumers; reset failure blocks campaigns sharing contaminated state; auth/environment/build-health failure pauses the run; batching is state-compatible only. Journey legs stay ordered via `depends_on`.
- **Status vocabulary (exact)** — `pending`/`running`/`pass`/`fail`/`conditional`/`deferred`/`manual_required`/`blocked`/`unsupported`/`cancelled`. One append-only unit journal owns ALL tallies (`aggregateV3Run` derives them); conditional/deferred/blocked never block completion — pending/running/manual_required do. A blocked unit's `failure_kind` is a **propagation directive, not a cause** — it decides what ELSE gets blocked, and ingestion ORDER changes the answer: see `reference/coverage-contract-v3-propagation.md` before choosing one.
- **Amplification gates** — initial = (schedulable masters + mandatory canaries) / unique executable checks, <= 1.5; realized <= 2.0; P0/P1 fixture-block rate exactly 0%; total fixture-block rate <= 5%.
- **Knowledge feedback** — terminal campaign states persist `knowledge_feedback_results.json` atomically, allowlisted fields only; secret scan + redaction check reject (visibly) credentials, authenticated URLs, raw bodies, screenshots, or unrestricted error text. Ladder: success verifies only the recorded scope; one failure stays `unverified`; `unsupported` needs a clean authoritative evidence ref on one failure OR two clean-session failures sharing one diagnosis. Only a successful capability-bearing object reaches the inventory hook — no fake objects, ever.

## Canonical Run Artifacts & Migration (ADR 0027)

Every NEW coverage-contract v2 run stores its mutable run artifacts as **canonical
directories**, never monoliths (v1 runs stay monolithic forever):

- `test_progress/` — `manifest.json` (unit order + shard membership), `header.md` (static,
  deterministic), `shards/<family>-NN.md` (strict `<!-- unit: id -->` fragments, ≤ 40 units /
  24 KiB target per shard). The Status Summary is **derived** at read time from live unit
  statuses — never persisted. Applies to every v2 run, including one-shard runs.
- `objects_to_create/` — `manifest.json` + `metadata.json` + `shards/*.json`, for **both**
  the legacy flat schema and `sub-object-v1`, promoted atomically as a complete snapshot.
- `reviews/test-plan/` — one lean validated JSON per review target (`header.json`,
  `<shard>.json`) plus the derived human summary `review_result.md`. `--reuse-plan-from` may copy this tree only when the fingerprint matches; invalidated runs are ineligible.
- `derived/test_progress.<sha256>.md` / `derived/objects_to_create.<sha256>.json` —
  **immutable content-addressed snapshots**; every cross-stage consumer (approval, review,
  reports) reads a snapshot digest, never the mutable root artifact.

**Sharded Stage 3/4 dispatch.** The v2 planner runs as **resumable waves**: one bounded
prompt per pending shard (64 KiB ceiling), each editing its own `.staging/test_progress/`
checkout; only missing/invalid shards are re-dispatched, and review-FAIL rewrites are scoped
to the failing shard alone (per-shard attempt and round budgets). Stage 4 reviews the header
and every shard as independent targets with content-hash-bound results; Stage 4.5 approval is
**digest-bound** — an approval is only ever consumed against the exact snapshot digest the
approver saw. Runtime execution mutates exactly one owning shard per unit update through the
progress repository.

**Explicit migration (never automatic).** Reads of legacy monoliths keep working, but any
workflow that would MUTATE a legacy `test_progress.md` (v2) or `objects_to_create.json` fails
closed (`PROGRESS_MIGRATION_REQUIRED` / `OBJECTS_MIGRATION_REQUIRED`) until the operator runs:

```bash
bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts output/qa-browser-test/<RUN_ID>
```

Idempotent, no `--force`. Exact source bytes are archived at `archive/test_progress.v1.md` /
`archive/objects_to_create.v1.json` only AFTER the canonical form verifies (semantic header
equality, unit-body equality, parsed deep-equality, identical ordered unit/check ids and
counts, identical structural-gate result); verification evidence lands in
`archive/run-artifact-migration.json`. A v1 progress monolith is reported `absent`
(not migratable — v1 stays monolithic). Note: Stage 2 classifier output remains **aggregate
staging** (single JSON with warn/fail size ceilings) — this work does not make it
untruncatable; only the promoted canonical object store is.

## Usage

```bash
# Basic. ALWAYS --request-file, the operator's message VERBATIM (heredoc it, never paraphrase): omit it and run.json records `operator_request_capture: {captured:false, reason}` where the prompt belongs, and the dashboard shows that gap.
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCIN-2681/qa_plan_final.md --request-file /tmp/operator-request.txt \
  --library-url https://tec.labs/MicroStrategyLibrary \
  --library-user "${QA_LIBRARY_DEFAULT_USER}:${QA_LIBRARY_DEFAULT_PASS}"
# Resume interrupted run
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-2681
# Continue a completed run with an additional --scenario; see reference/continuation.md
# P0 pilot. Stage 6 freezes this scope; resumes inherit it and reject conflicts. Comma-separated exact IDs also work.
bash skills/qa-browser-test/scripts/run.sh --resume BCIN-8194 --scenario priority:P0
# Backfill the re-verification report for a completed run (no tests re-run)
bash skills/qa-browser-test/scripts/run.sh --repro-report BCIN-8099
# Seeded with a hand-authored objects_to_create.json (rich qa-plan-orchestrator schema)
bash skills/qa-browser-test/scripts/run.sh \
  --qa-plan output/qa-plan-orchestrator/BCDA-9155/qa_plan_final.md \
  --objects-to-create output/qa-plan-orchestrator/BCDA-9155/objects_to_create.json \
  --library-url https://tec.labs/MicroStrategyLibrary \
  --library-user "${QA_LIBRARY_DEFAULT_USER}:${QA_LIBRARY_DEFAULT_PASS}"
```

See `reference/cli-flags.md` for full flag tables, multi-user/slot examples, and URL conventions.

## Output

```
output/qa-browser-test/<FEATURE_KEY>/runs/<RUN_ID>/
├── task.json / run.json         ← workflow + run state
├── execution_scope.json         ← frozen Stage-6 selector, selected/excluded unit IDs
├── strategy-test/<FEATURE_KEY>/ ← Stage 1: the strategy-test run owning knowledge capture
├── objects_to_create/           ← Stage 2/5 canonical object store (manifest.json,
│                                   metadata.json, shards/*.json) — every NEW run
├── test_progress/               ← Stage 3+ canonical progress store (manifest.json,
│                                   header.md, shards/<family>-NN.md) — every NEW v2 run
├── reviews/test-plan/           ← Stage 4 (v2): per-target review JSON + derived review_result.md
├── derived/                     ← immutable content-addressed aggregate snapshots
├── archive/                     ← migrated legacy bytes + run-artifact-migration.json evidence
├── objects_to_create.json       ← LEGACY monolith (pre-ADR-0027 runs; v1 runs)
├── test_progress.md             ← LEGACY monolith (pre-ADR-0027 v2 runs; ALL v1 runs)
├── reverification_data.json      ← Stage 8.6 join sidecar
├── reverification_report.md      ← Stage 8.6 per-scenario re-verification dossiers
├── review_result.md             ← Stage 4 (v1 legacy root artifact)
├── spawn_manifest_*.json        ← one per spawn point
├── context/                     ← qa_plan_input.md, environment.json
├── test-data/                   ← standalone files (Stage 5)
├── objects/<name>/              ← Stage 5: result.json, meta.json, usage.json, screenshots/
└── scenarios/<id>/              ← Stage 6: result.json, meta.json, usage.json, screenshots/
```
Stage 8.6 `reverification_data.json` and `reverification_report.md` retain credential source references and redact credential values. Read [execution findings reporting](references/execution-findings/reporting.md) before rendering or reviewing these handoffs.
Canonical and legacy forms of the same artifact never legitimately coexist — ordinary reads
fail closed on that ambiguity; only `migrate-run-artifacts` resolves it (see **Canonical Run
Artifacts & Migration**).

The run root is **run-scoped and resolved against the primary checkout**. A
Grok/Codex/Claude managed clone (standalone or linked) is not the data root.
`QA_SKILLS_MAIN_ROOT` is the override. A re-run never clobbers its predecessor,
and a clone or linked worktree does not write runs that die with it. Feature
key is `--run-id`; the run id under `runs/` is minted at Stage 1 and named by `--resume-run-id`.

Strategy-test run dir: `<run-dir>/strategy-test/<FEATURE_KEY>/`, stored ABSOLUTE in
`run.json.strategy_test_run_dir`. It folds under the run so a run is ONE directory and
persisting a backtest means copying one path. `QA_STRATEGY_TEST_RUNS_ROOT` overrides the
parent for tests. Runs created before this layout kept their tree at
`output/strategy-test/runs/<FEATURE_KEY>/`; their stored path still resolves, and the
qa-browser-test run migration does not move it.

## Orchestrator Loop

Each stage emits `SPAWN_MANIFEST: <path>` and exits 0; the calling agent dispatches it and re-enters. For Codex, use the [native manifest-dispatch contract](../../docs/reference/codex-subagent-dispatch.md). For Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
For every Stage 5/6 spawn, follow the [Parent Runtime Termination Adapter](reference/cli-flags.md#parent-runtime-termination-adapter); it is the single contract for post-spawn binding, stalled-child termination, and the global launch fence.

For each spawn point: read the manifest. `entry.dispatch.agentName` set → `runSubagent({ agentName, prompt: entry.dispatch.args.task })`; otherwise spawn a general-purpose Agent with `entry.dispatch.args.task` verbatim. Verify `entry.dispatch.args.output_file` exists after each subagent (retry guard: max 3 attempts). Call `--resume <RUN_ID>`. Repeat until no more `SPAWN_MANIFEST:` signals. Historical serial lanes book one unit at a time: call `mark-dispatched` before spawn so `object_start`/`scenario_start` book the real work start, spawn the child, then on serial lanes re-enter `--resume` immediately so the parent can book the next unit. `parent_idle_after_spawn` in events means the parent violated that contract. Parallel manifests still dispatch independent requests concurrently, then `--resume` once every required output exists.

### MANDATORY: Manifest forwarding contract

The orchestrator **must** forward `entry.dispatch.args.task` unchanged to the subagent.

- **Never paraphrase.** Never strip the `## strategy-test Preflight` block embedded in the task. Do not rewrite or condense it.
- **If the named agent (via `agentName`) is unavailable**, fall back to a general-purpose Agent AND pass the exact `task` string verbatim. Do not write your own prompt.

> **BAD:** "The task was long, so I summarized it: run the scenario, report results."
> **BAD:** "The named agent failed, so I wrote a simpler prompt: execute each step using playwright-cli."
> **GOOD:** Read `entry.dispatch.args.task` from the manifest JSON. Pass that exact string as the `prompt` parameter. Do not modify it.

### Post-Dispatch Verification (Stage 6)

After each Stage 6 scenario subagent completes, the orchestrator must commit the unit so `--status` and post-dispatch verification work correctly. The meta file lives at `scenarios/<id>/meta.json` and is written by `write-meta`. Before the classic three-step pattern, the orchestrator resets/authenticates the pinned browser session. Then, in order:

1. `mark-scenario-dispatched <runDir> <id> --subagent qa-scenario-executor --manifest-path <path> --attempt <request.generation>`. This manual Stage 6 mark clears stale staged screenshots and books the attempt.
2. Spawn the subagent (qa-scenario-executor).
3. `write-meta <runDir> <scenarioId> --agent-name qa-scenario-executor --agent-runtime <copilot|claude|general-purpose> --fallback-used <true|false>`

Subagents write their result to `scenarios/<id>/result.json`; findings sync is automatic inside `write-meta`.

- `--attempt` is **required** and must be the dispatched manifest's `requests[].generation`. It is what charges the retry budget (`MAX_SPAWN_ATTEMPTS`), so it is booked at dispatch, never at manifest emission — rebuilding a manifest you do not spawn costs nothing. A missing or non-positive value is rejected, never coerced to 1.
- `--agent-name` is always the **expected** named agent from the manifest (e.g. `qa-scenario-executor`). Do not set it to `general-purpose` on fallback — it records what was intended, not what ran.
- Set `--fallback-used true` if and only if you dispatched to a general-purpose Agent instead of the named agent. Set `--agent-runtime general-purpose` in that case.
- `write-meta` automatically computes the findings delta from disk — no `--findings-count` flag needed.
- A delta of `0` means the scenario ran but captured no durable findings. When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, Stage 6 will pause and emit a `findings_prompt` manifest for the orchestrator to handle.
- Set `--nothing-durable true` (via `update-meta`) when zero findings is intentional (e.g., scenario confirmed feature works as expected). This suppresses the prompt.
- Call `write-meta` **before** calling `--resume` so `runStage.mjs` can verify it on the next invocation.

If a scenario is marked `degraded` by `runStage.mjs` (stderr: `SCENARIO_DEGRADED`), the run continues — degraded scenarios are visible in `--status` output. Set `ALLOW_FALLBACK=1` to suppress the degraded marking.

### Stage 5 Execution Loop

Stage 5 emits `spawn_manifest_objects.json` and exits. The orchestrator handles Stage 5 directly (see above). Stage 6 emits a **lane batch** (`spawn_manifest_exec_batch.json`, up to `QA_BROWSER_LANES` scenarios, default 5) per resume — or one `spawn_manifest_exec_<id>.json` per resume under `QA_BROWSER_LANES=1`. See **Stage 6 Parallel Dispatch** below.

## Required Environment Variables

| Variable | Description |
|----------|-------------|
| `QA_<ROLE>_<SLOT>_URL` | e.g. `QA_LIBRARY_DEFAULT_URL` — equivalent to `--library-url` |
| `QA_<ROLE>_<SLOT>_USER` | e.g. `QA_LIBRARY_ADMIN_USER` |
| `QA_<ROLE>_<SLOT>_PASS` | Password — process env only, never written to disk |
| `QA_APP_URL` | URL each lane is navigated to before its login check. Full `run.sh` invocations default it to the first configured Library URL; standalone `ensure-lanes-authed` still requires it |
| `QA_BROWSER_PROXY_SERVER` | Optional fallback proxy. A direct curl probe with proxy inheritance disabled always runs first; this proxy is used only when direct access fails and its proxy probe succeeds. `--browser-proxy` overrides it |
| `QA_BROWSER_PLAYWRIGHT_CONFIG` | Run-local Playwright config. Full runs set it to `context/playwright.config.json`; every first browser open uses it |
| `QA_BROWSER_SKIP_CONFIRM` | `true` skips Stage 4.5 gate (prefer `--skip-confirm`) |
| `QA_BROWSER_AUTO_FILE_ISSUES` | `true` enables Stage 9 under `--skip-confirm`; off by default. `GH_ISSUE_SELECTION_OVERRIDE` may select `none`, `all`, or numbers; closed stdin defaults to `none`, writes the result artifact, and never files implicitly |
| `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS` | `1` enables zero-findings prompt manifests at Stage 5 and 6 |
| `QA_BROWSER_LANES` | Stage 6 default 5. Required Library policy requires exactly 5; historical runs clamp to 1–5 (`1` = serial) |
| `QA_BROWSER_PARALLEL` | `false`/`0`/`no`/`off` blocks required Library setup; historical runs use serial Stage 6 |
| `QA_LANE_<k>_USER` / `QA_LANE_<k>_PASS` | Required Library: exactly `ai-admin-1` through `ai-admin-5`, complete credentials, no substitution or serial fallback. Historical runs: distinct per-lane account (k 1-based), read by the `ensure-lanes-authed` verb. Parallel dispatch requires every lane's vars complete and pairwise-distinct; any missing/duplicate/invalid lane is a LOUD serial fallback to 1 lane on `QA_LIBRARY_DEFAULT_USER`/`PASS` — never a silent same-account parallel run (see Stage 6 Parallel Dispatch) |
| `SUBAGENT_RUNTIME` | `copilot` (default) or `claude` |

`<ROLE>`: `LIBRARY`, `WEBSTATION`, or `BI`. `<SLOT>`: uppercased slot name (`DEFAULT` for shorthand).
At least one library URL + user required (flag or env).

## Stage 2 Seed Mode (`--objects-to-create`)

When `--objects-to-create <path>` is supplied (or `QA_BROWSER_OBJECTS_TO_CREATE` is set),
Stage 1 copies the file to `<runDir>/objects_to_create.seed.json` and normalizes it
(flattening `dashboards[]`, `personal_views[]`, `documents[]`, `users[]` into the canonical
`strategy_objects[]` shape → `objects_to_create.seed.normalized.json`).

Stage 2 detects the seed and runs `qa-dep-classifier` in **audit-and-enrich** mode:
keeps every seed entry (drop = retry, capped), fills planner-required fields, and appends
plan-required objects missing from the seed as `source: "audit_inferred"` entries.

Outputs: `objects_audit_report.md` (kept/enriched/inferred tallies + scenario cross-ref),
`audit_summary` block in the Stage 4.5 manifest, and 🆕 prefix on inferred rows in
`test_progress.md`. Re-running `--resume` with a different seed file is rejected
(`seed already locked for this run`).

## Object inventory integration (strategy-object-inventory)

qa-browser-test both **reads** and **writes** the
[`strategy-object-inventory`](../strategy-object-inventory/SKILL.md) — a per-environment store of
reusable test objects at repo-root `environments/<env-id>/inventory/` (a v2 shard directory read
and written only through that skill's locked repository).

- **Read — Stage 2 (seed):** the classifier searches the whole environment inventory for feature-tagged and prerequisite-matching objects, emits genuine matches as `created: true, reused_from_inventory: true`, and skips their recreation. `context/inventory_reuse_manifest.json` records the physical store/digest, candidates, decisions, capabilities, and fallback. An absent store continues normally; a present invalid store blocks loudly.
- **Read — Stage 6 (lane accounts):** required Library runs use only their fixed five administrator accounts; inventory evidence verifies capabilities and fixture visibility for those exact users. Historical runs without the required policy: P0 browser units default to distinct login-capable inventory users, up to `min(5, runnable units, compatible users)`. `context/lane_account_selection.json` records redacted assignments and store provenance; passwords stay runtime-only, and missing credentials trigger the existing loud serial fallback.
- **Write — Stage 5 (sync-back):** after a `created` object commits, `commitUnit` calls a non-fatal
  best-effort `record` hook (`inventorySyncHook.mjs` → `strategy-object-inventory record`) so the new
  object is reusable by future runs. A `partial` object with at least one verified `ready`
  component ALSO syncs — its ready component id(s) recorded as `capabilities[]` on the entry, not
  the whole object. A component-less (advisory-only) record never asserts `deep: true` from a
  cached location/id alone — only a real component/url/capability earns it. Opt out with
  `QA_OBJECT_INVENTORY_SYNC=0`. A missing/disabled inventory never blocks or degrades a run.
  Backfill older runs with `strategy-object-inventory sync-run <runDir>`.

## Stage 2.5 Protocol — Profile Collection (Orchestrator-Driven)

When Stage 2.5 emits `spawn_manifest_profiles.json`, read and follow
[Profile Collection and Registry Secrecy](reference/profile-collection.md) before
resolving missing fields, runtime/registry conflicts, or saving a profile snapshot.
The same reference governs credential storage and plan rendering: preserve the existing
machine JSON/prompt/log masking; the authorized local plan Markdown exception displays
required Library lane access only in the plan header, Setup and derived snapshots.
Read its compatibility rules before rendering canonical-v2, historical-v1 or v3 plans.

## Checkpoint presentation

Before authoring a fresh v2 plan, handling a description FAIL, parsing prose snapshots or resuming interrupted wording publication, read [checkpoint presentation](reference/checkpoint-presentation.md).
Dispatch JSON description packets through the existing planner manifest, then resume for immutable-Checks Setup planning.
Existing stores retain their declared legacy/prose format; v3 retains direct manifest projection.

## Hand-edited plan preparation

For operator-authorized browser execution from edited H3 Setup/Checks, read [edited-plan execution](references/edited-plan/execution.md) for prepare, interrupted active-request resume, findings capture, exclusions and commit.

Run `sync-plan <runDir> --dry-run` before applying hand edits to canonical coverage-v2
preparation state. For explicit source/check adoption, required-pool upgrades, stale
review/approval handling or interrupted-publication recovery, read
[plan synchronization](reference/plan-synchronization.md). Success is preparation validity;
normal review and user approval still follow. The command never dispatches product work.

## Stage 4.5 Protocol — User Plan Approval (Orchestrator-Driven)

Stage 4.5 emits `spawn_manifest_user_approval.json` and exits. Read `type` from the manifest:

**`type: "user_plan_approval"`**:
1. Read the **immutable progress snapshot** at `manifest.snapshot_path` (also exposed as
   `manifest.test_plan_path`; digest in `manifest.snapshot_sha256`) — a content-addressed
   `derived/test_progress.<sha256>.md` copy of the assembled plan, never the mutable root
   artifact. Summarise: total scenarios, P1/P2 breakdown, object count.
2. `AskUserQuestion`: **A) Approve** → proceed to object creation, or **B) Revise** → free-text
   feedback (what to add, fix, or change).
3. Write `<runDir>/user_approval_result.json`:
   - Approved: `{ "approved": true, "snapshot_sha256": "<manifest.snapshot_sha256>" }` → call
     `--resume`. Approval is **digest-bound**: if the plan changed since dispatch (digest
     mismatch), the stale result is preserved, never consumed, and a fresh manifest is
     reissued at the current digest.
   - Feedback: `{ "approved": false, "feedback": "<text>" }` → call `--resume`. v2 runs route
     the feedback to the OWNING shards only (a scope round-trip may ask which units it
     affects); v1 runs reset Stages 3–4 and re-dispatch the planner with the feedback.

**`type: "user_plan_revision"`** — Stages were reset; call `--resume` immediately (no user
prompt). Pipeline reruns Stages 3–4 then re-presents the approval gate.

**`type: "test_objects_decision"`**: present `test_objects_manifest.md` rows whose Decision is still `unresolved`. Collect one of `reuse_inventory` / `create_new` / `operator_provided` / `clone_from_inventory` / `unresolved` per alias; write them by editing the Decision column or as `<runDir>/test_objects_decisions.json`, then `--resume`. `--skip-confirm` does not bypass this gate.

**`--skip-confirm`**: Stage 4.5 auto-completes with no user prompt. Each feedback cycle is
recorded in `events.jsonl` and `task.user_plan_approval_iteration`.

## Stage 5 Protocol — Object Creation (Per-Object Subagents)

Stage 5 emits `spawn_manifest_objects.json` under `requests[]`. `QA_BROWSER_LANES` is a slot cap: independent non-matrix objects and standalone files overlap; `depends_on`, an uncreated `parent`, same-object retry, and matrix DB1 work stay serial. `QA_BROWSER_LANES=1` / `QA_BROWSER_PARALLEL=false` preserves the serial path.

1. **Approval prompt** via `AskUserQuestion`: proceed with creating N standalone files and M
   strategy objects?
2. `env_info` is pre-filled from the credential-free `profiles_snapshot.json` (Stage 2.5) — no
   per-object env prompts. Objects already reused from inventory bypass this merge entirely.
3. Before parallel launch, open/authenticate `qa-<run>-o1..oN` **serially** as `QA_LIBRARY_DEFAULT_USER`; the one-object/one-lane serial path keeps `qa-<run>`. Creation work may overlap only after auth. Then check
   `entry.dispatch.agentName` to determine the commit pattern:

   **Strategy objects** (`agentName: "qa-object-creator"`) — three-step pattern:
   - `mark-object-dispatched <runDir> <name> --subagent qa-object-creator --manifest-path <path> --attempt <request.generation> --session <entry.dispatch.env.QA_BROWSER_PW_SESSION>`
   - Spawn the subagent and poll its managed, generation-scoped `output_path` (`objects/<name>/attempts/<generation>/result.json`).
   - As soon as structurally valid output lands, `write-object-meta <runDir> <name> --agent-name qa-object-creator --agent-runtime <copilot|claude|general-purpose> --fallback-used <true|false> --attempt <request.generation>`; do not wait for the child handle.
   The subagent writes its result to the request's generation-scoped `output_path`; `write-object-meta` promotes it to `objects/<name>/result.json`, and findings sync is automatic. **`mark-object-dispatched` requires `--attempt <request.generation>`** for strategy objects — omitting it exits non-zero rather than silently defaulting to 1, which would collapse a retry's `object_start` onto the SAME idempotency key as the first attempt (never re-recorded); component-scoped retry (below) needs a real, increasing attempt number.

   **Standalone files** (`agentName: "qa-standalone-file-creator"`) — two-step pattern:
   - `mark-object-dispatched <runDir> <name> --subagent qa-standalone-file-creator --manifest-path <path> --attempt <request.generation>`
   - Spawn the subagent.
   Do **not** call `write-object-meta` for standalone files — they write to `test-data/` with no `objects/<name>/result.json`. The reconciler marks them `created` automatically on the next `--resume` call.

4. Poll only `output_path`; after 45 unchanged minutes, use the parent runtime termination adapter above before session close, cleanup, retry, or attempt-3 `blocked`/`RETRY_EXHAUSTED`. Standalone files use `target_path` and no `write-object-meta`.
5. Once every item resolves, close and verify every opened `oN` session (or the serial base session), then call `--resume`.

**Resume semantics:** a `created` item is always skipped. A `partial`/`failed` item is skipped
only when it has no component-level evidence, or every named component is already `ready` — one
whose `components[]` still names a `failed` component is **retryable** up to `MAX_SPAWN_ATTEMPTS`
(3) `object_start` events and reappears in `requests[]` (component-scoped, below).

### Stage 5 — Verified Component Readiness (checklist 2, fix A4)

The creator subagent LIVE-verifies each component after creation — re-open the artifact, read
the actual field, capture a screenshot, and record `{component_id, verified_field,
observed_value, verified_at (ISO-8601), status: "ready"|"failed", evidence_ref}` under
`components[]`. Cached IDs/locations/row-column counts recorded without this live step are
advisory only and must never appear in `components[]`. `deriveObjectStatus` derives the entry's
top-level status from `components[]` alone, never hand-written: all `ready` → `created`; some
ready → `partial`; none ready (array empty/unverified) → `failed` (`NO_COMPONENTS_VERIFIED`).

An object whose entry already carries `components[]` with a `failed` one is a retry candidate.
Its prompt names which components already verified `ready` (do not recreate) and which failed
(re-create and re-verify ONLY these), with each failed component's prior error where recorded.
The result MAY omit already-ready components entirely — `write-object-meta` MERGES the incoming
`components[]` with the prior set by `component_id`: incoming replaces same-id, and a prior
`ready` component absent from the incoming result carries forward **verbatim**. A fully
`created` object is never re-dispatched. Exhausted retries leave the object `partial` with its
failed component(s) documented — terminal for handoff, named via `partialObjectsComponentGaps`.

The matrix (sub-object-v1) per-page prompt applies the SAME per-object scoping inline — page
granularity is retained (the whole page redispatches whenever any object on it lacks
`created:true`), but a retryable object's own line in the prompt names its ready/failed
component scope.

A run predating this schema (no `components[]` at all) is read through the explicit
`legacyObjectAdapter.mjs` — never reinterpreted silently, and its synthetic component never
satisfies a readiness gate. Audit/final/repro reports render a per-object component table
(component, status, verified field, observed value, verified_at, evidence ref) where
`components[]` exists, labeling un-backed cached claims `advisory — no live evidence`;
`reproReportBuilder`'s `resolveUses` resolves through real component records when present, the
adapter otherwise.

### Stage 5 — sub-object-v1 (matrix) per-page builds

When `objects_to_create.json` is a `sub-object-v1` matrix file (single dashboard `DB1` +
`chapters[]`/`objects[]`), Stage 5 emits **one `qa-object-creator` request per page** (not per
object). Each request asks the subagent to open/continue the shared `DB1` session, ensure the
page exists at its placement+layout, build that page's objects in containment order (honoring
`parent`), bind `targets`/`members`, and SAVE. Per-page output lands in `objects/<pageId>/`
(`result.json` lists per-object `created`/`partial`/`failed`). A page already fully `created`
is skipped on resume; the reconciler marks objects `created` by **id** from each page result.
The legacy per-object / per-standalone-file dispatch is unchanged for non-matrix files.

### Findings Capture (Stage 5 — strategy objects only)

After each Stage 5 `qa-object-creator` subagent completes, record findings via `write-object-meta`. This does **not** apply to standalone files (`qa-standalone-file-creator`).

```bash
node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs write-object-meta \
  <runDir> <objectName> \
  --agent-name qa-object-creator \
  --agent-runtime <copilot|claude|general-purpose> \
  --fallback-used <true|false>
```

`write-object-meta` automatically computes findings delta from disk and syncs them into strategy-test skill files — no `--findings-count` flag or manual `sync-findings` call is needed. The sync promotes captured findings into their target skill files, marks each finding `synced_at` in `findings.jsonl`, and git-stages the changed skill files. Stage 7 `finalize` skips already-promoted findings via `gateNonObvious` deduplication.

If zero findings were intentional (confirmed by user), mark the entry:

```bash
node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs update-meta \
  <runDir> <objectName> \
  --nothing-durable true
```

When all items are created and `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, Stage 5 will emit a `spawn_manifest_findings_prompt_objects.json` manifest for objects with `findings_captured: 0` (excluding `nothing_durable: true`).

## Findings Prompt Manifest Handling

When `QA_BROWSER_PROMPT_ON_MISSING_FINDINGS=1`, the skill emits findings-prompt manifests at two points:

- **After Stage 6 scenario dispatch** — `spawn_manifest_findings_prompt_<scenario-id>.json` — one per zero-finding scenario. Fields: `type: "findings_prompt"`, `scope: "scenario"`, `scenario_id`, `findings_count: 0`, `result_path`.
- **After Stage 5 all-done** — `spawn_manifest_findings_prompt_objects.json` — batched list. Fields: `type: "findings_prompt"`, `scope: "stage_5_objects"`, `items: [{object_name, result_path, object_result_path}]`.

**Orchestrator handling:**

1. Detect `type: "findings_prompt"` in the manifest.
2. `AskUserQuestion`: "Scenario <id> (or object <name>) captured 0 findings — was this expected?"
3. If intentional: call `update-meta <runDir> <objectName> --nothing-durable true` then `--resume`.
4. If not intentional: ask the user to re-run the scenario/object subagent and capture findings before resuming.

## Shared Browser Session

Stage 5 uses default-account `oN` sessions; Stage 6 uses distinct-account `wN` sessions. Start with [browser-session-routing.md](../strategy-test/interaction-skills/browser-session-routing.md) for driver choice and ordered recovery; the lane-specific rules below remain authoritative.

Before Stage 1, `run.sh` probes Library directly with proxy inheritance disabled, then tries `--browser-proxy`/`QA_BROWSER_PROXY_SERVER` only after direct failure. It blocks if both routes fail; otherwise `context/browser_preflight.json` records configured versus used proxy, origin, and digest, while every first browser `open` uses `context/playwright.config.json`.

- **Name:** `qa-<basename(runDir)>` — e.g. `qa-BCIN-2681`. Derived in Stage 1, written to `run.json.pw_session_name`, and carried in every Stage 5/6 spawn manifest as `requests[].dispatch.env.QA_BROWSER_PW_SESSION` — which reaches a subagent only under `SUBAGENT_RUNTIME=copilot`, where `runSubagent` applies it. **Under `claude` it reaches nothing:** the dispatch contract forwards `task` verbatim and the Agent tool takes no env, so the manifest env is orchestrator-side bookkeeping (lane validation, lane auth, `distinctLaneSessions`), never a channel to the unit.
- **First unit launches it.** Each unit's prompt begins with a bootstrap snippet naming its session as a **literal** — `unitSessionName(runDir, laneSession)`, resolved before the prompt is built and byte-equal to that request's own env value. Every first `open` receives the run-local `context/playwright.config.json`; inherited proxy variables are never treated as proof that the browser used a proxy. If `playwright-cli list` shows the session the unit reuses it, otherwise it opens it and exports `PLAYWRIGHT_CLI_SESSION`. Nothing in a unit prompt reads `$QA_BROWSER_PW_SESSION`.
- **Cleanup.** After Stage 9 succeeds, the orchestrator closes `qa-<feature>` and any open `qa-<feature>-w1..wN` by name (`playwright-cli -s=<name> close`). If a run is interrupted, close those owned names first — do not `close-all` while sibling features are live. `kill-all` is last-resort for zombies only, never while other features are live. **CDP attach is retired:** subagents must NOT call `playwright-cli attach --cdp=…` — the shared session replaces that path entirely. See `skills/strategy-test/interaction-skills/named-session.md`.

| Env var | Description |
|---|---|
| `QA_BROWSER_PW_SESSION` | Session/lane name in `requests[].dispatch.env`. Orchestrator-side under the `claude` runtime (subagents inherit no env) — the unit gets the same name as a literal in its prompt instead. |
| `PLAYWRIGHT_CLI_SESSION` | Set by the bootstrap snippet inside each subagent so bare `playwright-cli` targets that unit's session. |
| `QA_LIBRARY_DEFAULT_USER` / `_PASS` | Declared by name as `requires_env`; `assertRequiredEnv` fails the dispatch if the ORCHESTRATOR lacks them. Orchestrator-side under `claude` like the row above — but the unit gets the **source, not a literal**: `credentialsSource.mjs` resolves the gitignored `.env` (this worktree → main checkout → `~/.qa-skills`, first one that *defines* the names) and the prompt carries a runnable `set -a; . <path>; set +a`. Rendering the VALUE is forbidden — this prompt is serialized into the run dir, so a literal would write a plaintext secret to disk and invert `stripPasswords`. |

> **Dispatch contract:** `QA_BROWSER_LANES` (default **5**, cap 5) is a slot cap, not a wave barrier. Stage 6 uses `qa-<run>-w1..wN`; Stage 5 independent creation uses `qa-<run>-o1..oN`. Historical runs without the required Library policy can set `QA_BROWSER_LANES=1` or `QA_BROWSER_PARALLEL=false` for the serial path; required-policy runs block conflicting overrides. Per-lane isolation covers run-dir artifacts; each Stage 6 redispatch fences `result.json`, `usage.json`, and `scratch/` under `attempts/<gen>/`, while screenshots remain canonical. On a Silent-child stall, run `closeAndVerifyGone` before advancing generation.
>
> **That isolation stops at the browser — it does not extend to the server.** The `ensure-lanes-authed` verb (below) authenticates each lane as its **own** distinct `QA_LANE_<k>_USER`/`PASS` account, removing the (object, user) server-side state bleed between lanes — and parallel dispatch **requires** this to succeed: on historical runs without the required Library policy, any lane with a missing/duplicate/invalid account forces a LOUD serial fallback to 1 lane on the shared default account, never a silent same-account parallel run. In that fallback every lane would authenticate as the same user against the same objects, so lanes again share server-side state keyed by (object, user): personal prompt answers, view state, and anything any lane commits become visible to every other lane. This is observed, not theoretical — BCIN-8324's scenario-22 was contaminated by a sibling lane's personal prompt answer with no save involved. A lane that sees state it did not create must treat **cross-lane contention as the first hypothesis** and contention-test before reporting a product defect; a contended session is abandoned, never fought.
> **Lane accounts and Stage-5 fixture ownership are NOT reconciled.** Stage 5 creates objects as `QA_LIBRARY_DEFAULT_USER`; lanes authenticate as `QA_LANE_<k>_USER`. For per-user types — subscriptions above all — the run's own fixtures are INVISIBLE from every lane, and a unit sees an empty list, not an error (BCIN-8194 pilot: lane `w1`/`ai-admin-1` could not see one `mstr1` subscription the run had just verified). Report `blocked` naming the mismatch — never `fail`, and never substitute a visible fixture, which would attest to the wrong object. For required Library policy, report setup blocked if the assigned users cannot see the exact fixture. Historical runs may use `QA_BROWSER_LANES=1` for per-user plans. Two socket-path traps also bite here — an over-long session name or the unit's re-pointed `TMPDIR`, plus a `grep -qw` lane false-positive: see `strategy-test/interaction-skills/named-session.md`.
>
> **The `depends_on` gate is inert on v1 plans — it guarantees nothing.** Eligibility computes `(s.depends_on || []).every(...)` (`runStage.mjs`), but `**Depends on:**` is a **v2-only** section key (`V2_SECTION_KEYS`, `parseTestProgress.mjs`); v1's `SECTION_KEYS` has no such field, so on a v1 plan `depends_on` is always `undefined` → `[].every()` → **vacuously true**. Every v1 scenario is unconditionally eligible and a v1 batch carries **no** cross-scenario ordering guarantee. Concurrency safety on a v1 plan rests entirely on the authored scenarios genuinely being independent — the harness does not verify it.

### Stage 6 Parallel Dispatch (default — `QA_BROWSER_LANES=5`)

New Library runs record `library_execution_policy: required-five-ai-admin-v1` and require
w1..w5 mapped exactly to ai-admin-1..5, with all five runtime credentials validated and
authenticated before any launch, including singleton and partial batches. Reserved active
sessions survive replacement authentication. Inventory/default users and serial overrides
cannot replace the required pool. V2 source-scenario ordinal modulo five pins the lane;
v3 uses frozen campaign order so master/canary stay together. Unknown identities block
setup. Mixed Library/nonLibrary work drains one surface partition before switching,
prioritizes eligible Library work when idle, and preserves nonLibrary slots/sessions;
the complete five-account gate still applies runwide. Dependencies, shared-fixture mutexes, exact-user
capability/visibility evidence and separately declared restricted-role accounts remain gates.
See [policy and synchronization](reference/plan-synchronization.md#required-library-pool).

For historical runs without the required Library policy, in a user-provided environment with valid inventory, distinct compatible users are assigned to runnable P0 units before credential validation and manifested in `context/lane_account_selection.json`. Runtime passwords are reused but never persisted; fewer than two credentialed distinct users triggers loud serial fallback.

When Stage 6 emits `spawn_manifest_exec_batch.json` (top-level `parallel: true`, `lane_count`, `lane_sessions[]`, plus one lane-pinned entry per scenario under `requests[]`):

1. **Reset/authenticate lanes — run BEFORE every batch, including the first** (and re-invoked, scoped to only the lanes about to redispatch, inside `dispatch-batch` below). `node scripts/lib/pipeline/runStage.mjs ensure-lanes-authed <runDir>` is a DIRECT, serialized I/O verb (`ensureLanesAuthed.mjs`) — **not** a prompt-text bash block a subagent has to execute (a subagent does not reliably inherit the orchestrator's shell env). It calls `resolveLaneAccounts(envInfo, lanes)` (`laneAuth.mjs`): required Library mode requires all five exact administrator accounts and never falls back; historical parallel mode requires every lane's `QA_LANE_<k>_USER`/`QA_LANE_<k>_PASS` complete AND pairwise-distinct (normalized trim+lowercase) — any lane missing/blank, or any duplicate username, is a LOUD `serial-fallback` to exactly **1 lane** on `QA_LIBRARY_DEFAULT_USER`/`PASS` (never a silent same-account parallel run; `formatLaneFallbackWarning` logs the exact missing var(s) or colliding lane/user pairs). Each lane then authenticates **serialized** — one login attempt per lane, protecting the ~5-failed-login MSTR lockout budget — forcing a hard `goto` before reading `location.href` so a ~30-min idle lapse is caught instead of hiding behind a stale href. Results (never a password value) persist to the redacted `<runDir>/lane_auth.json`. Then **close the base session** — `playwright-cli -s=<run.json.pw_session_name> close`, that field being the authority since no `$QA_BROWSER_PW_SESSION` exists in your shell — so no dispatched unit can fall back onto it and corrupt a lane. The batch dispatch glue clears each unit's staged screenshots after auth and before booking. This is the fix for the BCIN-8171 failure where unauthenticated lanes fell onto one shared session and corrupted each other.
2. **Book the attempt, then dispatch concurrently.** Per `requests[]` entry, in this order — first `mark-scenario-dispatched <runDir> <id> --subagent qa-scenario-executor --manifest-path <path> --attempt <request.generation>`, **then** spawn its `qa-scenario-executor` (manifest-forwarding contract applies — forward `task` verbatim). Its lane, already authenticated in step 1, is pinned **inside the forwarded prompt** as a literal equal to `entry.dispatch.env.QA_BROWSER_PW_SESSION`; do not try to pass that env yourself and do not paraphrase the name, since forwarding `task` verbatim is the only thing that carries it. Run up to `lane_count` at once. The mark goes **before** the spawn, exactly as the serial contract at Stage 6 does it — booking it on the return path instead is a knowledge-loss bug, not a style choice: the mark writes the `scenario_start` retry event, `generationFor` derives the next generation as `attemptCount(id) + 1` from those events, and a hung unit **never returns**, so a deferred mark never runs. `attemptCount` stays `0`, step 4's "fresh generation" is the **same** generation, both attempts share one `attempts/<gen>/` container (defeating the fencing) and mint colliding `<id>:local:<gen>:<seq>` ids — which `duplicate_target` then resolves by suppressing **both** copies *and* the unrelated valid attempt-1 claim. Booking at dispatch also keeps the retry budget honest: an attempt that hangs is an attempt that was spent.
3. **Poll each `output_path`; commit when valid** — do not wait for a child return. Invoke `advance-dispatch-pool <runDir>` as slots change; it uses the same admission/commit path and emits only newly free-slot launches:
   - `write-meta <runDir> <id> --agent-name qa-scenario-executor --agent-runtime <runtime> --fallback-used <bool> --parallel true --generation <entry.generation>`
   `commitUnit` promotes `attempts/<gen>/result.json` → canonical under `commitLock` (single-writer), so concurrent commits are safe.
4. **On 45 unchanged minutes at `output_path`:** follow the parent runtime termination adapter above. Until the exact receipt validates, `advance-dispatch-pool` returns `termination_required`; sibling commits continue but the global fence suppresses every new launch. Scratch/screenshots never reset this clock.
5. Continue polling and advancing until all eligible units resolve. After confirmed termination, attempts 1–2 may retry at a fresh generation and attempt 3 commits `blocked`/`RETRY_EXHAUSTED`. The serial path remains one request at a time.

### Batch Orchestration Verbs (`prep-batch` / `dispatch-batch` / `advance-dispatch-pool` / `commit-batch`)

The **three-step per-unit commit pattern** documented above under **Post-Dispatch Verification (Stage 6)** remains the mechanism for dispatching and committing a **single** unit, and is what these three verbs build on internally. This trio is an alternative, higher-level path driving an **entire batch's** attempt-spend and commit decisions through one CLI call each — see `reference/cli-flags.md`'s **Batch Orchestration Verbs** table for the full per-verb contract.

1. `prep-batch <runDir>` — preserves event-derived active requests and fills only free slots; it never retargets an active generation. A historical serial fallback stays exactly one laneless request; required Library policy never selects fallback.
2. `dispatch-batch <runDir>` — revalidates the prepared batch end-to-end and, only if every request passes, books the real attempt-spend (`scenario_start`/`spawn` events) and writes the launch manifest. Validate-all-then-book — one bad request aborts the whole round. On historical runs it re-announces any `serial-fallback` decision itself and refuses (`SERIAL_FALLBACK_FANOUT`) a non-parallel batch holding more than one request. Every booking is recorded in `<runDir>/batches/booked_attempts.json` **before** it is booked, so a crash mid-loop can never leave a spent attempt without a launch request on disk; the return value reports any such unit under `booked_not_launched`.
3. `advance-dispatch-pool <runDir>` — observes recorded output paths and commits valid current generations at file mtime. A 45-minute stall follows the parent runtime termination adapter above; unresolved termination suppresses every new launch.
4. `commit-batch <runDir>` — folds every DISPATCHED request's result back into canonical state **best-effort and independently**; one unit's bad/missing result never stops or rolls back another.

`commit-batch` reports `{ batch_hash, outcomes: [{ unit_id, outcome, detail? }] }`, `outcome` one of `committed` / `already_committed` / `missing_result` / `invalid_result` / `stale_generation`. Exit `0` **iff** every outcome is `committed`/`already_committed`; `1` if some unit is still unresolved (retry-safe — re-run once fixed); `2` on a batch-level failure.

The exact `--session-owner-dir` is pinned in prepared-batch and stage-dispatch state. Later dispatch, commit, advance, and reconcile calls default to that recorded owner and reject a conflicting explicit value. Active historical records without owner metadata use the controlled `SESSION_OWNER_DIR` checkout default; owner recovery never derives from `runDir` or `QA_STRATEGY_TEST_REPO_ROOT`.

### Operator Recovery Verbs (`waive-gate` / `record-manual-gate` / `reingest-unit` / `invalidate` / `rebind` / `reset-dependency-classification`)

Explicit repairs for a run that would otherwise be stuck or silently wrong; each replaces a hand-edit of one run artifact. `reference/cli-flags.md`'s **Operator Recovery Verbs** table is the contract — exact gate ids, per-verb refusals, and a real invocation of each. The five below are served by `run.sh <verb> <runDir> …` and by `runStage.mjs` directly. A sixth, `bin/strategy-test-run rebind <qaRunDir> --run-dir <path>`, belongs to a different CLI: it re-points a stranded run at a live strategy-test run dir (usually after the worktree the run began in was deleted) — **without it, `capture-finding` degrades to a silent no-op and the run keeps executing while recording nothing.**

1. `waive-gate <runDir> --gate <id> --reason <text> --approved-by <who>` — records an attributed waiver for one v3 run-accounting gate into `coverage_v3_gate_waiver.json`. The ids are `initial_amplification`, `realized_amplification`, `p0p1_fixture_block`, `total_fixture_block` — **not** the `p0p1FixtureBlockMax` metric key, which `addWaiver` rejects. Use when a gate is irreducibly unsatisfiable; without a waiver the run can never complete and `execution` never records its terminal `end` event. Both `--reason` and `--approved-by` are required; an unknown gate id writes nothing. A waived gate is re-stated in `coverage_v3_metrics.json`'s `gate_waivers[]` and rendered as **Waived Gates** in the final report — never silent, and the underlying metric is never rewritten.
2. `record-manual-gate <runDir> --unit-id <id> --verdict <pass|fail|blocked|unsupported> --reason <text> --approved-by <who>` — closes ONE `manual_required` unit with attributed off-browser evidence. `manual_required` blocks completion by design, and the planner freezes every `mobile`/`workstation_native_editor`/`manual` campaign there, so this is how such a run finalizes without waiving a gate wholesale. The unit must be gated in the frozen manifest — an ordinary `pending` unit is refused, that being `reingest-unit`'s job. Append-only, so a verdict can be revised.
3. `reingest-unit <runDir> --unit-id <unit_id>` — forces one already-terminal unit's current `result.json` into the journal as a corrective event. Ordinary ingestion does this automatically when the unit's on-disk `meta.json` `attempt` exceeds its latest journal event's attempt; reach for the verb only when the correction reuses the same attempt number.
4. `reset-dependency-classification <runDir>` — resets Stage 2 (`dependency_classification`) to `pending` so re-running it regenerates `objects_to_create` restamped with the current plan's `source_plan_sha256`. Use when Stage 5 refuses with `OBJECTS_TO_CREATE_STALE` (the plan moved out from under Stage 2's original classification). It resets stage status only — the stale `objects_to_create/` directory is left in place, so Stage 2 will refuse to overwrite it with `OBJECTS_ALREADY_EXISTS` unless it is removed first. **Without removing that directory too, the run stays wedged on the same staleness error it was meant to fix.**
5. `invalidate <runDir> --reason-file <path>` — stamps `run.json.invalidated` and `INVALIDATED.md` in place (nothing is moved). `run.sh --invalidate <KEY>` defaults to `latest_run_dir`; `--resume-run-id` is required for an unfinalized run. `--check` is the read-only pre-flight.

### Stage 6 Preflight Warm-Up

Before dispatching the first Stage 6 scenario subagent, the orchestrator must run the **Stage 6 preflight** once. The preflight is built by `buildSessionPreflightBlock()` in `scripts/lib/browser-session/sessionPreflight.mjs`.

The preflight:
1. **Ensures the shared session is alive** (same open/reuse logic as the per-unit bootstrap).
2. **Detects a login page and authenticates** per `skills/strategy-test/interaction-skills/login.md` — so login cost is paid once up front, not by whichever scenario runs first.
3. **Navigates to the dashboard `/edit` URL** so the editor is loaded before any scenario runs.
4. **Asserts the authoring toolbar canvas node is present** via `playwright-cli eval`; exits non-zero with a clear message if absent.

**Fail fast:** if the preflight exits non-zero, do NOT proceed with Stage 6 scenario dispatch. The dashboard editor is not ready. Fix the URL, auth, or environment issue before re-running.

The preflight uses the selector `[data-feature-id^="authoring-toolbar"]` (default) as the canvas-ready signal. This is the most stable indicator that the Library 26.07 dashboard editor is fully mounted — documented in `domain-skills/library/dashboard-authoring/insert-toolbar.md`. Pass `canvasSelector` to override for non-Library surfaces.

The `dashboardUrl` (full `/edit` URL) must be supplied by the orchestrator from `objects_to_create.json` or run context. If unavailable, the emitted snippet contains a clearly-marked `DASHBOARD_EDIT_URL` placeholder. Builder: `buildSessionPreflightBlock({ headless, sessionName, dashboardUrl, canvasSelector })` in `scripts/lib/browser-session/sessionPreflight.mjs`. `sessionName` is **required** and read from `run.json.pw_session_name` — that field is the authority, since no session env var exists in your shell. The block renders it as a literal and the builder refuses it if it is absent, not shell/grep-safe, or over the macOS socket budget (`assertSessionNameFits`, the one definition). It used to interpolate `$QA_BROWSER_PW_SESSION`, which left this — the one step in the skill a human runs that opens a browser — with no name to budget-check at all: an over-budget run opened here with `listen EINVAL`, bound nothing, and was still reported `status: open` by `playwright-cli list`. The **Stage-5.5 hand-open of the lanes is retired** for the same reason — it opened the sessions step 1 already opens, one step ahead of the only guard that refuses an over-budget name.

## Cost Tracking
See [Cost Tracking](reference/cost-tracking.md).

## Screenshot Hygiene

Screenshots land at the **repo root** when a subagent captures with a relative filename from a shell whose working directory is the repo root.

**Pinned staging** — the prompt routes every child capture through `playwright-cli screenshot --filename="<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png"`. Names use a three-digit sequence plus lowercase kebab-case slug. Results cite the same basename at the canonical scenario/object location, such as `scenarios/<unitId>/screenshots/NNN-slug.png` or `objects/<unitId>/screenshots/NNN-slug.png`.

**Orchestrator-owned hop** — the child writes only to staging and cites only canonical storage. The orchestrator's dispatch glue owns stale cleanup. On the classic path, the manual Stage 6 mark clears staging and books the attempt before spawn. Batch dispatch and Stage 5 dispatch clear staging before their mark calls book the attempt; those mark calls do not own cleanup. Commit owns the exact-basename copy into canonical storage before the legacy stray auditor runs. Hop copies never enter auditor renumbering, and copy failures prevent terminal success.

**Manual cleanup** — `bin/qa-cleanup-strays [--dir <path>] [--dry-run]`.

**`.gitignore`** — root-anchored patterns (`/.shots-*/`, `/.tmp-screenshots*/`, `/.screenshots/`, `/[0-9][0-9][0-9]-*.png`, `/s[0-9]*-*.png`, `/scenario*.png`) prevent accidental commits.

## Stage-9 Defect Filing — Precision Gate (default OFF)

Stage-9 defect issue filing is **off by default**; both env vars are required:
`QA_BROWSER_FILE_DEFECTS=true` + `QA_BROWSER_DEFECTS_PRECISION_MEASURED=true`.
The precision var must only be set after Plan-D holdout measurement (see SKIPPED.md).
Without both flags, Stage-9 writes `product_defects_triage.json` (report-only) only.
`QA_BROWSER_DEFECT_SEVERITY_GATE` (default `high`) sets the minimum filing severity.
