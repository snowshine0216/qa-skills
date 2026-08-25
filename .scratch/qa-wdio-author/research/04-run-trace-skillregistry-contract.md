# What run-trace and skillRegistry contract must qa-wdio-author copy?

Type: research
Ticket: `.scratch/qa-wdio-author/issues/04-run-trace-skillregistry-contract.md`
Status: answered
Date: 2026-08-24

Authority (primary sources only): `tools/run-dashboard/README.md`, `tools/run-dashboard/skillRegistry.mjs`, `lib/run-trace/` (layout, schema, events, writer, operatorHalt, operatorRequest, reportIo, completeness, runRegistry, resolveRunDir, status, invocations), one QPO instrumenter (`skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs` + `cost/costTrackerHook.mjs`), one QBT instrumenter (`skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs` + `unit-commit/eventsLogger.mjs`), `docs/agents/skill-layout.md`. Reserved stage *names* are ticket 06, not this ticket.

## Answer

An L0 row is automatic once a managed directory exists at `<primary-checkout>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/` with a readable `run.json`; the dashboard does not need a registry entry for that. A QPO/QBT-style L2 ledger is a different contract: register `pipeline` + `phaseNotes` + `costEvents` as **one fact** in `tools/run-dashboard/skillRegistry.mjs`, write the matching cost file (`cost_events.jsonl` — do not invent a third name), append a closed `trace.jsonl` (`stage`/`step`/`io`/`llm`/`gate`/`invocation`) whose `(stage, attempt)` keys join the cost oracle, declare io and invocation allowlists per reserved stage, persist operator-ask halts as `HALT_REASON:` + `NEXT_ACTION:` (plus a `phase_halt` step; do not add a new `ASK_MARKERS` enum), and write `run_report.json` plus the durable twin under `<primary-checkout>/runs/qa-wdio-author/<FEATURE>/<run-id>.json`. Without the registry triple, L2 lists only stages that already left a trace and looks complete.

## L0 minimum vs L2 full-ledger minimum

### L0 — a row on the board (not the whole trace)

L0 is a filesystem walk of `<main-root>/output/*/*/runs/`, not a registry lookup (`tools/run-dashboard/README.md` “An empty board”; `lib/run-trace/indexIo.mjs`). A skill with **no** `skillRegistry` entry still appears. `skillProfile` for an unknown name returns `{ pipeline: [], phaseNotes: {}, costEvents: 'cost_events.jsonl' }` and does not throw (`skillRegistry.mjs` `EMPTY`).

Minimum for a truthful L0 row:

1. **Managed mint** on the **primary checkout**, never a Grok/Codex/Claude clone: `output/qa-wdio-author/<FEATURE>/runs/<run-id>/`. `FEATURE` and `run-id` must match `SEGMENT_RE` (`^[A-Za-z0-9][A-Za-z0-9._-]*$`) in `lib/run-trace/layout.mjs`. Typical feature is a Jira key (`BCED-5250`).
2. **Mint through the shared resolver**, not `mkdir` of a feature-flat dir: `lib/run-trace/cli/resolveRunDir.mjs --skill qa-wdio-author --feature <FEATURE>` → `mintRunDir` (`runRegistry.mjs`). Uniqueness is `mkdir({ recursive: false })`; the id string is a label (`<compact started_at>-<run_key[0:8]>`, `-r2` on `EEXIST`). Pointer file `latest` sits **beside** `runs/`, never inside it.
3. **`run.json`** with at least:
   - `run_key` (UUID of *this* run, not the feature key)
   - `started_at` (ISO)
   - `finalized_at` (`null` until the run actually closes; first stamp wins)
   - start provenance (`version_at_start`, `git_sha`, `flags`) from `lib/run-trace/stampProvenance.mjs`
4. **`task.json`** is not required for the walk, but every later stage that `loadState`s will read it; write it at mint (QPO `phase0` / QBT `init` both create both state files).
5. Status on L0 is **derived live**, not trusted off a stale durable record: `finalized` / `in_progress` / `abandoned` / `unknown` (`lib/run-trace/status.mjs`). Activity tail reads `trace.jsonl` **and both** cost filenames (`cost_events.jsonl` and `events.jsonl`) so a paused spawn is not abandoned. Unreadable `run.json` is `unknown`, never `in_progress` (that status stands the completeness gate down).

L0 does **not** require `trace.jsonl`, a cost file, `run_report.json`, or a registry entry. That is exactly “merely a row on L0”.

### L2 — the whole trace (reserved ledger, not “what ran”)

L2 is one run’s **reserved phase ledger**: every registered phase, run or not, plus per-phase parameters, declared files, agent prompts, errors, gates, artifacts (`README.md` “The four levels”). The dashboard either serves a committed `run_report.json` or **recomputes in memory** through `buildRunReport` using `skillProfile(skill)` (`server.mjs` `computed`). A committed report without a registry still renders its own stages; a live/stale directory **without** a pipeline notice is: *“no pipeline is registered … lists only the stages that left a trace — a phase that never ran is absent rather than shown as not_run”*. That is how QBT used to show `0 phases` / `pass, 0 violations` (`tools/run-dashboard/tests/skillRegistry.test.mjs`; `docs/handoffs/2026-07-30-qbt-instrumentation-and-verification.md`).

L2 full-ledger minimum, all of it:

| Piece | Why L2 dies without it |
|---|---|
| `skillRegistry` entry: `pipeline` + `phaseNotes` + `costEvents` as **one fact** | Pipeline without the matching channel reserves N rows that all read `not_run` — “a confident wrong answer”. Channel without pipeline (or neither) is an empty recompute. |
| Reserved `TRACE_PIPELINE` `{ gate, stage, index }` | Completeness expectations come from the pipeline × cost oracle, **never from `trace.jsonl`**. Ticket 06 owns the ordered names; this ticket owns that they must be registered. |
| `phaseNotes[gate] = { label, note }` for **every** reserved gate | Partial notes print some rows’ id twice (`label` falls back to `stage.stage`) and leave `not_run` unexplained. Labels must not be the stage id. QBT notes are plain text; QPO notes are HTML and get `stripMarkup` in the registry — copy the QBT authoring style. |
| Cost file whose **filename matches `costEvents`** | `reportIo.readCostEvents` has **no fallback**. Wrong name ⇒ no attempts ⇒ every reserved phase `not_run`. Only `kind: 'start' \| 'end'` open/time an attempt. |
| `trace.jsonl` via `lib/run-trace/writer.mjs` | Closed kinds: `stage`, `step`, `io`, `llm`, `gate`, `invocation` (`schema.mjs` `RECORD_KINDS`). Join key `<stage>::<attempt>` must match the cost file (`events.mjs` imports `keyOf`/`normalizeAttempt` from `lib/cost-tracker/lifecycle.mjs`). Attempt is read **from the cost file**, never hardcoded `1`. |
| Dual-channel lifecycle | Cost hook writes open/fail/close (or start/end). Trace writes `stage` `open` then `close`/`fail`/`skip`. A `SPAWN_MANIFEST` is a **pause**: cost stays open, trace writes `step` `spawn_pause` and **no** terminal stage row (`phaseTrace.mjs` / `stageTrace.mjs` headers). Closing either channel on spawn makes every live run look broken. |
| Declared `io` grounded in real read/write sites | Completeness turns “declared but absent” into a violation. A guessed path is worse than no row. `declared: false` for optional reads. Every dispatched stage reads `task.json` + `run.json` except the minting stage (those files do not exist at open). |
| Invocation **allowlist** | `kind: 'invocation'` `params` is a plain object copied from an explicit list, never `process.env` swept. Empty `{}` means “called with no allowlisted params”; **missing row** means unmeasurable. Password / user secrets stay off the list (map: password never in artifacts). |
| `operator_request` **or** `operator_request_capture` on `run.json` | First capture wins; a later different text is an amendment. A gap is **not** stored under `operator_request` (`CAPTURE_FIELD = 'operator_request_capture'`). Capture must never fail the run. |
| Operator-ask halt classified by existing `operatorHalt.mjs` | Dashboard `operatorHaltView.mjs` paints `halted — waiting for an operator answer` from (a) stage `error` text and/or (b) a `step` named `phase_halt` whose reason is an operator ask. A markdown halt file alone is an undeclared artifact, not a halt. |
| `run_report.json` + durable copy | Skill-owned `runReportCli` calls `generateRunReport({ runDir, pipeline, costEventsFilename })`. Writer stamps `generated_at` at the I/O boundary and writes the **same bytes** to `<runDir>/run_report.json` and `<main-root>/runs/<skill>/<feature>/<run-id>.json`. Unmanaged dirs (`QA_WDIO_RUN_DIR` override, relative path, not under `output/…/runs/`) skip the durable slot and **must log** `DURABLE_RECORD_SKIPPED`. |
| `finalized_at` + `latest` pointer on real close | Completeness is `not_yet_evaluated` while `in_progress`. Never invent `finalized_at` so the gate will fire. |

Artifact *tree* under the run dir follows `docs/agents/skill-layout.md` (`context/`, `source/`, `work/`, `ledger/`, `reports/`) for skill-owned work product. Observability files (`run.json`, `task.json`, `trace.jsonl`, `cost_events.jsonl`, `run_report.json`, halt markdown) live at the run root, as QPO/QBT already do.

Dashboard is **display-only**. Resume is CLI (`--resume` / `--run-id`). Do not invent a dashboard form (`README.md` “No control plane”).

## Recommended cost filename

**`cost_events.jsonl`.** The only two legal names are `cost_events.jsonl` (QPO, ablation/v5/v6, `COST_EVENTS_FILENAME`, and `EMPTY`) and `events.jsonl` (QBT only). Do not invent a third.

Why this skill takes the QPO name:

- There is no existing `eventsLogger` whose idempotency key and on-disk history would break if the file were named `cost_events.jsonl`. QBT kept `events.jsonl` for that reason alone (`reportIo.mjs` header; `plans/2026-07-28-run-trace-qa-browser-test.md` decision 3).
- Operator-ask / CLI halt-resume is the QPO analog (`map.md`), and QPO’s oracle is `cost_events.jsonl` written by `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs` using `lib/cost-tracker/lifecycle.mjs` (`kind: 'start'` + `lifecycle: 'open'` / `'end'` + `'close'|'fail'|'skip'`).
- Completeness and stage wall-clock **ignore every kind except `start` and `end`**. QBT’s extra kinds (`spawn`, `scenario_start`, `review_dispatched`, …) are why `review_dispatched.attempt` (per-digest) would otherwise invent untraced attempts. A new skill that copies `eventsLogger` wholesale inherits that trap for no gain.
- If the registry entry is forgotten, `EMPTY.costEvents` is already `cost_events.jsonl`. Writing `events.jsonl` and forgetting `costEvents: 'events.jsonl'` is the empty-ledger bug in reverse: reserved rows (if any) or, with an empty pipeline, a “looks complete because nothing reserved” board.

Write lifecycle with `buildOpenEvent` / `buildCloseEvent` / `buildFailEvent` / `buildSkippedEvent` (or `buildStartEvent` / `buildEndEvent`). Fire-and-forget: a dead cost hook must not fail the run. Register `costEvents: COST_EVENTS_FILENAME` (i.e. `'cost_events.jsonl'`) **in the same object** as `pipeline`.

## Halt marker strategy

**Reuse `HALT_REASON:` + `NEXT_ACTION:` (QPO `formatStructuredHalt`). Do not add a new named enum to `ASK_MARKERS`.**

`lib/run-trace/operatorHalt.mjs` already classifies an operator ask two ways:

1. Substring match on the **existing** named markers: `HALT_ROUTING_UNCONFIRMED`, `HALT_DESIGN_LINK_UNCONFIRMED`, `HALT_UX_PREFLIGHT`, `HALT_COLLAPSE_UNCONFIRMED`, `HALT_CAPABILITY_DISCOVERY_PROPOSED`. These are QPO routing/UX/capability asks. None of them is a WDIO automation-user / automation-plan / missing-object / CI-job-destination ask. Reusing them would **mislabel** a WDIO halt as a QPO one.
2. **Generic pair**: the error text contains **both** `HALT_REASON:` and `NEXT_ACTION:`. That is the path `formatStructuredHalt` already emits (`skills/qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs`). Ticket 12’s “lock `HALT_*` names” can live in the **reason string** (`HALT_REASON: automation-user-unconfirmed`) without a shared-lib enum change.

Dashboard classification (`lib/run-trace/dashboard/operatorHaltView.mjs`):

- A `step` with `name`/`step` `phase_halt` **and** an operator-ask reason is `halted`, not a mechanical failure.
- A stage `error` that is an operator ask is stripped from the failure bucket; last-attempt outcome is `halted` unless the run is `abandoned`/`failed`.
- A `TypeError` / missing `HALT_REASON:`+`NEXT_ACTION:` is a **failed** phase. A new `HALT_AUTOMATION_USER` token that is **not** in `ASK_MARKERS` and **not** paired with `HALT_REASON:`/`NEXT_ACTION:` paints as a crash.

Copy QPO halt *persistence*, not a new classifier:

- Throw / print the structured block (so CLI resume text is on stderr and in the stage `error`).
- Record a trace `step` `phase_halt`: `status: 'halted'` when `isOperatorAskHalt(error)`, else `failed` (`phaseHaltPersistence.mjs` `recordPhaseHaltStep`).
- Write `halt_<stage>.md` as an **artifact** the operator reads; it is not what `operatorHalt.mjs` classifies. `operatorHalt.mjs` never opens files.
- Do **not** edit `lib/run-trace/operatorHalt.mjs` unless a later grilling proves a named marker is required *and* the generic pair is insufficient. Adding a marker is a shared-lib change; this research ticket forbids implementing it.

Resume remains CLI. Dashboard cannot submit answers.

## Copy-list (modules / patterns, with paths)

Copy **patterns and call sites**, not QPO/QBT domain tables. Layout new skill code under `skills/qa-wdio-author/scripts/lib/<domain>/` (`docs/agents/skill-layout.md`).

### Mint + primary-checkout layout

| Copy | Path |
|---|---|
| Path algebra | `lib/run-trace/layout.mjs` (`outputRootFor` / `runDirFor` / `durableRecordFor` / `latestPointerFor`) |
| Run id | `lib/run-trace/runId.mjs` |
| `mkdir` uniqueness | `lib/run-trace/runRegistry.mjs` `mintRunDir`, `writeLatestPointer` |
| Resume / refuse | `lib/run-trace/resolveRunDir.mjs`, `lib/run-trace/runResolution.mjs` |
| Bash CLI | `lib/run-trace/cli/resolveRunDir.mjs --skill qa-wdio-author --feature <FEATURE> --override-env <VAR>` |
| Main root | `lib/run-trace/mainRoot.sh`, `lib/run-trace/paths.mjs` |
| Skill `common.sh` pattern | `skills/qa-plan-orchestrator/scripts/lib/common.sh` (or QBT twin): `REPO_ROOT` = primary checkout, `CODE_ROOT` = this worktree, `resolve_run_dir` / `latest_run_dir` |

### `run.json` / `task.json`

| Copy | Path |
|---|---|
| Identity fields | QBT `skills/qa-browser-test/scripts/lib/run-context/runIdentity.mjs` (`run_key`, `started_at`, `finalized_at: null`, first-finalize-wins) **plus** QPO `workflowState/workflowStateDefaults.mjs` `defaultRun` for `blocking_issues` if halt persistence needs it |
| Provenance stamps | `lib/run-trace/stampProvenance.mjs` (`stampStartProvenance` at mint, `stampFinalizeProvenance` at close, `pointLatestAtRun` only for managed dirs) |
| Sticky trace-loss flag | `lib/run-trace/stickyFlag.mjs` (writer already records; `saveState` must merge it, as QBT `workflowState.saveState` does) |

### Trace channel (QPO instrumenter to copy)

| Copy | Path |
|---|---|
| Closed schema | `lib/run-trace/schema.mjs` |
| Builders | `lib/run-trace/events.mjs` |
| Append-only writer (never throws) | `lib/run-trace/writer.mjs` |
| Stage brackets | `skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs` — `beginPhaseTrace` / `endPhaseTrace` (open → invocation → io in → capture; close/fail → io out → llm sweep; spawn → `spawn_pause` sync write, no close) |
| QBT twin (same contract, different names) | `skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs` |
| Attempt from cost oracle | QPO `workflowState/phaseLifecycle.mjs` `resolveTraceAttempt`; QBT `trace/stageAttempt.mjs` (only `start`/`end`) |
| Named steps | QPO `trace/stepTrace.mjs` |
| Gate records | QPO `postValidate/validationTrace.mjs` (`buildGateRecord`) |
| LLM records | QPO `trace/llmSweep.mjs` / QBT `trace/stageLlmChannel.mjs` (only if the skill actually `SPAWN_MANIFEST`s) |

### Cost channel (QPO instrumenter to copy)

| Copy | Path |
|---|---|
| Lifecycle builders | `lib/cost-tracker/lifecycle.mjs` |
| Bare start/end | `lib/cost-tracker/index.mjs` `buildStartEvent` / `buildEndEvent` |
| Hook + filename | `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs` + `costTrackerHookRunDir.mjs` (`cost_events.jsonl`, fire-and-forget exit 0) |
| Driver | QPO `scripts/run.sh` `run_phase`: `open` before node; **do not close** on `SPAWN_MANIFEST:`; `fail` on nonzero; `close` on success |
| Do **not** copy as the oracle | QBT `unit-commit/eventsLogger.mjs` (keep `events.jsonl` + extra kinds). Fine to read later for WDIO-specific telemetry, not as `costEvents`. |

### Registry + reserved pipeline + notes

| Copy | Path |
|---|---|
| Registration site | `tools/run-dashboard/skillRegistry.mjs` — add `'qa-wdio-author'` next to QBT (plain-text notes, `costEvents: COST_EVENTS_FILENAME`). Do not copy QPO `resolveArtifactOwnership` unless a later ticket needs it. |
| Pipeline shape | QBT `run-context/stagePipeline.mjs` (one vocabulary: `gate === stage`) unless ticket 06 introduces a separate gate-id language, in which case copy QPO `workflowState/phasePipeline.mjs` `PHASE_TO_GATE` |
| Notes | QBT `docs/stageLegendNotes.mjs` + drift guard (`reference/stage-legend.md` / `stageLegendDoc.test.mjs`). QPO HTML notes + `stripMarkup` are the wrong authoring style for a new skill. |
| Pin | `tools/run-dashboard/tests/skillRegistry.test.mjs` (pipeline nonempty, every gate documented, cost channel named, labels ≠ stage ids) |

### Declared io + invocation allowlist

| Copy | Path |
|---|---|
| Io table discipline | QPO `cli/phaseDeclaredIo.mjs` **and** QBT `trace/stageDeclaredIo.mjs` headers: guessed path forbidden; `task.json`/`run.json` on every stage; minting stage optional; `declared: false` for optional |
| Invocation allowlist | QPO `cli/phaseInvocationParams.mjs` + QBT `trace/stageInvocationParams.mjs`: explicit env/task keys; omit password, user identity, raw URLs if they can carry tokens; absent value stays absent |
| Reducer | `lib/run-trace/invocations.mjs` (`null` ≠ `{}`) |

### Operator request

| Copy | Path |
|---|---|
| Pure model | `lib/run-trace/operatorRequest.mjs` |
| I/O edge | QBT `run-context/operatorRequestCapture.mjs` if the skill does not mine `task.raw_user_request_text`; QPO `phase0/operatorRequestCapture.mjs` if it does. Env var e.g. `QA_WDIO_REQUEST_FILE`, never argv. |

### Halt + resume

| Copy | Path |
|---|---|
| Classifier (read, do not extend) | `lib/run-trace/operatorHalt.mjs` |
| Structured text | `skills/qa-plan-orchestrator/scripts/lib/postValidate/structuredHalt.mjs` |
| Persist file + `phase_halt` step + `blocking_issues` | `skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseHaltPersistence.mjs` |
| Dashboard projection (already wired) | `lib/run-trace/dashboard/operatorHaltView.mjs` |

### Report + durable copy

| Copy | Path |
|---|---|
| Writer | `lib/run-trace/reportIo.mjs` `generateRunReport` |
| Skill CLI | QPO `scripts/lib/trace/runReportCli.mjs` **or** QBT twin — same flags, pass **this** pipeline and `costEventsFilename: 'cost_events.jsonl'` |
| Completeness (do not fork) | `lib/run-trace/completeness.mjs` (pipeline parameter; cost-only expectations) |
| Status | `lib/run-trace/status.mjs` |

### What not to copy

- QBT-only dashboard special cases in `tools/run-dashboard/server.mjs` (`coverage_execution_manifest.json`, execution contract/evidence, browser preflight) — hardcoded `skill === 'qa-browser-test'`.
- QPO `artifactOwnership.mjs` / `resolveArtifactOwnership` unless a later ticket needs producer/consumer projection.
- A third cost filename, a new `RECORD_KINDS` member, or a dashboard write route.
- Knowledge dashboard (`tools/knowledge-dashboard`) — map out of scope.

## Easy-to-get-wrong

1. **Minting under the worktree `output/`.** Dashboard and CLI resolve `mainRoot` to the primary checkout. Clone-local runs are invisible on L0 and unmanaged for durable copy.
2. **Feature-flat dirs** (`output/qa-wdio-author/BCED-5250/` without `runs/<id>/`). The walk only enumerates `…/runs/`. Re-runs clobber; migration falls back to directory-name ids.
3. **`run_id` = feature key.** That is the QBT history-erasure bug. `run_id` (Jira key) ≠ `run_key` (this run’s UUID). Minted directory name is `formatRunId(started_at, run_key)`.
4. **Registry pipeline without matching `costEvents`.** All reserved rows `not_run`. Worse than no entry.
5. **Writing `events.jsonl` while registering (or defaulting) `cost_events.jsonl`.** `readCostEvents` does not sniff the other name. Index activity-tail *does* read both; L2 gate does not. The two views then disagree about whether the run started.
6. **Inventing `wdio_events.jsonl` / `cost.jsonl`.** Forbidden. Completeness will not see it.
7. **Copying QBT extra event kinds into the cost oracle.** Only `start`/`end` may open attempts. `review_dispatched.attempt` is the documented landmine.
8. **Hard-coding `attempt: 1` in trace records.** Join key diverges from the cost file on the first resume; completeness reports `untraced` on a healthy retry.
9. **Closing cost/trace on `SPAWN_MANIFEST`.** A spawn is a pause. Median QPO/QBT run looks like an open attempt with a `spawn_pause` step.
10. **Guessed declared-io paths.** Permanent false `missing_declared_artifact`. A stage with no io row is legal; a wrong row is not. Optional reads use `declared: false`.
11. **Sweeping `process.env` into `invocation.params`.** Append-only + copied run dirs = credentials forever. Allowlist only. Password never appears (map). `params` must be a plain object, not `null`/array (renders as “no arguments”).
12. **Missing invocation rows rendered as empty tables.** Reducer returns `null` for “nobody recorded”; `{}` means “allowlist was empty on purpose”.
13. **New `HALT_*` token without `HALT_REASON:`+`NEXT_ACTION:`.** Dashboard counts it as a mechanical failure. Do not add `ASK_MARKERS` in this skill’s first cut.
14. **`halt_<stage>.md` without a `phase_halt` trace step / structured error.** Operator can read the file in L3; L2 headline stays “failed”.
15. **Storing a capture gap under `operator_request`.** Readers that test key presence treat a gap as a request. Use `operator_request_capture`.
16. **Omitting `finalized_at` (or setting it too early).** Gate never evaluates, or evaluates a live run as incomplete. First finalize stamp must not move.
17. **Skipping `runReportCli` / durable copy.** L2 can recompute, but the “no pipeline registered” notice only fires on recompute; a hand-copied `run_report.json` that is newer than the trace is served as committed (`on_disk`) even if it lists 0 phases. Unmanaged `RUN_DIR` override silently skips `<main-root>/runs/…` unless the CLI prints `DURABLE_RECORD_SKIPPED`.
18. **Partial `phaseNotes`.** Undocumented reserved gates fail `skillRegistry.test.mjs` and print mute `not_run` rows.
19. **QPO HTML notes without `stripMarkup`.** Dashboard renders through `textContent`. Copy QBT plain-text notes.
20. **Two vocabularies (dispatch id ≠ gate id) without a join table.** QPO needs `PHASE_TO_GATE`; QBT repeats `gate: stage`. Pick one and keep it.
21. **Trace writer that throws.** `appendTrace` never throws; loss is a sticky flag on `run.json`. A throwing instrumenter becomes the thing that breaks runs (plan blind spot 10).
22. **`latest` inside `runs/`.** Enumeration would have to special-case it. It belongs beside `runs/`.
23. **Unsafe feature segment** (`BCED 5250`, path separators). `assertSegment` rejects rather than sanitizes.
24. **Relying on L0 status to mean “instrumented”.** L0 only proves a directory exists. L2 reserved `not_run` with a note is the proof a phase was expected and did not run.
25. **Ticket 06 stages invented here, or object-creation / user-creation stages.** This contract registers whatever 06 reserves. Do not add stages the proving run will not execute.

## Out of scope for this ticket

- Naming/ordering the reserved stages (grilling 06, blocked by this).
- Concrete `HALT_REASON` strings and resume flags (grilling 12).
- Implementing `skills/qa-wdio-author/` or editing `skillRegistry.mjs` / dashboard / `operatorHalt.mjs`.
- Knowledge dashboard.
