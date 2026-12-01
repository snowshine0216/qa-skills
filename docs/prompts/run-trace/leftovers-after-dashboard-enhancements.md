# Leftovers after the dashboard-enhancements pass

**Model: Opus for §1 and §2 — the first is a correctness fix to a sibling skill's instrumentation,
the second is a claim the dashboard currently makes and cannot support. §3 and §4 are
well-specified enough for Sonnet. §5 is not a session you queue.**

---

The dashboard-enhancements pass is merged ([PR #493](https://github.com/xuyin_mstr/qa-skills/pull/493),
VERSION `0.15.69.0`): feature-key aggregation, L0 filters, operator-prompt capture, the full artifact
panel, real per-phase inputs, and operator annotations. Start it and look at BCIN-8194 before doing
anything below — every claim here is visible on screen or reproducible in one command:

```bash
node tools/run-dashboard/server.mjs
```

<http://127.0.0.1:4317/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d>

## Read first

- [`plans/2026-07-29-dashboard-enhancements.md`](../../../plans/2026-07-29-dashboard-enhancements.md)
  — the parent plan, including its own "Out of scope" list, which §5 below inherits.
- [`tools/run-dashboard/README.md`](../../../tools/run-dashboard/README.md) — the four levels, the
  three input sources, the three artifact origins, and why the annotation store lives outside every
  run directory.
- [`leftovers-after-s9.md`](leftovers-after-s9.md) — its §1 and §2 are **done** (v0.15.68.0); its §4
  (the stratified-5 backtest) and S11 are still open and are §5 here.
- [`TODOS.md`](../../../tasks/TODOS.md) § *Surfaced by the dashboard-enhancements pass* — §2 and the
  package.json drift, recorded there at merge time.

## Work location

Cut a worktree from `origin/main`. A fresh worktree has no `node_modules` and every suite fails
without it:

```bash
ln -s /Users/xuyin/Documents/Repository/qa-skills/node_modules node_modules
```

Node 22+ via nvm. Use `git -C <worktree>` and absolute paths for **every** command — the shell
working directory silently resets to the main checkout, and a `cat >>` or `git add -A` then lands in
the wrong tree.

---

## §1 — qa-browser-test's inputs are exactly where qa-plan-orchestrator's were before #493

**This is the one that matters, and it is the same defect that was just fixed, in the sibling skill.**

#493 took qa-plan-orchestrator from 6 phases with declared inputs to 14/14. It gave qa-browser-test
the `invocation` record — so every stage now renders its parameters and its agent prompts — and
**did not touch its declared-input table at all**. Measure it:

```bash
node -e "
const {execSync}=require('child_process');
const g=(p)=>execSync('git show origin/main:'+p,{encoding:'utf8'});
const stages=g('skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs')
  .match(/STAGE_HANDLERS = \{([\s\S]*?)\n\}/)[1].split('\n').map(l=>l.trim().split(':')[0]).filter(Boolean);
const io=g('skills/qa-browser-test/scripts/lib/trace/stageDeclaredIo.mjs');
const withIn=stages.filter(s=>{
  const b=io.split(s+': (runDir)')[1]; return b && b.split(/^  [a-z_]+: /m)[0].includes(\"direction: 'in'\");
});
console.log('stages:                ' + stages.length);
console.log('with declared inputs:  ' + withIn.length + '  (' + withIn.join(', ') + ')');
"
```

```
stages:                13
with declared inputs:  1  (dependency_classification)
```

**13 stages. One of them has declared input files.** The other twelve render "no input files
declared", which is true of the declaration and false of the stage.

**Root cause, already located — do not re-derive it.** [`stageDeclaredIo.mjs`]'s `STAGE_IO` table has
three entries (`init`, `dependency_classification`, `final_report`) and its header explains, per
stage, why most are absent: `profile_collection` writes to the registry, `object_creation` writes to
the environment, `review`'s artifacts are content-named under `.staging/`, `execution`'s grain is the
unit. **Every one of those explanations is about OUTPUTS.** None of them is a reason a stage reads
nothing.

**The fix's shape is already proven** — it is what `phaseDeclaredIo.mjs` now does:

1. **The state files every stage reads.** `run-context/workflowState.mjs`'s `loadState` reads
   `join(runDir, 'task.json')` and `join(runDir, 'run.json')` on every stage without exception, the
   same way the orchestrator's does. That single rule takes the count from 1 to 13 and is grounded in
   one read site, not thirteen guesses.
2. **Per-stage reads, each grounded in its own read site**, exactly as `DECLARED_INPUTS` is. Start
   with the ones that obviously read: `test_plan` reads the QA plan at `task.qa_plan_path`,
   `execution` reads the frozen `coverage_execution_manifest.json`, `final_report` reads the per-unit
   `result.json` files, `repro_report` reads `final_report.md`.
3. **`declared: false` for an optional read.** The mechanism already exists and is honoured by
   `appendDeclaredIo`; a stage that reads a file only when present must not report the normal absence
   as a missing input.

**Do NOT guess a path.** The module's own header states the rule and it has not changed: a guessed
path is strictly worse than no declaration, because the completeness gate turns declared-but-absent
into a violation. Inputs are not part of that check today — only `direction: 'out'` reaches
`declaredOut` — but the rule is what keeps that true.

**Verify:**
- a test asserting **no stage in `STAGE_HANDLERS` has an empty input set**, mirroring
  `phaseDeclaredIo.test.mjs`'s "leaves no phase in the pipeline with an empty input set"
- drive `beginStageTrace` through all 13 stages against a temp run dir and show 13/13, the way
  #493's proof did for the orchestrator's 14
- `npx vitest run skills/qa-browser-test/scripts/test/ lib/run-trace/tests/` green

## §2 — The dashboard badges a report "committed" that disagrees with its own trace

**The pilot's headline is currently produced by a file no reducer wrote.**

```bash
node -e "
const r=require('/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/run_report.json');
console.log('committed verdict:', r.completeness.verdict, '| generated_at:', r.generated_at);
"
```

`pass / 0 violations`, and **`generated_at: null`**. `buildRunReport` stamps that field from its
`generatedAt` parameter, so a null means the file did not come from `generateRunReport`. It is not
one bad file: **4 of the 5 committed `run_report.json` files on disk have a null stamp.**

**Root cause, already located.** [`server.mjs`]'s `stalenessOf` compares the report's mtime against
`trace.jsonl`, `cost_events.jsonl` and `events.jsonl`. Newer mtime → `fresh` → served as-is with the
cyan **"committed report"** badge. That comparison answers "was this file touched after the trace",
which is a different question from "was this file produced from that trace". A hand-written, copied,
or partially-migrated report passes it trivially.

The consequence is exactly the failure this subsystem exists to remove: at #493's branch point the
pilot showed `pass / 0` on screen while recomputing from its trace gave `fail / 4` — the false
positive #491 then fixed. The two agree *now*, by coincidence of timing, and nothing detects the
next divergence.

**Two options, and the honest one is the more expensive:**

- **Cheap:** treat a null `generated_at` as `unknown_provenance` rather than `on_disk`. The response
  already carries a `source` field with four values and the page already renders them; this adds a
  fifth and costs nothing. It catches the 4 files on disk and every future hand-edit, and catches
  nothing that carries a plausible stamp.
- **Honest:** recompute on load and compare against the committed report. When they differ, show
  both and say which is which. The reducer is pure and already runs on demand for absent reports, so
  the machinery exists — the cost is one reduction per L2 load, which the artifact walk has already
  established as acceptable.

**Do them in that order**, and do not skip the first because the second subsumes it: the cheap one is
correct on its own terms and ships in an afternoon.

**Verify:** a report with `generated_at: null` renders a distinct source label, not "committed
report" · a report whose numbers disagree with its trace says so on screen · the pilot is the
fixture, because it is the case that actually exists.

## §3 — Annotations exist only at L2, so the question they were built to answer cannot be asked

`buildL0`, `buildFeatureAggregate` and `crossRunIndex` contain zero references to annotations:

```bash
git show origin/main:lib/run-trace/dashboard/viewModel.mjs | grep -c annotation   # 0
git show origin/main:lib/run-trace/crossRunIndex.mjs      | grep -c annotation   # 0
```

The store is keyed by `(skill, feature, run_id)` and read by `routeRun`, so a note is visible only
once you have already navigated to the run it is on. *"Which runs did I mark as having a real
error"* — the reason `severity` is a closed vocabulary of `note | error | blocker` — is unanswerable
without opening every run in turn.

**Bounded work, and the boundary matters:** read the annotation totals per run at the index edge and
carry them onto the L0/L1 rows as a count and a max-severity chip, plus a `severity` filter beside
the three that exist. That is the same edge-reads-and-passes-in shape the artifact scan already uses
— `annotationTotals` is pure and already written.

**Do NOT** put annotations into the cross-run index's metrics or eligibility arithmetic. They are
testimony, not measurement; a run does not become ineligible because someone wrote a note on it, and
a cohort must not split on one.

**Verify:** a board filtered to `severity:blocker` lists only features with a blocker recorded ·
the counts match `runTrace.mjs annotations` per run · eligibility and population numbers are
byte-identical before and after.

## §4 — The page ignores `hashchange`, so a fragment change on a live page does nothing

```bash
git show origin/main:tools/run-dashboard/static/dashboard.html | grep -c hashchange   # 0
```

`boot()` reads `window.location.hash` once. Pasting a new `#skill/feature/run` into the address bar
of an already-open tab updates the URL and leaves the page showing the previous run, with the
breadcrumb agreeing with the old view — so the page is not visibly wrong, just silently stale. A
reload fixes it. This cost real time during #493's verification, twice, before it was recognised as
the tool rather than the change under test.

Pre-existing, one listener, and it must reuse the existing nav ticket so a hashchange racing an
in-flight click cannot land the older response. Fix it only if you are already in the file.

## §5 — Still open, unchanged by this pass

- **The stratified-5 backtest.** §4 of [`leftovers-after-s9.md`](leftovers-after-s9.md), verbatim —
  five features across feature type and size to establish the zero-point cohort. Its blocker is
  gone: that section said to do the gate false positive first, and #491 did. `BCIN-8171` run
  `20260729T032131Z-ea228563` is still on disk, `in_progress`, paused at phase 2.5, resumable.
  ~10 h supervised; the pipeline halts at every `SPAWN_MANIFEST`.
- **S11** — test + eval sweep, and giving the trace ratchet a trigger. Independent of everything
  above.
- **The `lib/eval-harness` consumer — and a correction to how it has been described.** S8's original
  gate was "annotations are only worth building once something consumes them", and four handoffs
  plus the first draft of this file recorded that as *"no `lib/eval-harness` consumer exists"*. That
  phrasing is wrong and it matters, because it sends the next session to build something that is
  already there. **`lib/eval-harness/` exists and is substantial** — `judge.mjs` (decomposed
  per-dimension LLM-as-judge), `metrics.mjs`, `gates.mjs`, `guardrails.mjs`, `runCase.mjs`,
  `runBatch.mjs`, `reporter.mjs`, `cost.mjs`, `adapter.mjs`, `schema.mjs`, with a test file each.
  What does not exist is any **wiring**: `grep -rl 'annotation\|run-trace\|run_report\|trace.jsonl'
  lib/eval-harness/` returns nothing, and outside its own directory the only files mentioning it are
  docs, plans and the CHANGELOG — no production code imports it. So the accurate statement is that
  the harness is built and unconnected, not absent. #493 answered the gate with two other consumers
  (the page and the CLI); connecting this one is a separate, and now much smaller, piece of work.
  `severity` was made a closed `note | error | blocker` vocabulary so the annotation log can be the
  labelled data it scores against.
- **No retro-fill, ever.** Invocation parameters and operator prompts for the runs already on disk
  were never written and will not be invented. Every pre-`0.15.69.0` run says so on screen, carrying
  its reason. Do not "improve" that into a blank or a zero.
- **`package.json` version (`0.15.7.0`) has drifted from `VERSION`.** A release commit touches
  `VERSION`, `CHANGELOG.md` and `TODOS.md` and never `package.json`, so the gap widens by one every
  release and `npm test`'s banner prints the stale one.

## Landmines that have cost real time

- **Known-red on main, NOT yours:** `runPhase2_5` matching-digest and `featureKeyedBacklink` fail
  deterministically. Several subprocess suites (qa-plan-gap-miner `run.*`, defects-analysis
  `orchestrate.integration`, various qa-browser-test `runStage*`) are **load-flaky** — under a full
  `npm test` on a busy host they failed 25 files; run alone the gap-miner suite is 146/146 in 24 s
  against 133 s shared. Prove any suspected regression against a **detached worktree at your branch
  point**, never `git stash`.
- **Touching any `skills/qa-browser-test/` file can make a qbt ratchet baseline entry compliant**,
  which fails `test-support/tests/qbtRatchetGate.test.mjs` with *"baseline.json has already-compliant
  entries"*. The fix is the one its own message prints: `npm run ratchet:qbt -- --update`. §1 lives
  entirely in that skill, so expect this.
- **`skills/qa-browser-test/SKILL.md` has a 620-line ratchet** and is at the ceiling. Adding
  documentation there means finding a line to give back, not raising the number.
- **The Edit/Write tools convert a typed ``\u0000`` escape into a literal NUL byte**, which
  `lib/tests/source-hygiene.test.mjs` rejects. This fired *while writing the warning about it* during
  #493. Build such strings programmatically (`String.fromCharCode(92) + "u0000"`) instead of typing
  them.
- **`lib/run-trace/dashboard/viewModel.mjs` is inside the purity gate**, and so is everything it
  imports — `invocations.mjs` and `operatorRequest.mjs` were added to that list in #493. A `node:fs`,
  `process.env`, `Date.now()` or `new Date()` there fails `tracePurity.test.mjs`. That is why the
  artifact walk lives in `tools/run-dashboard/runDirScan.mjs` and is passed in as data; §2's
  recompute-and-compare must follow the same split.
- **`viewModel.mjs` is where main conflicts.** #493 hit a conflict there against a guard main landed
  in the same function. Expect it, and resolve by keeping both rather than taking a side.
- **The dashboard's static page has no build step**, so a syntax error in its inline script renders a
  page that loads, styles correctly, and is silently empty below the header. A test parses it
  (`tools/run-dashboard/tests/server.test.mjs`); keep it green rather than eyeballing the page.
- **Another session works in the main checkout**, and `main` moves several times a day. Do not commit
  there, do not reset it. Expect `VERSION` and `CHANGELOG.md` conflicts and rebump past whatever
  version they took.
- **`git commit --amend` amends HEAD**, which right after a merge is the MERGE commit, not your
  feature commit. Check `git log --oneline -2` first.
- **`knowledge/raw/.gitignore` is `*`** — anything collected there is untracked and dies with a
  worktree. Rescue with `rsync -a --ignore-existing` before removing one.

## Ship

End with `/ship`.
