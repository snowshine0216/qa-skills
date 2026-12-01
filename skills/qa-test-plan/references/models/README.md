# Behavior-model bases: the registry

A **base** models one product surface's working instance, so a feature module adds only the feature's own actions.
Each base is one folder here and one entry in [registry.json](registry.json), keyed by surface. When to use a model,
how its results become plan rows and how a base stays current: [behavior-model.md](../behavior-model.md).

| Surface | Base | Status | Contract |
|---|---|---|---|
| `report-editor` | [report-editor/](report-editor/README.md): one Library report working instance | active | R1 |

The contract (what the base gives a feature, its hooks, how to write a feature module, the coverage check) lives in
each base's own README: [report-editor/README.md](report-editor/README.md).

## Registry entries

| Field | What |
|---|---|
| `id` | the surface id (`report-editor`); `draft.frozen.json` records it as `model.surface` |
| `module` | the base TLA+ module name; a feature module names it on its `EXTENDS` line |
| `dir` | the base folder, relative to this one |
| `view` | the base view file in `dir`; a feature view imports it |
| `contract` | the contract version (`R1`); the base README states the same `Contract version **R1**` |
| `status` | `active` (plans use it) or `candidate` (backtests only, until recorded backtest evidence) |
| `build` | `{ env, probedOn, build }`: where and when the probes ran, and the product build (`null` while unknown) |
| `probes`, `backlog` | file names in `dir`: the probe rerun list and the base backlog |

`contracts` maps each contract version to the hooks its base module must declare as CONSTANTS (for R1:
`Denied(_)`, `SaveStep(_, _)`, `AnswerStep(_)`).

## Shared tools

They serve every surface. Each finds the base from the feature module's `EXTENDS` line through the registry
(`resolve-base.sh`); the base module itself resolves to its own surface, so a base runs alone too.

| File | What |
|---|---|
| `run-feature.sh` | checks a feature module, or a base alone, with the statechart skill, and writes the run's record `<out>/run.json` (`formal-tlc-run/v1`: counts from `tlc.out`, rules from `report.md`, and `featureRulesBroken`, the broken rules that are not `INVARIANT`s of the surface's base cfg) whatever statechart's exit, which it keeps. A module in `<feature-dir>/model/` also appends a pointer to `<feature-dir>/formal/runs.jsonl`; `--feature-dir <dir>` and `--purpose check\|able-to-fail\|base` set them for a copy outside `model/` (tests: `bash tests/qa_test_plan_run_feature.sh`) |
| `dump-graph.sh` | dumps a feature module's full TLC state graph (no rules checked) for the coverage check (tests: `bash tests/qa_test_plan_dump_graph.sh`) |
| `run-trace.sh` | spike (S2): runs TLC on a generated trace or witness module that `EXTENDS <Feature>Obs.tla` (beside the feature module), with the feature cfg's constants only; `scripts/check-trace.mjs` and `scripts/trace-from-counterexample.mjs` call it. Findings: `docs/plans/2026-11-25-formal-integration/trace-validation-spike.md` (tests: `bash tests/qa_test_plan_run_trace.sh`) |
| `run-tlc.sh` | runs TLC once on a feature module with a cfg as written (one worker, no `-continue`); `scripts/assumption-sweep.mjs` calls it per run of an assumption sweep ([report-editor README](report-editor/README.md#assumption-switches)) (tests: `bash tests/qa_test_plan_run_tlc.sh`) |
| `report-editor/observe-dom.js` | spike (S2): reads what the report editor shows (grid, Report Objects; undo, retrieval, ask and consume UNVERIFIED) for an observed trace, in a Bombadil extract or Playwright `page.evaluate` |
| `out-dir.sh` | the default output folder for the runners: the primary checkout's `output/qa-test-plan/models/<module>/<UTC stamp>-<cfg>/` |
| `resolve-base.sh` | `EXTENDS` → registry entry (`scripts/resolve-base.mjs`). An unknown base exits 2; a `candidate` base warns on stderr |

`QA_MODELS_REGISTRY` points the tools at another registry file (tests and backtests). `check-model-coverage.mjs`
and `freeze-draft.mjs` resolve the base the same way.

Browser exploration of the report editor (Bombadil, not a model tool): the T3.2 spec in
`docs/plans/2026-11-25-formal-integration/pbt/` reaches the BCIN-6386 controls and carries the model rules
INV_GONE_STAYS_GONE, INV_RFR_RESETS_UNDO and INV_GRID_IN_REPORT as properties. `run.sh` runs it (`MODE=grid` is the
able-to-fail); `check.sh` type-checks and load-checks it offline (tests: `bash tests/formal_integration_pbt_run.sh`).
See its `README.md`.

Bombadil v0.8.0 facts for these specs:
- `test-external` attaches to the page as it is and never navigates to the origin URL: log the browser in straight
  onto the start page first.
- Default `clicks` target only anchors, form controls and ARIA-role elements. Report-editor controls without a role
  (the dropzone chip "x" `span.clear-icon`, the EDITOR ⋮ menu `span.editor-menu-menu-icon`) need a custom action,
  and a CDP press/release without a preceding `mouseMoved` lands on the `mstrmojo-Editor-curtain` overlay.
- A property that reads an extractor's `.current` must be null-safe: a throw ends the run as "no actions available".

## Model walks

`node skills/qa-test-plan/scripts/model-walks.mjs <feature-dir> [--all] [--max-steps n]` dumps the feature module's
full state graph (as the coverage check does) and turns it into a few short test walks from the start states that
together take every arrow `model/coverage.md` maps to a case (`--all`: every base × feature arrow). Each walk keeps
taking the nearest remaining arrow until the next one would pass `--max-steps` (default 12; a walk's first leg may
pass it, and walks.md says so). It writes `model/walks.md` (a case → walks table, then each walk as numbered steps
with its set-up, the variables where its start state differs from the other start states) and `formal/walks.json`
(`formal-walks/v1`, read by the scorecard), and prints a one-line JSON summary. Exit 0 when every target arrow is
covered, 1 when some stay uncovered (listed in both files), 2 on a usage or layout error (it needs a feature folder,
and `model/coverage.md` unless `--all`). Tests: `npx vitest run skills/qa-test-plan/scripts/test/model-walks.test.mjs`.

## AC map

`node skills/qa-test-plan/scripts/check-ac-map.mjs <feature-dir>` checks `model/ac-map.md`, which maps every
acceptance criterion in the sources to the model. The file holds a `| AC | Text (short) | Maps to | Note |` table,
one row per AC id (`AC<n>` or `AC<n><letter>`: AC4b and AC4c are their own rows), and optionally a line
`Source: <source>, AC1..AC10` that declares the range. "Maps to" is one or more of: an `INV_*` rule, a `REACH_*`
target, a feature action (`YouClickXOnAChip`), any operator the module or its base defines, with plan cases (`TC-n`)
only as a secondary reference; or `not modelled: <reason>` (the reason is required). Problems, one each:

- an AC id the feature module, `briefing.md` or `test-plan.md` mentions (`AC1–3`, `AC8-9` and `AC1..AC10` expand)
  that has no row, and a number of the declared range that has no row;
- a name the module and its base do not define; an `INV_`/`REACH_` name that is defined but not an `INVARIANT` of
  the feature cfg (a rule nobody checks); a TC id the plan does not have; a row that names only TC ids;
- an empty `not modelled:` reason, an empty "Maps to", a bad AC id, a repeated AC.

It prints `{ok, acs, notModelled, casesChecked, problems}` on one line. Exit 0 ok, 1 problems, 2 usage or layout
(no feature module, a bare model folder, or no `model/ac-map.md`). `check-model-coverage.mjs` adds the same problems
(and `acMapChecked: true`) when `model/ac-map.md` exists, and is unchanged when it does not. The logic is
`scripts/lib/model/acMap.mjs`. Tests: `npx vitest run skills/qa-test-plan/scripts/test/check-ac-map.test.mjs
skills/qa-test-plan/scripts/test/model/acMap.test.mjs`.

## Backtest fixture catalog

`node skills/qa-test-plan/scripts/check-fixture-catalog.mjs [catalog.json] [--no-resolve]` checks the Bombadil
known-bug backtest fixtures (`formal-fixture-catalog/v1`, default
`docs/plans/2026-11-25-formal-integration/fixtures/catalog.json`, readable form `catalog.md` beside it). It requires:
- ids F1..F8, each once;
- `BCIN-<n>` target keys, each with its trigger, and every `requiredDefects` key targeted;
- unique copy names `RPT_FORMAL_<Fn>_<slug>`;
- on every fixture: a source, build steps, a grid definition whose objects are in Report Objects, and Bombadil
  actions and properties from the T3.2/T3.3 vocabulary;
- an inventory record that the inventory's own `mergeObjects` accepts, with `object_id` null until the copy is built;
- for F8, exactly one attribute and one metric, mapped to the model units A and M.

It then resolves every inventory source on (folder_path, name) and object_id through the `strategy-object-inventory`
query verb (read-only). It prints one JSON line. Exit codes: 0 when the catalog is valid and every source resolves,
1 on problems or an unresolved source, 2 on a usage error or an unreadable file. The logic lives in
`scripts/lib/formal/fixture{Catalog,Parts,Sources}.mjs`. Tests: `npx vitest run skills/qa-test-plan/scripts/test/formal/fixture*`
and `checkFixtureCatalogCli.test.mjs`.

## Replay gate (Bombadil violations)

`skills/qa-test-plan/scripts/lib/formal/replay{Window,Oracle,Verdict}.mjs` (pure) plan the 2-of-3 replay of a
Bombadil violation: from a `bombadil trace --json` file and a property they take the action window (the last 8
non-Wait actions before the onset; a "stayed" tracker reading is moved back to the "x" that started its 10 s timer),
turn it into human-paced steps (chip "x" by name, hover-only for a hover click that hit an overlay, the spec's
custom action as a real hover-then-click, Wait as a pause), and read the oracle from the violated property's cell
(tracker, errorDialog, consoleErrors, ...). The live runner is
`docs/plans/2026-11-25-formal-integration/pbt/replay-window.mjs` (Playwright; usage and controls in that folder's
README). Tests: `npx vitest run skills/qa-test-plan/scripts/test/formal/replay*`.

Automatic reduction (`replay-window.mjs --reduce`, owner rule 2026-11-26: a confirmation may rest on a shortened
replay only when the shortening is mechanical): `reduceUnits.mjs` (pre-pass; a seam bound to the next action),
`ddmin.mjs` (the 1-minimal delta-debugging planner, cached and budgeted), `reduceRecord.mjs` (the control's trigger
from ddmin's necessity results; labels CONFIRMED (window) / (auto-reduced) / (hand window)) and `reduceFlow.mjs`
(the flow with injected session runners), all pure; the carried seam is in `replayWindow.mjs`, the step conversion
in `traceStep.mjs`. Tests: `npx vitest run skills/qa-test-plan/scripts/test/formal/{ddmin,reduce*}`.

Window rules (round 4, `replayAnchors.mjs`, pure): every window end is a rule per property, never a hand pick:
INV_GONE_STAYS_GONE the removal press the tracker names, INV_RFR_RESETS_UNDO the last removal of an object the Undo
reading names, INV_PANELS_STAY the error-dialog OK press (the window also reaches back to the press that raised the
dialog), INV_ASK the last Close, CLICK_DROPPED the last "x" on the named chip 10 s before the reading. A rule that
finds nothing fails loudly ("no anchor"). `replay-window.mjs --from-load` starts the window at the first state after
the last page load (Reload, Back, a navigation) before the anchor, so a replay rebuilds the run's page state from a
fresh load. Tests: `npx vitest run skills/qa-test-plan/scripts/test/formal/replay{Anchors,Window,WindowCli}`.

## Assumption sweep

`node skills/qa-test-plan/scripts/assumption-sweep.mjs <feature-dir> [--only Q4,Q5] [--max-runs 16]` runs TLC on
every combination of a feature module's assumption switches (`\* SWITCH Q<n>: ...` + `CONSTANT <Name>`) and writes
the decision table `model/decisions.md` and `formal/decisions.json` (`formal-decisions/v1`); `<feature-dir>
--briefing` prints, per question, the rows to paste into `briefing.md` from that record. The convention and
the run details: [report-editor README](report-editor/README.md#assumption-switches).

## Checking the registry

`node skills/qa-test-plan/scripts/check-base-registry.mjs [<Feature.tla> ...]` exits 0 only when every entry's files
exist, its module declares the hooks of its contract, its backlog parses (unique `BG-n` ids, valid kinds and
statuses) and its README states the registry's contract version. Each feature module named must `EXTEND` one
registered base (a `candidate` base is a warning). Exit 1 lists the problems; exit 2 is a usage error or an
unreadable registry. `npm test` runs it through `scripts/test/registry/`.

## Adding a surface

A new surface (a dashboard, a document) is a new folder and a registry row, not a change to the tools. Follow the
report base's path ([ADR 0058](../../../../docs/adr/0058-report-working-instance-base-model.md)), in this order:

1. **Source catalog.** List what the sources say the surface's working instance does (open, edit, execute, undo,
   save, close, leave, timeout), one row per behavior with its source (S<n>), as the report base's
   [sources.md](../../../../docs/plans/2026-11-24-formal-coverage-base-model/sources.md) does.
2. **Live probes.** Run the behaviors no source settles on a live environment, at least twice each, and write them
   up as `<surface>/probes.md`: a rerun list with the environment, the date and the build. A behavior no probe
   settles stays a CONSTANT and gets an `open-constant` backlog row.
3. **Base module with the hook contract.** Write `<surface>/<Module>.tla`, its checking cfgs and `view.ts`. Cite a
   source or a probe for every action. Declare the contract's hooks as CONSTANTS (a new contract id, such as `D1`,
   goes into `contracts` with its hooks) and write the contract in `<surface>/README.md`: what the base gives a
   feature, the hooks, how to write a feature module, and `Contract version **<id>**`. Add `<surface>/backlog.md`
   with the backlog table header. Register it in `registry.json` with `"status": "candidate"` and the probe `build`
   record, and run `node skills/qa-test-plan/scripts/check-base-registry.mjs` until it exits 0. The shared tools
   now find the base from an `EXTENDS` line; run it alone with `bash ../run-feature.sh <Module>.tla <cfg> view.ts`
   in its folder.
4. **Able to fail.** Break a copy of the base once on purpose (drop a guard, change what an edit stores) and run
   it: a base rule must break. Record the variant and the rule that caught it in the README.
5. **Blind backtest (ADR 0058).** Seal escaped defects before reading them, have fresh modelers write feature
   modules on the new base from pre-escape sources only, and judge whether the composed models reach the escape
   paths. Fix the pass rule before any result. Record the result with its evidence.
6. **Promote it.** Set `"status": "active"` in a reviewed pull request that links the recorded backtest evidence.

A new base enters as `candidate`: the tools run on it with a warning on stderr, which is what steps 4 and 5 need.
It becomes `active` only with recorded backtest evidence. Plans use active bases only
([behavior-model.md](../behavior-model.md)).
