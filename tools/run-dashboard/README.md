# run-dashboard — the run-trace viewer

A localhost dashboard over the run-trace observability layer with **exactly one write surface**
(operator annotations). It computes nothing: S6 reduced each run's trace into `run_report.json`, S7
reduced the run tree into the cross-run index, and `lib/run-trace/dashboard/viewModel.mjs` decided
what a row says. This tool is the I/O edge — plus the filesystem walk behind the artifact panel,
which lives here because the view model is pinned pure.

## Running it

Node 22+ (`nvm use`). No build step or install — it snapshots the allow-listed HTML, browser modules,
and styles at startup, then reads `output/`.

```bash
node tools/run-dashboard/server.mjs
```

It prints the URL it bound and the main root it resolved:

```
run-trace dashboard on http://127.0.0.1:4317
  writes: annotations only, to /Users/you/Documents/Repository/qa-skills/output/.annotations
  main root: /Users/you/Documents/Repository/qa-skills
```

Open <http://127.0.0.1:4317>. Stop it with `Ctrl-C`. It is also a `run-dashboard` entry in
`.claude/launch.json`, so Claude Code can boot it with `preview_start`.

| Flag | Meaning |
|---|---|
| `--port <n>` | default `4317`; `0` picks a free port |
| `--main-root <dir>` | override the resolved main repo root |
| `--floor <version>` | eligibility floor for the cross-run index |

`--main-root` is rarely needed: `lib/run-trace/paths.mjs` `resolveMainRepoRoot`
resolves the **primary** checkout, so running this from a linked worktree or a
standalone Grok/Codex/Claude managed clone still reads the `output/` tree the
runs actually live in rather than the clone's own empty one.

### If it will not start

`Port 4317 is already in use` means another copy is running — open it, or start this one on any free
port with `--port 0` and read the URL it prints. Anything else prints the real `errno` rather than a
stack.

### Runtime revisions

One server process serves one immutable dashboard asset revision. At startup it reads the explicit
HTML/module/style allow-list, hashes every route, content type, and byte sequence, and injects the
result into revision-scoped `/assets/<revision>/...` URLs. It never exposes a general static-file
route. Asset responses use their fixed content type plus `no-store`, `nosniff`, and the shared
`x-dashboard-revision` header.

The browser repeats that revision on API requests. If the server restarts while an old tab is still
open, stale asset URLs and API revision headers receive `409 dashboard_revision_mismatch` with a
reload remedy. Reload the page; the dashboard will not combine browser code from one revision with
server behavior from another.

### An empty board

If L0 lists nothing, there are no run directories under `<main-root>/output/*/*/runs/`. Check what the
CLI sees first — the dashboard and the CLI read the same index, so they always agree:

```bash
node lib/run-trace/cli/runTrace.mjs index
```

A red banner at the top of L0 means the walk was **blinded** — some directory could not be read, so runs
under it are missing from every count on the page. That is not the same as an empty tree, and the page
says which it is.

## The four levels

| | Shows |
|---|---|
| **L0** | every **feature key**, its per-skill tracks, run count, and how many runs are in the metrics population |
| **L1** | one feature key's runs **across every skill**, oldest first, each carrying its eligibility verdict |
| **L2** | one run's phase ledger — **every reserved phase**, run or not — plus per-phase inputs, outputs, errors, gates, artifacts, LLM calls and annotations |
| **L3** | one artifact's real bytes, with the served sha checked against the sha the report recorded |

Every level is one click from the last, and the breadcrumb walks back up. Three fragment forms, and
all three mean what they always meant:

```
#BCIN-8194                                              the feature key across every skill
#qa-plan-orchestrator/BCIN-8194                         one skill's track
#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-…      one run
```

**L0 filters** — feature key (substring, filters as you type), skill, and status (`finalized` /
`in_progress` / `abandoned`). They compose, and they live in the query string so a filtered board is
shareable alongside a fragment: `?skill=qa-browser-test&status=abandoned`. The count line always says
`showing N of M`, because a filtered board that did not say so reads as an empty tree.

**L2 filters** — **All phases**, **Exceptions only** (drops the phases that closed clean), **With
errors**, plus **Expand all**; and on the artifact panel, the three origins below.

### A phase's inputs are three things

The panel used to show declared input FILES only, and only six phases had a prerequisite table — so
seven of BCIN-8194's fourteen phases read *"no declared inputs"* on a run where every one of them had
read files. Inputs now means:

| | Where it comes from |
|---|---|
| **parameters it was called with** | the `invocation` trace record — entry point plus the resolved arguments, allowlisted per skill |
| **files declared in** | `io` records, from a table grounded in each phase's own read site |
| **agent prompts dispatched** | `prompt_path` / `output_path` on the `llm` records, recorded since S5 and previously visible only under "llm calls" |

A run written before invocation capture says **why** its parameters are absent rather than showing an
empty table.

The same defect existed one skill over and is now fixed there too: **qa-browser-test declared input
files for 1 of its 13 stages**, and the missing rule was the one that mattered most — `loadState`
reads `task.json` and `run.json` on every stage without exception. All 13 declare inputs now
(`skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs`), each per-stage row grounded in its
own read site, with `declared: false` for an optional read so the normal absence of a v1 run's frozen
manifest is not reported as a missing required input.

### The artifact panel shows the whole run directory

The ledger is built from `io` records, so it only ever showed what a phase declared — 26 files on
BCIN-8194's pilot against **190** actually on disk. Each row is labelled by how it is known:

| | Means |
|---|---|
| **declared** | an `io` record names it |
| **referenced** | an `llm` record names it — an agent prompt, a spawn manifest, a subagent output |
| **undeclared** | on disk, and nothing in the trace names it |

A declared artifact the walk did *not* find is still listed and still says `missing` — that is the
completeness gate's whole subject. Caps and unreadable directories are reported, never silent.

## Which report you are looking at, and whether it came from this trace

L2 renders a committed `run_report.json` when there is one and reduces the live directory when there
is not. The response says which, in one field, and the badge on the Run record card is that field:

| `source` | Means |
|---|---|
| `on_disk` | the committed report, stamped, and it agrees with a fresh reduction of its own directory |
| `unknown_provenance` | the committed report carries **no `generated_at`**, so nothing in the file says which reduction produced it — a report written before `0.15.75.0`, or one nothing here wrote |
| `on_disk_disagrees_with_trace` | stamped, and its numbers are **not** the ones this directory reduces to. Both sets are shown, field by field |
| `on_disk_staleness_unknown` | the mtime comparison could not be made (a dangling symlink, an EIO) — blindness reported as blindness, never as freshness |
| `recomputed_stale` | the trace is newer than the report, so the report was ignored |
| `recomputed_absent` | no report has been written yet |
| `recomputed_unparsable_report` | a report exists and is not JSON — different from an absent one |

**An mtime comparison is not a provenance check**, and treating it as one was the bug. It answers
"was this file touched after the trace"; a hand-written or copied report passes it trivially. So every
committed report is also reduced from its own directory and compared — one reduction per L2 load —
over the schema version, the completeness verdict, the violation count and the violation identities.
Nothing time-derived is compared, and the comparison is **declined** (`comparable: false`, `agrees:
null`) when the run's status changed since the report was written, because the completeness gate is
evaluated against that status and a warning that fires on the passage of time is one readers learn to
dismiss.

**Read `unknown_provenance` as "origin cannot be established", not as "hand-edited".** Since
`0.15.75.0` `generateRunReport` stamps `generated_at` from the real clock at the write boundary, so a
report written on the ordinary path IS stamped and `--generated-at` is the override it always meant to
be. Before that the flag was the only way to get a stamp, so every report was unstamped by
construction and the label was true of all of them and distinguished none.

One boundary stays open on purpose: reports written before `0.15.75.0` were **not retro-filled**, because
stamping an old file with a later clock would manufacture exactly the evidence this check looks for. So
an unstamped report means "written before `0.15.75.0`, or not written by `generateRunReport` at all" —
which an old file and a fabricated one both satisfy. `agrees` is the half that tells them apart.

Measured on the five committed reports on disk after the stamp landed: four unstamped (all written
before it), one stamped, and one of the four disagreeing with its own trace —
`20260727T111947Z-b9510658` lists the same `missing_declared_artifact` violation twice where the reducer
produces it once. That divergence was not detectable before. Its cause was diagnosed, annotated and
repaired; see `docs/handoffs/2026-07-30-default-report-stamp.md`.

## Annotations — the one thing here a human writes

`POST /api/annotate` is the **only** mutating route, and the `✎` buttons on a run, a phase, an
artifact or a recorded error open the editor. Everything else that could mutate is still refused with
405, and a test greps the server source so a *second* write route fails the build.

- **Stored outside every run directory**, at `output/.annotations/<skill>/<feature>/<runId>.jsonl`.
  The completeness gate reads a run directory, the report's staleness is measured from its mtimes,
  and the artifact panel now walks it and counts what it finds — a viewer that wrote into the thing
  it observes would change all three answers by being used. They also outlive `prune`.
- **Append-only.** No edit, no delete. A correction is a new record with the same `annotation_id`
  (the row then says "revised 1×"); a retraction is a new record marking it retracted. The log keeps
  every version.
- **Archive is confirmed.** Choosing Archive opens an accessible confirmation dialog explaining that
  history is retained. Cancel or Escape writes nothing; Confirm appends exactly one `retracted:true`
  revision.
- **Read from the CLI too**, so the store is never write-only:

```bash
node lib/run-trace/cli/runTrace.mjs annotations --skill qa-plan-orchestrator --feature BCIN-8194 --run-id <id>
```

This reverses `plans/2026-07-29-s9-minimal-dashboard.md` decision 2, which cut annotations on the
gate *"they are only worth building once something consumes them"*. The consumer ships in the same
change.

Markdown artifacts use one rendered request that returns both raw bytes and server-rendered HTML from
`markdown-it` (`html:false`, `linkify:false`, unsafe `data:` links refused). Raw remains a one-click
alternate. The browser checks HTTP status and content type before decoding JSON, then imports the
sanitized fragment through `DOMParser`; it never assigns artifact content through `innerHTML`. If an
older process returns `text/plain` for the rendered request, the viewer opens those bytes in safe Raw
mode and asks the operator to restart for rendered mode.
L2 also exposes executing phase separately from prior workflow state, receipt-backed/explicitly
unknown model provenance, explainable wiki selections/rejections, and trace-derived artifact lineage.

### Phase and agent-call accounting

Each phase headline shows elapsed wall time and input + output token usage immediately after its
disposition. Wall time spans the earliest attempt open through the latest attempt close only when
every attempt has complete, valid timestamps; one incomplete or invalid attempt makes the phase
interval unmeasured. A phase with no attempts is exactly `wall 0s`.

Token totals always mean input + output. Cache read and cache creation are separate categories and
never enter that total. The phase headline is exact only when every call has both components; with
partial measurements it shows the sum of known components as a lower bound and counts each affected
call once. `0 input + output tokens` is reserved for a phase that made no agent calls.

The Agent Calls table keeps input, output, their sum, both cache categories, and token source in
separate columns. A per-call sum is numeric only when both input and output are known. Missing usage,
model runtime, or provenance remains unmeasured with its recorded reason; receipt-backed model data
is labelled `receipt-attested` rather than exposing the storage enum.

## What it will not do, and why

- **No control plane.** No re-running a phase, no editing run state, no approving a gate. An
  annotation records what an operator **observed**; it does not act on the run.
- **No run-vs-run subtraction, and no run's history drawn as a curve.** Decision 5. At two runs per
  feature across two different git shas, that subtraction spans unknown generators.
- **No LLM in any path.** Every label, pill and verdict is computed by code.
- **No cross-skill metrics.** L0 groups by feature key for presentation only; populations and cohorts
  stay per skill, because a plan run and a browser run executing that plan are not two samples of one
  thing. `totals.features` still means the index's skill×feature tally so the page and
  `runTrace.mjs index` never disagree; `totals.feature_keys` is the new number.
- **It never rewrites what it is viewing.** A stale or absent `run_report.json` is rebuilt *in memory*
  through `buildRunReport`, never through the writing variant. The Run record card says which of the
  two you are looking at.

## The one judgement this tool exists to get right

The phase ledger's headline for a phase is **never a bare failure count**.

`phase5a` on BCIN-8194's instrumented pilot failed 3 gates on attempt 1 and passed 17/0 on attempt 2.
Rendered as *"3 gate failures"* that is a broken run. Rendered as
*"recovered on attempt 2 of 2 — 3 gate failures on attempt 1, 0 on attempt 2"* it is the review loop
doing its job. The second is what happened, and `stageRollup.mjs` already states the rule this view
carries to the screen: a stage's outcome is its **last** attempt's, because reporting the failure as
the stage's outcome would make every recovered run read as broken.

Three tallies, kept apart and never added together:

| | Means |
|---|---|
| **recorded errors** | history — an error the run hit and then got past |
| **outstanding** | completeness violations, still true at finalize — what an operator must act on |
| **failures** | a phase whose *last* attempt ended failed |

`not_run` is not a failure either, and is not painted like one. A phase reserved by the pipeline and
never opened says so, and carries the phase legend's own reason for being conditional.

## Path confinement

Two routes touch arbitrary paths, and both derive them from validated coordinates.

`/api/artifact` reads bytes: the run directory comes from validated path segments, the requested path
is resolved against it, both sides are `realpath`'d, and anything landing outside is **403** — not
404, which would read as "no such file" and hide the attempt. It answers with an `x-artifact-sha256`
header so a caller can check the bytes against the report's own hash without a second read.

`/api/annotate` writes them: `skill`, `feature` and `run_id` are checked with `isSafeSegment` **before**
the run is looked up, so a traversal answers 403 rather than a 404 that would read as a typo, and the
resolved file is checked again against the annotations root before the append.

## Tests

```bash
npx vitest run lib/run-trace/tests/ tools/run-dashboard/tests/
```

`lib/run-trace/tests/tracePurity.test.mjs` also pins `dashboard/viewModel.mjs` as pure — no `node:fs`,
no clock, no env — so the page is a reproducible function of the report and the index, and pointing it
at a half-written run is the same operation as pointing it at a fixture.
