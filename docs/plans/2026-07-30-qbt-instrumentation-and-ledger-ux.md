# Plan: qa-browser-test instrumentation coverage, verification detail, and phase-ledger UX

Closes handoff items 2–4 of `docs/handoffs/2026-07-30-dashboard-ledger-and-relative-rundir.md`
(item 1, restarting `:4317`, is done) and adds two new items the operator raised:
a misrendered phase ledger, and a report that does not state how anything was verified.

## Context

**The ledger renders wrong, for three separable reasons.** All three are visible in the
operator's snapshot and all three are confirmed in source, not inferred:

1. `.ph-hd` declares **five** grid tracks (`dashboard.html:124`,
   `grid-template-columns:16px 52px 92px 1fr auto`) and `phaseRow` appends **six** children
   (`dashboard.html:999-1006`: caret, `nm`, `stg`, `said`, `chips`, `annotateButton`). The
   sixth wraps into an implicit second row — that is the stray ✎ button under each row in
   the snapshot.
2. The `nm` track is 52px and the `stg` track 92px. Those fit qa-plan-orchestrator's
   `P4a` / `phase4a`; `dependency_classification` is 24 characters and overflows its fixed
   track, painting over the neighbouring cell. That is the `dependency_classification`
   sitting on top of `closed`.
3. `viewModel.mjs:621` is `label: note?.label || stage.stage`, and qa-browser-test's registry
   entry carries `phaseNotes: {}` (`skillRegistry.mjs:69`), so **label === stage** and every
   row prints its identity twice — `init  ● init  closed`.

**Instrumentation coverage on qa-browser-test is thin, and the gaps are structural.**
Measured on the real run (`output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533`,
531 trace lines):

| Channel | Today | Where |
|---|---|---|
| `io` records | 107 records over **5 distinct paths**; 440 of 458 files on disk read `undeclared` | `stageDeclaredIo.mjs` declares 3 stages only |
| `llm` records | 25, **all unit-grain** (execution 15, object_creation 10) | `unitTrace.mjs` |
| non-unit agent calls | **zero** records, despite 5 spawn manifests on disk (dep_classifier, final_report, repro_report, objects, user_approval) | no qbt equivalent of qpo's `llmTrace.mjs` |
| agent prompts | **no `.prompt.txt` sidecar anywhere**; the prompt text is inline in `args.task` (16 KB–80 KB per manifest) and nothing links stage → manifest → output | — |
| user prompt | `run.json.operator_request` is **`null`** on this run | `captureOperatorRequest` exists and works, but only fires when `--request-file` is passed, and its `{captured:false, reason}` is logged and then discarded |

qa-plan-orchestrator already solves the agent-call half properly, and the shared pure layer
is already skill-agnostic: `lib/run-trace/llm.mjs` exports `llmCallsFromManifest`,
`promptSidecarPath`, `buildLlmDispatch`, `buildLlmCompletion`, `classifyTokens` — and
`llmCallsFromManifest` reads exactly the `{openclaw:{agentName,args:{label,task,output_file}}}`
shape every qa-browser-test manifest already has. `skills/qa-plan-orchestrator/scripts/lib/trace/llmTrace.mjs`
and `llmSweep.mjs` are the two skill-side modules with no counterpart here.

**The report never says how anything was verified.** `final_report.md`'s
`## Per-Scenario Detail` is one prose line per scenario (`finalReportBuilder.mjs:204-205`,
"condensed per-scenario block"), and `## Rules` says *"Keep section bodies concise (~3-6
lines each)"* plus *"Aggregate, do not transcribe"* — the prompt currently **forbids** what is
being asked for. Meanwhile the substrate exists and is unused: every scenario's
`result.json` carries `check_results[]` with `check_id`, `action`, `expected`, `status`,
prose `evidence` and `screenshots[]` (verified on `campaign_c22ad905:master`), and
`observations[]` carries the agent's own account. Only a `(dimension, value)` roll-up of
`check_results` reaches the report today (`formatCoverageEvidenceSection`,
`finalReportBuilder.mjs:56`). Nothing anywhere records whether a check was **automated**
(DOM probe, network payload, Mailpit) or **manual** (operator-observed).

**Two facts that constrain every option below.**

- `traceEvidence` (`completenessChecks.mjs:83-85`) promotes an `io` row to a gate promise
  only when `declared === true`. So `declared:false` rows raise ledger coverage and can
  never manufacture a `missing_declared_artifact` violation. This is the lever that makes
  raising coverage safe.
- The trace is append-only and written live. **BCIN-8194 cannot be retro-instrumented.**
  Trace-side work (PR-B) is provable only on a fresh run or the `materialize` test seam;
  report-side work (PR-C) reads `result.json` files already on disk and *is* provable
  against BCIN-8194.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Ledger column alignment | `renderPhases()` computes `--ph-nm` / `--ph-stg` (in `ch`) from the widest label and stage id in the ledger, and `.ph-hd` declares **six** tracks using them. Rows stay column-aligned across the whole ledger *and* cannot overlap or wrap. | Content-sized tracks (`minmax(52px,max-content)`). Simpler CSS, but each `.ph` is its own grid, so every row would align differently — a ragged ledger. | Low — one CSS line plus one assignment in `renderPhases`. |
| Duplicate identity | Render the identity **once**: emit `nm` only when `phase.label !== phase.stage`. | Always emit both and let the legend (below) make them differ. | Low, but it interacts with the legend decision — if every stage gets a short label, this branch stops firing for qbt and only protects future note-less skills. |
| Phase legend labels | Short labels `S1`–`S10` for `STAGE_ORDER` plus `PC1`–`PC3` for `POST_COMPLETION_STAGES`, mirroring qpo's `P0`/`P4a`. | Stage id as its own label (today's fallback). | Low. But labels leak into screenshots, notes and the committed doc, so renaming later is a doc churn. |
| Legend doc format | Markdown, `skills/qa-browser-test/reference/stage-legend.md`, marker-delimited generated block, drift-guarded by verbatim containment. | qpo's HTML workflow card + `applyPhaseLegend`. | Low. Chosen because qbt has no HTML workflow doc to splice into and inventing one is a bigger commitment than the notes are worth. |
| llm sweep scope | `closeOpenLlmCalls` matches on **stage only**, not `(stage, attempt)`. A resumed process may resolve a different attempt from `events.jsonl` than the dispatching process did, and a stage+attempt sweep would leave those calls `dispatched` forever — the exact silence the handoff warns about. | Port qpo's `(stage, attempt)` scope verbatim. | Low, one filter. Worth scrutiny: stage-only could close a call belonging to a genuinely different attempt of the same stage. |
| Unit stages and double-counting | `execution` / `object_creation` get a **prompt sidecar and a `prompt_path` on the existing unit `llm` record — and no second record**. A manifest-derived record would key on `deriveCallId` (output basename) while the unit record keys on `unitCallId`, so one call would appear twice and every llm-call headline would double. | Emit manifest-derived records everywhere and reconcile call ids. | Medium — changing the keying after records accrue needs a migration, which is why it is being avoided now. |
| How coverage is raised | `declared:false` observed-output rows for what the pipeline actually wrote, plus a **deliberately tiny** promotion to `declared:true` (`test_plan` → `test_progress.md` only). | Declare everything `declared:true`. | High if wrong: a declared path no branch writes becomes a permanent false violation, and `stageDeclaredIo.mjs`'s own header states the rule — "a guessed path is strictly worse than no declaration". |
| Uncaptured user prompt | **Its own run.json key** — `operator_request_capture: {captured:false, reason, checked_at, source}` from a new pure `operatorRequestGap()` in `lib/run-trace/operatorRequest.mjs`. Changed during implementation from the plan's `operator_request: {captured:false, …}`: a second shape under the existing name would be read as a request by anything testing the key's presence, and both `report.mjs` and the dashboard's projection do exactly that. **No new completeness violation type.** | A variant of `operator_request`; or an `operator_request_uncaptured` violation, which would fail the gate on every run not passed `--request-file`. | Medium — adding the violation later is additive; removing it after runs accrue is not. |
| Post-completion stages and the sweep | `repro_report` / `suggestion_generation` record their own dispatch and are **excluded from the close-time sweep**. They print `SPAWN_MANIFEST:` themselves and return state normally, so they dispatch and close in ONE process — a sweep there would look for the output before the subagent had been dispatched and write `failed` on a call about to succeed. Their calls stay `dispatched`, which is what the run observed, and costs no violation because those stages bracket no lifecycle events. | Convert them to throw the spawn signal like every other spawning stage, which would put them on the paused branch and let the choke point own it. Rejected for this PR: it skips `saveState`, a control-flow change on two live stages for an instrumentation gain. | Low — the exclusion is one `includes` check and a comment. |
| Verification method vocabulary | Six values in the executor contract: `dom_probe`, `network_payload`, `screenshot`, `mailpit`, `cli`, `operator_manual`. | Free-text method. | Medium — the enum lands in the executor agent prompt and in every future `result.json`; widening it is additive, renaming a value is not. |

## Assumptions & open questions

- **Assumed:** "record the user prompt" means the operator's verbatim request into
  `run.json.operator_request` (the mechanism that already exists), *and* making it
  non-optional in `SKILL.md` so a run cannot silently have none — not a new transcript file.
- **Assumed:** "all the agent record and agent prompt" means one folded `llm` record per
  subagent call with a real, readable `prompt_path` and `output_path` — the shape
  `promptsBlock` (`dashboard.html:863`) already renders under each phase's *inputs*, which
  today is empty for every qa-browser-test phase.
- **Assumed:** detailed verification belongs in `final_report.md` as its own mandatory
  section. `reverification_report.md` keeps its current job (failed/blocked dossiers) and is
  not touched.
- **Assumed:** proof for PR-A is a screenshot of the real BCIN-8194 ledger from `:4317`
  restarted on the branch, plus a jsdom regression test. Proof for PR-B is the
  `TEST_SPAWN_OUTPUT_MODE=materialize` seam (no browser, no live agents) — a full fresh
  qa-browser-test run is not being budgeted.
- **Assumed:** each PR branches off current `main` (this worktree sits on the already-merged
  `claude/ledger-error-analysis-dashboard-964075`), and every worktree gets the
  `node_modules` symlink the handoff documents.
- **Open, non-blocking:** whether `improvement_suggestions.md` and `debug.md` should also
  get observed-io rows. Deferred to whatever the coverage number looks like after B3.

## Steps

### PR-A — dashboard: ledger layout + phase legend (no pipeline risk)

**A1. Fix the three layout defects.** `tools/run-dashboard/static/dashboard.html`
- `.ph-hd` (line 124): six tracks, two of them `var(--ph-nm)` / `var(--ph-stg)`; add
  `min-width:0` to the text cells so a long value wraps inside its cell instead of over the
  next one.
- `renderPhases()` (line 1098): set `--ph-nm` / `--ph-stg` on the `#phases` container from
  the widest label / stage id across the rendered phases.
- `phaseRow()` (line 1001): emit `nm` only when `phase.label !== phase.stage`.

**A2. Regression test.** New `tools/run-dashboard/tests/phaseLedgerLayout.test.mjs` (jsdom,
already a devDependency). Loads `dashboard.html` with `runScripts:'dangerously'` and a
stubbed `fetch`, then asserts: (a) `.ph-hd`'s child count equals the number of declared grid
tracks — the invariant that actually broke; (b) a phase with `label === stage` renders its
identity once; (c) a 24-character stage id yields a `--ph-stg` at least that wide.

**A3. Author the legend.**
- New `skills/qa-browser-test/scripts/lib/docs/stageLegendNotes.mjs` — 13 `{label, note}`
  entries keyed by stage id. The three `POST_COMPLETION_STAGES` notes state that they are
  dispatched after `final_report`, which is precisely the missing reason behind
  `repro_report`'s bare `not_run`.
- New `skills/qa-browser-test/scripts/lib/docs/stageLegend.mjs` — `buildStageLegendRows()`
  throwing on drift in **both** directions against `TRACE_PIPELINE` (a stage with no note; a
  note for no stage), and `renderStageLegendBlock()` emitting a marker-delimited markdown
  table. Mirrors `skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegend.mjs:32`.
- New `skills/qa-browser-test/reference/stage-legend.md` holding that block verbatim.
- New tests `skills/qa-browser-test/scripts/test/docs/stageLegend.test.mjs` (both drift
  directions) and `stageLegendDoc.test.mjs` (the committed doc contains the generator output
  verbatim, so it cannot be hand-edited into a lie).
- `tools/run-dashboard/skillRegistry.mjs:63-71` — swap `phaseNotes: Object.freeze({})` for
  the flattened notes and rewrite the comment that currently justifies the empty map.

### PR-B — trace instrumentation (touches the live pipeline)

**B1. The user prompt can no longer be silently absent.**
- `lib/run-trace/operatorRequest.mjs` — add `uncapturedOperatorRequest({reason, checkedAt})`
  returning the stated-gap shape, so both skills persist one shape.
- `skills/qa-browser-test/scripts/lib/run-context/operatorRequestCapture.mjs` — on
  `captured:false`, return a run carrying that shape instead of dropping the reason.
- `skills/qa-browser-test/scripts/run.sh` (near line 476) — pass the flag through unchanged;
  when absent, nothing new happens in bash (the recording is Node's job).
- `skills/qa-browser-test/SKILL.md` — make `--request-file` mandatory in the stage-1
  invocation contract, with the heredoc that writes the operator's verbatim message.
- Tests: init with and without `QA_BROWSER_REQUEST_FILE` → `run.json.operator_request` is
  either the captured request or a stated gap, **never a bare `null`**.

**B2. One `llm` record per subagent call, with a real prompt on disk.**
- New `skills/qa-browser-test/scripts/lib/trace/llmTrace.mjs` —
  `recordManifestDispatch(runDir, {stage, attempt, manifestPath})`: read the manifest, write
  each request's verbatim `args.task` to `promptSidecarPath(output_file)`, then append
  `buildLlmDispatch` per `llmCallsFromManifest` entry with the model from
  `resolveAgentModel(agentName)`. A failed sidecar write records `promptPath:null` plus a
  `prompt_sidecar` step — never a `prompt_path` pointing at a file that is not there. Never
  throws (the negative contract in `stageTrace.mjs`'s header).
- New `skills/qa-browser-test/scripts/lib/trace/llmSweep.mjs` — port of
  `skills/qa-plan-orchestrator/scripts/lib/trace/llmSweep.mjs`, stage-scoped per the decision
  table, closing every still-`dispatched` call with `completed` or `failed` + a reason.
- `skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs:134` — the paused branch also
  calls `recordManifestDispatch` (it already receives `manifestPath`); the terminal branch
  also calls `closeOpenLlmCalls`. Every manifest on disk is single-request, verified across
  all 18 on BCIN-8194.
- **The paused branch is not sufficient on its own — a correction to the plan as approved.**
  Two of the three post-completion stages write a manifest and `console.log` the
  `SPAWN_MANIFEST:` line themselves, then return state normally
  (`run-reporting/postCompletionStages.mjs:8-23`), so `runStageHandler` reports
  `{outcome:'closed', manifestPath:null}` and the paused branch never fires for them. They
  need the manifest path threaded back through their return value (preferred — keeps one
  choke point and one source of truth) rather than a directory sweep for
  `spawn_manifest_*` files, which would have to guess which stage each belongs to.
  `github_issues` writes no manifest and emits no lifecycle rows at all, so it is unaffected.
- `skills/qa-browser-test/scripts/lib/trace/unitTrace.mjs:86` — `buildUnitLlmRecord` gains
  `promptPath` derived from `meta.result_path` (exec manifests write `output_file` =
  `scenarios/<unit>/result.json`, verified against the real run, so the sidecar lands inside
  the unit container). No second record for unit stages.

**B3. Raise io coverage without inventing promises.**
- New `skills/qa-browser-test/scripts/lib/trace/observedIo.mjs` —
  `recordObservedOutputs(runDir, {stage, attempt, paths})` appending `declared:false`,
  `direction:'out'` rows with `present`/`bytes`/`sha256`, reusing `stageTrace.mjs`'s
  `inspect`.
- Call sites, each one a place that has just written the file and therefore needs no guess:
  unit commit (`unit-commit/` — the ~25 unit containers' `meta`/`usage`/`result` plus that
  unit's screenshots), coverage-contract persistence (`coverage_execution_manifest.json`,
  `coverage_v3_metrics.json`, `coverage_v3_unit_journal.json`,
  `coverage_v3_gate_waiver.json`), the spawn manifests themselves (from B2), and
  run-reporting (`cost_report.json`/`.md`, `run_usage.json`, `reverification_data.json`).
- `skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs` — **unchanged. No
  `declared:true` promotions at all.** The plan originally proposed `test_plan` →
  `test_progress.md`; that path does not exist. `progressPlanningStage.mjs:63` writes
  `.staging/test_progress/<shardId>.md`, and a shard id is not knowable before the stage
  runs — exactly the "guessed path is strictly worse than no declaration" case the module's
  own header rejects. Coverage is raised entirely through `declared:false` rows, so the gate
  gains no new promise and cannot gain a false violation.

### PR-C — report: verification detail

**C1. Render what is already on disk (works on existing runs).**
- `skills/qa-browser-test/scripts/lib/run-reporting/finalReportBuilder.mjs` — new pure
  `formatVerificationDetailSection(scenarioResults, checkResults)`: per scenario, a table of
  `check / step | method | expected | status | evidence | screenshots`, sorted for a stable
  diff. Method comes from the recorded `verification[].method` when present, else from
  `check_kind` + `screenshots[]`, else the cell reads **`method not recorded`** — never a
  guess. A scenario with neither `verification[]` nor `check_results[]` says so in one line
  rather than vanishing.
- Same file, the prompt body: add `## Verification Detail` to the mandatory sections and
  exempt it from *"Keep section bodies concise (~3-6 lines each)"* — that rule currently
  forbids the requested output.
- `finalReportPromptInput.mjs` — thread `verification` through from each result.
- `.github/agents/qa-run-summarizer.agent.md` and its `.claude/agents/` mirror — add the
  section to Mandatory Sections; while there, fix the stale input list
  (`scenario_result_scenario-NN.json` → `scenarios/<id>/result.json`).

**C2. Record manual-vs-automated at the source (future runs).**
- `run-reporting/scenarioResultShape.mjs:14` — add `verification` to `ARRAY_FIELDS`.
- `scenario-execution/unitPromptBlocks.mjs` and the `qa-scenario-executor` agent def (both
  mirrors) — require `verification[]` of
  `{step, method, expected, observed, status, evidence, screenshots}` with `method` from the
  six-value enum.
- Absent field → C1's fallback path, so no run already on disk becomes unreportable.

## Verification

Every command below runs from the worktree root with the `node_modules` symlink in place.

**PR-A**
```bash
npx vitest run tools/run-dashboard/tests skills/qa-browser-test/scripts/test/docs
```
- Then restart the viewer on the branch and screenshot the real ledger:
```bash
node tools/run-dashboard/server.mjs --port 4317
```
  Open `output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533`, capture the Phase
  ledger, and post the before/after pair. Pass = 13 rows, one identity per row, ✎ on the
  same line as its row, no overlapping text.
- `renderStageLegendBlock()` drift guard proven by deleting one note and one stage in the
  test and asserting each throws with the offending id named.

**PR-B** — **the `materialize` seam does not reach this skill.** `TEST_SPAWN_OUTPUT_MODE` is
used by `lib/spawn-from-manifest.mjs` and the defects-analysis / ci-batch-report skills;
qa-browser-test has no wiring to it, so the plan's proposed route does not exist. The real
vehicle is the one `bcin8194Compat.e2e.test.mjs` already uses: drive the actual pipeline
entry point against a **temp copy** of the real run directory.

```bash
node skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs repro_report <temp-copy>
node skills/qa-browser-test/scripts/lib/trace/runReportCli.mjs --run-dir <temp-copy> --generated-at 2026-07-30T12:00:00Z
```
Pass requires all four:
- `trace.jsonl` gains an `llm` record for a **non-unit** stage, with a `prompt_path` whose
  file exists (today: zero such records, zero sidecars anywhere)
- the report still prints `pass  0 violation(s)` over 13 stages — any violation means an
  observed row was mis-recorded as declared
- unit containers and the report artifacts appear in the ledger as `declared: false`
- `run.json` carries a captured request or a stated gap, never a bare `null`

**A premise of B3 was already fixed upstream while this was being written.** `main`'s
`13f3bdb2` ("declare the inputs all 13 stages read, was 1 of 13") expanded `stageDeclaredIo`
across every stage and introduced the `declared: false` convention for optional reads. That
covers the INPUT side. This PR's `observedIo.mjs` covers the OUTPUT side, which no
declaration can reach: unit containers named by ids that do not exist until execution
schedules them, and the cost report / run usage written by the summarizer subagent after node
has exited. The two are additive, not overlapping — but the handoff's "440 of 458 undeclared"
figure is no longer the current baseline, and should not be quoted as if this PR closed all
of it.

**PR-C**
```bash
npx vitest run skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/scenario-execution
```
- Rendered the real formatter against BCIN-8194's on-disk results (23 scenarios): 100 lines,
  3 evidence rows with full prose and screenshot lists, 21 scenarios stating plainly that
  nothing was recorded — proof the report side needs no fresh browser run.
- **Attribution turned out to be three sources, not two, and the order matters.**
  `verification[]` wins; then the scenario's own `check_results` array; then a flattened
  manifest-derived list matched by `source_scenario_id`/`unit_id`. The middle source was not
  anticipated: BCIN-8194's real per-scenario rows carry `{check_id, status, evidence,
  screenshots}` and **no** attribution field at all — their attribution is the file they live
  in. A first draft matched by field only and silently rendered "nothing recorded" for the two
  scenarios carrying the most evidence; both shapes now have a dedicated test.
- **The module-size ratchet permits no growth**, which the new section's prose ran into
  twice. `finalReportBuilder`'s evidence formatters (verification + the pre-existing
  coverage roll-up) moved to `verificationEvidence.mjs`; the executor's result contract moved
  to `scenarioOutputContract.mjs` beside the vocabulary it depends on. Net effect was a
  ratchet *improvement*, not just compliance: `unitPromptBlocks.mjs` dropped out of the
  oversized-module list entirely.
- Full sweep before each PR: `npx vitest run lib test-support tools/run-dashboard skills/qa-browser-test skills/qa-plan-orchestrator`, plus the `pre-push` hook, which is this repo's only automated gate.

## Out of scope

- **Retro-instrumenting BCIN-8194's trace.** The trace is append-only and written live; PR-B
  changes what *future* runs record. Said plainly rather than papered over.
- **Handoff item 3** (`generateRunReport` is silent when it cannot claim a durable slot,
  `reportIo.mjs:216`). Independent of everything here, and the handoff already rates it "not
  urgent" now that `describeManagedRun` refuses relative paths. Left as the one open item.
- **`reverification_report.md`.** `reproReportBuilder.mjs` already writes per-scenario
  dossiers for failed/blocked units; adding a second verification account there would be a
  second thing to keep in step.
- **A new completeness violation for a missing operator prompt.** Recorded as a stated gap,
  not gated — see the decision table.
- **Observed-io rows for `debug.md` and `improvement_suggestions.md`**, and any change to
  `cost_events.jsonl` / `events.jsonl`, which must stay byte-stable as the gate's independent
  oracle (`skillRegistry.mjs:17-26`).
- **A fresh full qa-browser-test browser run.** Verification uses the `materialize` seam.
