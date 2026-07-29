# Plan: run-dashboard enhancements — feature aggregation, filters, operator prompt, full artifacts, real inputs, annotations

## Context

S9-minimal shipped the run-trace viewer (PR #486, VERSION `0.15.67.0`). It is a four-level,
read-only board over `output/<skill>/<feature>/runs/<runId>/`. Six requests came off looking at
BCIN-8194's instrumented pilot at
<http://127.0.0.1:4317/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d>.

Every claim below was checked against the tree and against that run's own `trace.jsonl`, not
copied from a TODO.

### What exists today

| Layer | File | What it does |
|---|---|---|
| capture (orchestrator) | [phaseTrace.mjs:90](../skills/qa-plan-orchestrator/scripts/lib/cli/phaseTrace.mjs:90) | `appendDeclaredIo(ctx, 'in')` on stage open, `'out'` on close/fail |
| what to declare | [phaseDeclaredIo.mjs:50](../skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs:50) | inputs from `resolvePhasePrerequisiteFiles`, outputs from a 4-entry table + `resolvePhaseSpawnOutputFiles` |
| capture (browser-test) | [stageTrace.mjs:56](../skills/qa-browser-test/scripts/lib/trace/stageTrace.mjs:56) | same shape, table in [stageDeclaredIo.mjs](../skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs) |
| record contract | [schema.mjs:28](../lib/run-trace/schema.mjs:28) | `RECORD_KINDS` closed at `stage, step, io, llm, gate` |
| reduce | [report.mjs:99](../lib/run-trace/report.mjs:99) | pure `buildRunReport` → `run_report.json` |
| cross-run | [crossRunIndex.mjs:86](../lib/run-trace/crossRunIndex.mjs:86) | groups by `` `${skill}|${feature}` `` |
| view | [viewModel.mjs](../lib/run-trace/dashboard/viewModel.mjs) | pure; `buildL0`, `buildFeatureTimeline`, `buildRunDetail` |
| edge | [server.mjs](../tools/run-dashboard/server.mjs) | 4 GET routes, every mutating method 405 at the top of the handler |
| page | [dashboard.html](../tools/run-dashboard/static/dashboard.html) | one file, no build step, inline script |

### The six requests, and what is actually wrong

**1 — Aggregate by feature key.** `crossRunIndex` groups by `skill|feature`
([crossRunIndex.mjs:86](../lib/run-trace/crossRunIndex.mjs:86)), so `qa-plan-orchestrator/BCIN-8194`
and `qa-browser-test/BCIN-8194` are two unrelated L0 rows. `totals.features` counts those pairs
([crossRunIndex.mjs:160](../lib/run-trace/crossRunIndex.mjs:160)). 20 feature keys are present under
both skills today.

**2 — Filters.** L0 has none. L2 has three phase filters
([dashboard.html:660](../tools/run-dashboard/static/dashboard.html:660)); nothing filters the board
by feature key, skill, or `status`. The status vocabulary already exists and is closed:
`RUN_STATUSES = ['finalized', 'in_progress', 'abandoned']`
([status.mjs:18](../lib/run-trace/status.mjs:18)), and `l0Run` already carries `status` per run
([viewModel.mjs:80](../lib/run-trace/dashboard/viewModel.mjs:80)).

**3 — Raw operator prompt is captured by nothing.** `task.raw_user_request_text` is *read* by
[requestModel.mjs:49](../skills/qa-plan-orchestrator/scripts/lib/workflowState/requestModel.mjs:49)
to seed the Confluence URL, supporting issue keys and research topics — and **written by no code
path in the repo**. A consumer with no producer. `git grep raw_user_request_text` returns exactly
two hits: that read, and a comment. So the pilot's `task.json` carries the *derived*
`request_requirements[].user_text` but never the operator's own words.

**4a — All artifacts.** The pilot's `run_report.json` ledger holds **26** artifacts. The run
directory holds **190 files**. The ledger is built only from `io` records
([artifactLedger.mjs](../lib/run-trace/artifactLedger.mjs)), so everything never declared is
invisible: 12 spawn manifests (`.orch-phase*-manifest.json`), every `*.prompt.txt`, `drafts/`,
`eval/`, `logs/`, the `.bak-*` files, and 36 files under `context/`.

**4b — Inputs missing for 7 phases. Root cause located.**
`declaredPhaseIo` takes its inputs from `resolvePhasePrerequisiteFiles`
([phasePaths.mjs:107](../skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phasePaths.mjs:107)).
That function is a **prerequisite gate** — "refuse to start unless these exist" — not an inputs
declaration, and its table has entries for six phases only: `phase3, phase4a, phase4b, phase5a,
phase5b, phase6`. Reusing it as the inputs source means every other phase declares nothing.

Measured on the pilot's trace: `direction: 'in'` records exist for exactly those six stages. The
seven with none are **`phase0, phase0_5, phase1, phase2, phase2_5, phase4_5, phase7`** — matching
the report exactly.

Two further gaps, both named in the request: a phase's **function-call parameters** have no record
kind at all, and the **agent prompt** is on the `llm` record (`prompt_path`, `manifest_path` —
present and populated on all 36 llm records in the pilot) but the page renders it under LLM calls,
never under Inputs.

**5 — Annotations.** Deliberately absent. `MUTATING_METHODS` refuses POST/PUT/DELETE/PATCH at the
top of the handler ([server.mjs:314](../tools/run-dashboard/server.mjs:314)), and
[server.test.mjs:293](../tools/run-dashboard/tests/server.test.mjs:293) **greps the source** so a
route added later fails the build. `plans/2026-07-29-s9-minimal-dashboard.md` decision 2 cut it on
the gate *"annotations are only worth building once something consumes them."* This plan reverses
that decision on the operator's explicit instruction; §Decisions records the reversal and what the
consumer now is.

---

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| **Annotation store** | `output/.annotations/<skill>/<feature>/<runId>.jsonl`, append-only, outside every run dir | sidecar inside the run dir; git-tracked under `knowledge/` | **Low.** One module (`annotationsIo.mjs`) owns the path. Moving it later is a path change plus a one-shot copy. Chosen because run dirs stay byte-stable: the completeness gate, the `x-artifact-sha256` check and `report_freshness` all compare against the run dir, and a viewer writing into it re-creates "the tool changed what it observes." |
| **Annotation consumer** | the dashboard itself + a `runTrace.mjs annotations` CLI reader shipped in the same change | none (the S9 gate: build the eval-harness consumer first) | **Low technically, high in intent.** This is the reversal of S9 decision 2. Mitigated by shipping a reader in the same change, so the store is never write-only. |
| **Write surface** | exactly ONE mutating route, `POST /api/annotate`; every other mutating method still 405 | full REST (PUT/DELETE on annotations) | **Medium.** Deletes are why: append-only means a wrong annotation is corrected by a superseding record, not erased. `DELETE` later needs a compaction story. |
| **6th trace record kind** | add `invocation` to `RECORD_KINDS` | overload `step`; put params on the `stage` open record | **Medium.** [schema.mjs:9](../lib/run-trace/schema.mjs:9) says a 6th kind is cheap and a *rename* after data accrues is not. Overloading `stage` would change a record shape every reader already parses. |
| **Params redaction** | allowlist — each skill declares which resolved params are traced | denylist / trace everything | **Low.** Allowlist is the safe default; widening later is additive. Denylist leaks the first secret nobody thought of. |
| **Artifact scan** | filesystem walk at the **server edge**, passed into the pure view model as data | walk inside the view model | **High if wrong.** [tracePurity.test.mjs](../lib/run-trace/tests/tracePurity.test.mjs) pins `viewModel.mjs` as no-fs/no-clock/no-env. A walk inside it fails the build. Non-negotiable. |
| **L0 grouping** | group by feature key; skill becomes a nested row and a filter | keep `skill\|feature` rows and add a "related" link | **Low.** Grouping is in `buildL0`; `/api/run/:skill/:feature/:runId` coordinates are untouched, so deep links and `#fragment` URLs keep working. |
| **`totals.features`** | report BOTH `feature_keys` and `tracks` (skill×feature) | redefine `features` to mean feature keys | **Low.** Silently redefining a number the CLI also prints would make dashboard and CLI disagree — the one thing README.md promises they never do. |
| **Operator prompt intake** | `--request-file <path>` on `run.sh`, persisted to `task.raw_user_request_text` before `applyRequestModel` | `--request-text` inline arg; env var | **Low.** A file, because operator prompts are multi-line and contain quotes, URLs and newlines that a shell arg mangles. `--request-text` added later as sugar. |

---

## Assumptions & open questions

**Assumptions** (correct me at plan review; each changes work):

1. **"Authorable" = editable/annotatable by the operator**, i.e. expanding an artifact reveals a box
   where a note can be written and saved against that artifact. Read as an English typo for
   *authorable*, not as *authorizable* (an approval gate). If approval is what you meant, that is a
   control plane, materially different work, and I would re-plan §S5.
2. **Capture is going forward only.** Invocation params and the operator prompt cannot be
   retro-filled onto the 4 existing BCIN-8194 runs — the data was never written. The dashboard will
   say *"not captured — this run predates invocation capture (v0.15.68.0)"* using the existing
   `unmeasurable(reason)` shape ([schema.mjs:45](../lib/run-trace/schema.mjs:45)), never a blank and
   never "no inputs". Annotations and the artifact walk **do** work retroactively on every run
   already on disk, including the pilot.
3. **Aggregation is presentational.** Runs stay addressed by `(skill, feature, runId)`; nothing
   merges two skills' runs into one metrics population, and no cohort spans skills.
4. **Annotations are single-operator, localhost, no auth.** Same trust boundary as the rest of the
   viewer (loopback Host check, 127.0.0.1 bind). Each record carries an author read from
   `git config user.email`, stamped at the edge.
5. Scope is `qa-plan-orchestrator` + `qa-browser-test`, as stated in request 3. Other skills render
   unchanged and get the artifact walk and annotations for free.

**Open questions** — none blocking. S1–S6 can start on assumption 1; if it is wrong, only S5 changes.

---

## Steps

Six stages, each independently verifiable and independently committable. Node 22+, worktree already
cut at `claude/error-dashboard-enhancements-ecebbe`.

### S1 — Capture real inputs: the `invocation` record + a grounded inputs table *(request 4b)*

**New file** `lib/run-trace/events.mjs` gains `buildInvocationRecord`; `schema.mjs` gains the kind
and its validator.

```
kind: 'invocation'
stage, attempt, ts            (existing envelope)
entry:      'runPhase.mjs phase1'      — the function/CLI actually invoked
params:     { … }                      — resolved args, allowlisted per skill
prompt_paths: [ … ]                    — agent prompts this stage will dispatch
manifest_path: … | null
```

1. `lib/run-trace/schema.mjs` — add `'invocation'` to `RECORD_KINDS`, add `checkInvocation`
   (requires non-empty `entry`, `params` a plain object). Update
   [schema.test.mjs:36](../lib/run-trace/tests/schema.test.mjs:36), which pins the closed set.
2. **New** `skills/qa-plan-orchestrator/scripts/lib/cli/phaseInvocationParams.mjs` — PURE. An
   **allowlist per phase** of the resolved values that phase actually reads: `featureId`, `runDir`,
   round numbers, `drafting_mode`, `feature_type`, `selected_mode`, the `FQPO_*` flags in force.
   Same discipline as `phaseDeclaredIo`: every entry grounded in the phase's own read site.
3. `phaseTrace.mjs` — `beginPhaseTrace` emits one `invocation` record after `stage: open`, before
   `appendDeclaredIo(ctx, 'in')`. Never throws; a params-builder throw degrades to an
   `unmeasurable` reason on the record, exactly like `classifyOutcome`
   ([writer.mjs:128](../lib/run-trace/writer.mjs:128)).
4. `phaseDeclaredIo.mjs` — **stop reusing `resolvePhasePrerequisiteFiles` as the inputs source.**
   Introduce `DECLARED_INPUTS`, a table covering all 14 phases, each entry grounded in the phase's
   real read site. Where a phase reads a file that legitimately may not exist (phase0 reading a
   prior `task.json`), declare it `declared: false` so the completeness gate does not turn a
   normal absence into a violation — the module header's own rule, *"a guessed path is strictly
   worse than no declaration"*, is preserved by grounding, not by staying silent.
5. Mirror 2–4 for qa-browser-test: **new** `stageInvocationParams.mjs`, `stageTrace.mjs` emits,
   `stageDeclaredIo.mjs` gains inputs for the stages that read run-dir files.
6. `lib/run-trace/report.mjs` + **new** `lib/run-trace/invocations.mjs` — fold invocation records
   onto their stage so `run_report.json` carries `stages[].invocation`.

**Verify:** `npx vitest run lib/run-trace/tests/ skills/qa-plan-orchestrator/scripts/test/ skills/qa-browser-test/scripts/test/`
· a fixture run driven through the real writer shows **14 of 14** phases with a non-empty inputs
set · `validateRecord` rejects an `invocation` with an empty `entry` · purity gate green.

### S2 — Capture the raw operator prompt *(request 3)*

1. `skills/qa-plan-orchestrator/scripts/run.sh` — `--request-file <path>` beside the existing
   `--confluence-url` / `--figma-url` flags (parser at
   [run.sh:211](../skills/qa-plan-orchestrator/scripts/run.sh:211)). Reads the file, exports it.
2. `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs` — persist to
   `task.raw_user_request_text` **before** the `applyRequestModel(task, featureId)` call at
   [runPhase0.mjs:113](../skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs:113), which
   is what finally gives that field a producer. Also stamped into `run.json` so the *provenance*
   block carries it and S7's cross-run index can show it without opening `task.json`.
3. Same for `qa-browser-test`'s `run.sh` + init stage.
4. Both `SKILL.md`s: the orchestrating agent MUST pass the operator's verbatim prompt via
   `--request-file`. Add to the invocation contract, not as a suggestion.
5. `report.mjs` `provenanceOf` gains `operator_request` (text + sha + captured_at), so it reaches
   `run_report.json` → `buildRunDetail().run`.

**Verify:** a fresh `--dry-run` orchestrator run with `--request-file` shows the exact prompt bytes
in `task.json`, `run.json` and `run_report.json` · a run *without* the flag records
`unmeasurable("no --request-file was passed; the operator prompt was not captured for this run")` —
never an empty string.

### S3 — See every artifact *(request 4a)*

1. **New** `tools/run-dashboard/runDirScan.mjs` — I/O at the edge. Walks the run directory
   (depth-capped, count-capped, skipping nothing by default), returns
   `[{ rel_path, bytes, mtime, sha256 }]`. Reports its own walk errors rather than swallowing them,
   like `collectIndexRows` does.
2. `viewModel.mjs` — `buildRunDetail({ report, phaseNotes, scanned })`. `scanned` is **data passed
   in**, never read. Unions the ledger with the scan, labelling each row:
   - `declared` — an `io` record names it
   - `referenced` — an `llm` record names it (`prompt_path`, `output_path`, `manifest_path`)
   - `undeclared` — on disk, named by nothing
   Phase attribution carried wherever the trace supports it, explicitly `null` where it does not.
3. `server.mjs` `routeRun` passes the scan in. Costs one walk per L2 load; the 190-file pilot dir
   walks in single-digit ms.

**Verify:** the pilot's L2 artifact panel lists **190** rows, not 26 · the 12 `.orch-*-manifest.json`
files appear as `referenced` and attributed to their phase · every ledger artifact keeps its
recorded sha, and the scan's sha is shown beside it when they differ.

### S4 — Aggregate by feature key, and filter *(requests 1 and 2)*

1. `viewModel.mjs` `buildL0` — group `index.features` by feature key. Each row:
   `{ feature, skills: [{ skill, run_count, population, runs, needs_attention }], run_count,
   population, needs_attention }`. Per-skill rows nested, never discarded.
2. `totals` — add `feature_keys` beside the existing `features` (which stays skill×feature, so the
   CLI and the page keep agreeing). Rename the page's label, not the field.
3. **New** `buildFeatureAggregate(index, { feature })` — L1 across skills, runs interleaved by
   `started_at`, each carrying its skill. `buildFeatureTimeline` kept for the single-skill route.
4. `server.mjs` — `GET /api/feature/:feature` (aggregate) beside the existing
   `/api/feature/:skill/:feature`. Both segments still `isSafeSegment`-checked.
5. `dashboard.html` — an L0 filter bar: **feature key** (substring), **skill** (multi-select from
   what is present), **status** (`finalized` / `in_progress` / `abandoned`, the closed
   `RUN_STATUSES` vocabulary — not hand-typed strings). Filters compose (AND), are reflected in the
   URL fragment so a filtered board is linkable, and the row count states
   `showing N of M` so a filter can never be mistaken for an empty tree.

**Verify:** `BCIN-8194` is ONE L0 row carrying both skills · `#filter=status:abandoned` renders only
abandoned runs and says so · filtered counts + the unfiltered total both visible · `node
lib/run-trace/cli/runTrace.mjs index` and `/api/index` still agree field for field.

### S5 — Annotations *(request 5)*

1. **New** `lib/run-trace/annotations.mjs` — PURE. Record shape, `validateAnnotation`, and the fold
   that resolves an append-only log into current state (a later record with the same
   `annotation_id` supersedes an earlier one; nothing is erased).
   ```
   annotation_id, created_at, author,
   target: { skill, feature, run_id, kind: 'run'|'phase'|'attempt'|'artifact'|'error', ref },
   severity: 'note'|'error'|'blocker',
   body
   ```
2. **New** `lib/run-trace/annotationsIo.mjs` — the I/O edge. Append + read under
   `output/.annotations/<skill>/<feature>/<runId>.jsonl`. Append-only, `O_APPEND`, same
   partial-line guard as [writer.mjs:47](../lib/run-trace/writer.mjs:47).
3. `server.mjs` — **`POST /api/annotate`, the single mutating route.** Every other mutating method
   still 405. Body size-capped; `skill/feature/run` validated by `isSafeSegment`; the write path is
   derived from validated segments and confined to the annotations root, the same
   canonicalize-both-sides discipline `confine()` already uses
   ([server.mjs:221](../tools/run-dashboard/server.mjs:221)). Annotations returned on
   `GET /api/run/...` so L2 renders them inline.
4. **Rewrite** [server.test.mjs:281](../tools/run-dashboard/tests/server.test.mjs:281) — *"the
   server is read-only"* becomes *"the server has exactly one write surface"*: `POST /api/annotate`
   accepted, every other mutating method and path 405, the source grep asserting no **second**
   mutating route, and a confinement test proving a crafted `skill` cannot escape the annotations
   root.
5. `lib/run-trace/cli/runTrace.mjs` — `annotations [--run <key>] [--severity <s>]` subcommand, so
   the store has a reader on day one and is never write-only.
6. Update the *"What it will not do"* section of
   [tools/run-dashboard/README.md:76](../tools/run-dashboard/README.md:76) — it currently promises
   no write path, and leaving that promise in place while shipping one is the exact failure this
   subsystem exists to prevent.

**Verify:** POST an annotation → it lands in the jsonl, survives restart, renders on L2 · every
other mutating method still 405 · `POST /api/annotate` with `skill=../../etc` is **403**, not 404 ·
`runTrace.mjs annotations` prints what the page shows · superseding record wins, original still on
disk.

### S6 — The page *(requests 3, 4a, 4b, 5 on screen)*

One pass over `dashboard.html`:

- **Run record card** — the raw operator prompt, verbatim in a `<pre>`, collapsed by default, with
  its capture provenance. `unmeasurable` reason rendered where absent.
- **Phase row → Inputs** — three grouped sources: declared input files, the invocation params
  table, and the agent prompt + manifest as first-class inputs (linked into L3). Replaces
  *"no declared inputs"*, which was true of the declaration and false of the phase.
- **Artifacts panel** — all 190 rows, `declared` / `referenced` / `undeclared` tagged, filterable,
  each linking to L3.
- **Annotation affordance** — an *Annotate* control on run, phase, artifact and error rows; on an
  expanded artifact the editor opens against that artifact. Existing annotations render inline
  with author, timestamp and severity.
- Everything through `textContent`, per the page's existing no-`innerHTML` rule.

**Verify:** the page-parse test in `tools/run-dashboard/tests/server.test.mjs` stays green (a
syntax error here renders a page that loads and is silently empty) · screenshot L0 filtered, L2
inputs, L2 artifacts, and an annotation surviving a reload.

---

## Verification

Run from the worktree root, `nvm use` first.

```bash
npx vitest run lib/run-trace/tests/ tools/run-dashboard/tests/ skills/qa-plan-orchestrator/scripts/test/ skills/qa-browser-test/scripts/test/
```

| Outcome | Proof |
|---|---|
| feature keys aggregate | `BCIN-8194` is one L0 row listing both skills — screenshot |
| filters work | `/api/index` + filtered board showing `N of M`, and an `#filter=` deep link |
| operator prompt recorded | fresh `--request-file` run; prompt bytes in `task.json`, `run.json`, `run_report.json`, on screen |
| all artifacts shown | pilot L2 lists 190 rows vs today's 26 — screenshot |
| 7 phases get inputs | fixture run: 14/14 phases carry inputs; old pilot says *"not captured"* with a reason, not "none" |
| annotations | POST → jsonl → restart → still on screen; `runTrace.mjs annotations` agrees |
| write surface bounded | every mutating method except `POST /api/annotate` → 405; traversal → 403 |
| nothing regressed | purity gate green; `runTrace.mjs index` and `/api/index` agree field for field |

**Baseline first.** `main` is known-red (≈9 files / 14 tests: `runPhase2_5` matching-digest,
`featureKeyedBacklink`, plus load-flaky gap-miner and browser-test subprocess suites). Capture the
baseline in a **detached worktree at the branch point** before claiming any regression — never
`git stash`.

**Landmines** (from `docs/prompts/run-trace/leftovers-after-s9.md`, all cost real time already):
`viewModel.mjs` is inside the purity gate — no `fs`, no clock, no env, transitively · the page has
no build step, so a syntax error yields a silently empty board; keep the parse test green rather
than eyeballing · Edit/Write turn a typed ``\u0000`` into a real NUL that source-hygiene rejects —
build such strings programmatically · use `git -C <worktree>` and absolute paths; the shell cwd
silently resets to the main checkout · a fresh worktree needs
`ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules`.

**Ship:** `/ship` — VERSION bump, CHANGELOG, PR. Expect `VERSION`/`CHANGELOG.md` conflicts; another
session moves `main` several times a day.

---

## Out of scope

- **The completeness-gate false positive** (`missing_declared_artifact` on `qa_plan_final.md`,
  root-caused at [completenessChecks.mjs:58](../lib/run-trace/completenessChecks.mjs:58)). It makes
  the pilot's headline read `fail` when the file is on disk with a matching sha. Real, located, and
  a *different* change — it alters a gate every consumer reads. §1 of `leftovers-after-s9.md`.
- **phase7's bare `SyntaxError`** (a resume racing its own dispatch). §2 of the same document.
- **Retro-filling old runs.** Invocation params and operator prompts for the 4 existing BCIN-8194
  runs were never written and will not be invented.
- **Run-vs-run subtraction, trend curves, the stratified-5 backtest.** S9 decision 5 and §4 of
  leftovers; unchanged by this work.
- **A control plane.** No re-running a phase, no editing run state, no approving a gate. Annotations
  record what an operator *observed*; they do not act on the run.
- **Auth on the write path.** Localhost-only, single operator, same trust boundary as today.
- **Aggregating metrics across skills.** Cohorts and eligibility arithmetic stay per-skill; only the
  presentation groups.
