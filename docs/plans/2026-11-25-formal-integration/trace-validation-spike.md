# Trace validation spike (S2): findings

2026-11-25 · slice S2 of [SPEC.md](SPEC.md) · model: BCIN-6386 `XButtonRemoveOnBase` on the report-editor base (R1).
Offline only. No live environment was touched.

## Question

Can TLC accept or reject an observed product run against the feature model? What does it take?

Answer: yes. TLC accepts a run when some model behavior shows the same thing at every observed step. It rejects
a run when none does. It finds the longest prefix the model can show. It takes one small TLA+ module per feature
(the observation map), a generated module per trace, and about a second of TLC per short trace.

## What was built

| Piece | Where | What it does |
|---|---|---|
| Observation map | `<feature-dir>/model/XButtonRemoveOnBaseObs.tla` (pilot folder, gitignored) | `ObsOf`: screen, retrieval, grid, ro, undo from the model state; `Matches(o)` checks only the fields `o` has |
| Observed trace | `scripts/lib/formal/observedTrace.mjs` | parses and checks `formal-observed/v1` lines |
| Trace module | `scripts/lib/formal/traceModule.mjs` | writes `<Feature>Trace.tla`: `Trace == << records >>`, `TraceInit`, `TraceNext`, `TraceNotDone` |
| Witness module | `scripts/lib/formal/witnessModule.mjs` | writes `<Feature>Witness.tla`, so a counterexample prints observations (see "No ALIAS") |
| Runner | `references/models/run-trace.sh` | copies base, feature, Obs and the generated module; cfg = feature constants + INIT/NEXT/one INVARIANT; TLC with `-deadlock` |
| Verdict | `scripts/lib/formal/tlcTrace.mjs` | TraceNotDone violated = accepted; clean finish = rejected; else error. Reads a counterexample's `obs` per state |
| CLI | `scripts/check-trace.mjs <feature-dir> <observed.jsonl>` | prints `{accepted, steps, acceptedPrefix, tlcDepth, wallMs, runs, out}`; bisects on a reject. Exit 0 / 1 / 2 |
| CLI | `scripts/trace-from-counterexample.mjs <feature-dir> <RULE> <out.jsonl>` | a rule's shortest TLC break path as an observed trace |
| Converter | `scripts/lib/formal/bombadilObserved.mjs`, `scripts/bombadil-observed.mjs` | `bombadil trace --json` states to observed lines, through `model/observe.json` |
| DOM observer | `references/models/report-editor/observe-dom.js` | `observeReportEditor(document, location)` for a Bombadil extract or Playwright `page.evaluate` |
| Extractor | [`pbt/observe-extract.ts`](pbt/observe-extract.ts) | a `modelObs` snapshot for Bombadil. Not wired into any run |

The trace module's step is:

```tla
TraceNext ==
  /\ i < Len(Trace)
  /\ i' = i + 1
  /\ (Next \/ UNCHANGED allVars)
  /\ MatchesNext(Trace[i + 1])     \* MatchesNext(o) == \A f \in DOMAIN o : o[f] = ObsOf'[f]
```

`MatchesNext` primes only `ObsOf`, so `Trace[i + 1]` is read with the unprimed `i`. The base names its variable
tuple `allVars`. An empty observation is written `[f \in {} |-> TRUE]` (its DOMAIN is empty).

## Design changes, and why

- **No ALIAS.** The pinned jar (`tla2tools` 1.7.4, which reports "TLC2 Version 2.19") has no `ALIAS` keyword. Its
  cfg parser read `ALIAS ObsAlias` as one more invariant name and stopped ("The invariant ALIAS ... is not
  defined"). The class file lists no ALIAS or POSTCONDITION keyword. So the witness module adds a variable
  `obs`, set to `ObsOf` in the start state and to `ObsOf'` in each step. Each action is wrapped in its own
  operator `W_<Action>`, because a single `Next /\ obs' = ObsOf'` labels every step with that one operator.
  The counterexample then shows `obs = [...]` and the action name per state.
- **One TLC worker for witnesses.** With `-workers auto` the INV_GONE_STAYS_GONE break path came out 5 steps
  long. With one worker it is the shortest, 3 steps, the same as the check run's `report.md`. Trace checks use
  every worker: the verdict does not depend on it, and the 300-state run took 13.8 s instead of 80 s (first
  conversion, with the partial grid; see below).
- **The depth is the prefix.** `i` grows by one per BFS level, so a rejected run's search depth is the longest
  accepted prefix. In every reject below the depth equals the bisection result. Bisection is kept (the spec asked
  for it) and the depth is printed beside it as `tlcDepth`. One run would be enough.
- **`--const` overrides.** The checking cfg bounds definition versions (`MaxVer = 3`). A longer real session can
  need more. `check-trace.mjs --const MaxVer=5` replaces that constant line.
- **Screen "prompt".** The base has a prompt screen; the contract does not. `ScreenObs` keeps `"prompt"` as is.
  This fixture has `Prompted = FALSE`, so it never shows.

## Results (real TLC runs, 2026-11-25, this machine)

Traces live in `output/qa-test-plan/BCIN-6386-formal/formal/traces/`. Each check run is a folder under
`output/qa-test-plan/models/XButtonRemoveOnBase/<stamp>-trace/` with `trace-check.json`.

Synthetic traces from counterexamples (`trace-from-counterexample.mjs`):

| Rule | Lines | Actions | wall |
|---|---|---|---|
| INV_GONE_STAYS_GONE | 4 | open the editor URL, Remove from Report (menu), session timeout | 1.0 s |
| REACH_RFR_AFTER_EXECUTED_UNSAVED_TEMPLATE | 5 | open report, Edit, add to template, Remove from Report (menu) | 1.4 s |
| INV_GRID_IN_REPORT | none | the rule holds: exit 1, "TLC found no counterexample" | |

Checks (`check-trace.mjs`):

| Trace | Expected | Result | acceptedPrefix / tlcDepth | runs | wall |
|---|---|---|---|---|---|
| INV_GONE_STAYS_GONE witness | accept | accepted, exit 0 | 4 / 4 | 1 | 0.85 s |
| REACH_RFR... witness | accept | accepted, exit 0 | 5 / 5 | 1 | 0.78 s |
| mutated: A back in Report Objects right after Remove from Report (no add, no timeout), line 3 | reject at 3 | rejected, exit 1 | 3 / 3 | 4 | 3.2 s |
| mutated: grid {A, M}, Report Objects {M}, line 2 | reject at 2 | rejected, exit 1 | 2 / 2 | 3 | 2.4 s |
| mutated: Undo on right after Remove from Report, line 4 | reject at 4 | rejected, exit 1 | 4 / 4 | 4 | 3.2 s |
| partial (screen, grid) of the REACH witness | accept | accepted, exit 0 | 5 / 5 | 1 | 0.98 s |
| partial (screen, grid) of the GONE witness | accept | accepted, exit 0 | 4 / 4 | 1 | 0.87 s |
| partial (screen, grid) of the "A back" mutation | (see limits) | accepted, exit 0 | 5 / 5 | 1 | 0.92 s |
| two removals and two adds, data live, `MaxVer = 3` | reject (bound) | rejected, exit 1 | 5 / 5 | 4 | 3.2 s |
| the same with `--const MaxVer=5` | accept | accepted, exit 0 | 7 / 7 | 1 | 0.78 s |

A short TLC run costs about 0.75 s, mostly JVM start. A reject costs one run per bisection probe.

## The R6 Bombadil run, offline

Input: states 0 to 299 of `pbt/20261125T031531Z-run/run.bin` (`bombadil trace --state 0..300 --json`, 0.05 s).
Only snapshot names, URL paths and actions are used (the first conversion also read chip names).

What the run recorded per state: the URL (every state is the `/edit` URL) and `featureTargets`, the feature
controls whose centre is in the viewport. There is no `modelObs` snapshot and no Report Objects list.

Conversion (`model/observe.json`: Quarter is A; Metric Names and the four metrics are M; `startClosed`):
301 lines (a closed start first), screen on all 301, grid on none, Report Objects on 0. The `featureTargets`
chip names are not used: the snapshot lists only chips whose "x" is in the viewport, so its names are a partial
grid, and a partial list sent as the exact grid can make the model reject a run it can show. (The first conversion
did send it: grid on 94 of 301 lines, accepted in 13.8 s with about 2.9 million distinct states.)

Check: **accepted**, 301 of 301, 25 s with every worker (14), about 6.6 million distinct states. Without the grid
TLC has fewer constraints per step, so it keeps more states.

A copy with line 150 changed to `screen: "consume"` is **rejected** at prefix 150 (9 runs, 109 s). An editor
opened by URL cannot reach consumption without closing first.

What this says: the screen sequence (the editor stays open for 300 states after opening it by URL) is one the
model allows. It says nothing about the chip removals in the run.

What it cannot say:
- Nothing about INV_GONE_STAYS_GONE. That rule is about Report Objects, and the run never recorded them.
  The table above shows the cost: the "A back" mutation is rejected with Report Objects and accepted without.
- Nothing about the mode. The model starts in either setting (`XExtInit`), so TLC may explain the run in grid mode
  while the app ran in report mode.
- Nothing about any state beyond "the editor is open": the run recorded no grid the check can trust.
  `featureTargets` lists only the chips in view, so a chip scrolled out of view looks removed. With only Quarter
  mapped to A, that would show as a false A removal. A `modelObs` snapshot (the DOM observer) is needed for grid
  and Report Objects.

## Limits

- **One model step per observed step.** Each observed line is reached by one model action or by none. A product
  step that the model splits into two (Back then reopen, for example) is rejected unless the middle state is
  observed. A browser reload happens to match `YourSessionTimesOut` in one step. Fix: insert empty
  observations between lines to allow up to k steps.
- **A reject can be the model's bound.** `MaxVer = 3` rejected a session with four edits. The check cannot tell
  "the model forbids it" from "the model's bound is too small". Raise bounds with `--const` before calling a reject
  a product finding.
- **The A/M abstraction.** The model has one attribute and one metric unit. A real report has many. A map from
  real names to A and M has to pick one attribute (Quarter here) and ignores the rest. A fixture with exactly one
  attribute and one metric in the grid and in Report Objects (for example a copy of a tutorial report cut down to
  Region and Revenue) would fit the model with no choice.
- **What the observer cannot see.** Dirty flags, undo depth, redo, definition versions, the save target, how the
  editor was entered, `ext.gone` and `silentLoss`. These stay hidden; TLC searches over them.
- **Partial observations are weak.** Each missing field widens what TLC accepts. Screen and grid alone accept the
  "A back in Report Objects" mutation.
- **UNVERIFIED observer readings.** In `observe-dom.js` only the grid zones, the Report Objects listbox (from the
  R6 spec's selectors) and the `/edit` screen are justified. Undo, retrieval, the save question and consumption are
  guesses marked TODO. Nothing in this spike ran the observer against the product.
- **Zero-arity actions only** in the witness module. A feature action with parameters would need a different wrap.
- **Run folders pile up.** Every probe makes a folder; this spike left 59 under
  `output/qa-test-plan/models/XButtonRemoveOnBase/`.

## Next steps

1. **Playwright walk.** After each step of a model walk (S1, `formal/walks.json`), call
   `page.evaluate(`(${observeReportEditor})(document, location)`)`, map names through `observe.json`, append a line,
   then run `check-trace.mjs`. A walk step and an observed line pair up, so a reject names the step.
2. **Verify the UNVERIFIED selectors** on one short live session first (Undo after a chip removal and after
   Remove from Report; Pause and Resume; Close with unsaved edits; Edit from consumption). Ask before any live run.
3. **Bombadil.** Add the `modelObs` extractor from `pbt/observe-extract.ts` to a copy of the R6 spec, do a short
   run, then `bombadil trace --json` → `bombadil-observed.mjs` → `check-trace.mjs`. Check first that the snapshot
   comes out named `modelObs` and that a local `.js` import bundles.
4. **Observe the mode.** Add a `setting` field to `ObsOf` (from `ext.setting`) and read it from the app's config,
   or pin it with a fixture-specific `ExtInit`, so a run cannot be explained in the wrong mode.
5. **Use the depth.** Replace bisection with the rejected run's `tlcDepth` (one run instead of log2 n + 1).
6. **Allow k model steps per observed line** by padding with empty observations, and map the prefix back.
7. **A one-attribute, one-metric fixture** for the trace runs, so the unit map is exact.

## Commands

```bash
F=output/qa-test-plan/BCIN-6386-formal   # in the primary checkout
node skills/qa-test-plan/scripts/trace-from-counterexample.mjs $F INV_GONE_STAYS_GONE $F/formal/traces/INV_GONE_STAYS_GONE.witness.jsonl
node skills/qa-test-plan/scripts/check-trace.mjs $F $F/formal/traces/mutated-ro-back.jsonl
~/.local/bin/bombadil trace $F/pbt/20261125T031531Z-run/run.bin --state 0..300 --json > /tmp/b.jsonl
node skills/qa-test-plan/scripts/bombadil-observed.mjs /tmp/b.jsonl $F/model/observe.json $F/formal/traces/r6-run-0-300.observed.jsonl
node skills/qa-test-plan/scripts/check-trace.mjs $F $F/formal/traces/r6-run-0-300.observed.jsonl
```
