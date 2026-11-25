# Report working-instance base model

`ReportWorkingInstance.tla` models one Library report working instance: open, prompts, consumption view changes,
Edit, pause/resume, template and filter edits, undo/redo, re-execute, re-prompt, save, save as, close, browser
leave, and session timeout. Every action cites a catalog row (S<n>, [sources.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/sources.md)) or a live
probe (P<n>, [probes.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/probes.md), tec-l-1183620, 2026-11-24). Two behaviors no probe settled are
CONSTANTS: `CarriedIsUnsaved` and `AddClearsUndo`.

Contract version **R1** (2026-11-24): feature veto, template fixture with a source binding, save and answer hooks,
build stamp. Evidence: [r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md).

**Build stamp.** The probes ran 2026-11-24 on tec-l-1183620. The build was not recorded: the UI shows no version
and `/api/status` returns none. Rerun the probes when the Library build changes: [probes.md](probes.md) here is
the rerun list.

It models the product's requirements as observed, not its code. Only running the product checks the product. When to
use a model, how its results become plan rows, the drift check and how the base is kept current:
[behavior-model.md](../../behavior-model.md).

## Files

| File | What |
|---|---|
| `ReportWorkingInstance.tla` | the base module |
| `ReportWorkingInstance.cfg` | checking config (non-prompted report) |
| `ReportWorkingInstancePrompted.cfg` | checking config (prompted report) |
| `ReportWorkingInstanceTemplate.cfg` | checking config with a report template object (`WithTemplate = TRUE`) |
| `ReportWorkingInstanceChart.cfg` | chart config: adds `VIEW ChartView` so the chart fits; never used for checking |
| `view.ts` | the reader's words for states and steps (statechart view) |
| `probes.md` | the live probes the base rests on, as a rerun list for a new build |
| `backlog.md` | the base's open gaps, unreachable escapes, probe drift and open constants ([the loop](../../behavior-model.md#the-base-backlog)) |
| `report.md`, `chart.mmd` | the last base run |

This base is the `report-editor` entry of the [base registry](../README.md). The shared tools one level up
(`run-feature.sh`, `dump-graph.sh`, `out-dir.sh`, `resolve-base.sh`) find it from a feature module's `EXTENDS` line.

Run the base: `bash ../run-feature.sh ReportWorkingInstance.tla ReportWorkingInstance.cfg view.ts` (in this folder).
With no out dir, `run-feature.sh` and `dump-graph.sh` create
`output/qa-test-plan/models/<module>/<UTC stamp>-<cfg>/` in the primary checkout (`QA_SKILLS_MAIN_ROOT` overrides)
from any linked or managed worktree, and print it; a standalone clone, such as the installed copy, uses its own
`output/`. Feature runs need no copying back. A base change copies its new `report.md` and `chart.mmd` here on
purpose ([behavior-model.md](../../behavior-model.md), "Keeping the base current"). Pass an out dir only for a throwaway
run.

## What the base gives a feature

| Name | Kind | Use |
|---|---|---|
| `ext` | variable | all feature state; must have field `modal` (while TRUE, no base action happens) |
| `Live`, `UnsavedTemplate`, `ExecutedUnsavedTemplate`, `Saved`, `Target` | state | where the instance is. `Target` is the save target, or the source template before a first save |
| `obj`, `source`, `tmplOf` | variables | save target (`NoObj` before a first save), the object the instance was created from, per-object template flag |
| `FeatureEdit`, `FeatureEditAs(undo, marks)` | action part | a feature definition edit: `undo` is `"arm"`, `"keep"` or `"clear"`; `marks` marks the report dirty. `FeatureEdit` = `FeatureEditAs("arm", TRUE)` |
| `FeatureOverlay` | action part | a feature dialog opens or closes; nothing else changes |
| `EditorReload` | action part | the editor page reloads on the save target (paused, saved definition, Undo empty) |
| `StoreWorking(a, tgt)`, `SaveWorking(a, tgt)`, `SavedFlag(a, tgt)`, `KeepDefinition(from)` | action parts | the default save and answer effects, to reuse inside a hook |

## Hooks (bound in every cfg)

| Constant | Default (base-only cfg) | A feature binds it to shape |
|---|---|---|
| `Denied(a)` | `NoDenial` | which base actions are forbidden now (privileges, a flow that replaces a base step, a pending reload). `a` is the base action's name, e.g. `"YouSaveAs"` |
| `SaveStep(a, tgt)` | `SaveWorking` | what `YouSave`, `YouSaveAs` or `YouChooseSave` persists to `tgt`. It must set exactly `savedOf`, `tmplOf`, `nextVer`, `parent`, `kind`, `ext` |
| `AnswerStep(from)` | `KeepDefinition` | what answering a prompt (opened for `from`) does to the definition. It must set exactly `wVer`, `nextVer`, `parent`, `kind`, `dirty`, `ext`; the grid then shows `wVer'` |

Notes:

- `Denied` is keyed by base action name. On a never-saved report the close dialog's Save is a Save As (S45):
  `YouChooseSave` is then allowed only if neither `"YouChooseSave"` nor `"YouSaveAs"` is denied, and its
  `SaveStep` gets `a = "YouSaveAs"`.
- A `SaveStep` may store a version other than `wVer` (c2's Keep and Discard store the definition without template
  edits). The editor then still shows a definition that differs from the saved one with dirty off, and the base
  rules read it that way (`UnsavedDef`, a silent loss on Back). Use it only when the sources say the save drops
  something.
- `EditorReload` counts dropped unsaved edits as a silent loss.
- A hook that is FALSE in a state disables its base action there, like a veto. TLC needs the one-argument form: it
  refuses a zero-arity constant bound to a state-level definition.

Every cfg binds the base constants plus:

```
CONSTANT WithTemplate = FALSE        \* TRUE adds the template object and Create > Report from a template
CONSTANT ExtInit <- FeatExtInit
CONSTANT Denied <- NoDenial          \* or the feature's veto
CONSTANT SaveStep <- SaveWorking     \* or the feature's save hook
CONSTANT AnswerStep <- KeepDefinition
```

## Writing a feature module

A feature module adds only the feature's own actions. Template edits, execute, undo, save, close and their
interleavings with the feature come from the base. It never lists base actions itself and never writes base
variables outside the parts above.

1. `EXTENDS ReportWorkingInstance`.
2. Put all feature state in `ext`, with field `modal`. Define the initial set, e.g.
   `FeatExtInit == {[modal |-> FALSE, val |-> [v \in Vers |-> IF v = 1 THEN <saved value> ELSE "inherit"]]}`.
3. Store what a feature edit changes per definition version (`ext.val[NewVer]`), and read the current value
   through the parent chain:
   `RECURSIVE Val(_)` / `Val(v) == IF ext.val[v] # "inherit" THEN ext.val[v] ELSE Val(parent[v])`.
   Then `Val(wVer)` is the working value, `Val(Saved)` the saved one, `Val(xVer)` what the grid shows.
   Undo, save and close then work for the feature with no extra code.
4. A feature edit: `ext.modal /\ FeatureEdit /\ ext' = [ext EXCEPT !.modal = FALSE, !.val[NewVer] = ...]`.
   Use `FeatureEditAs` when the sources say the edit does not arm Undo or does not mark the report dirty.
   A dialog that opens or closes with no edit: `ext' = [ext EXCEPT !.modal = ...] /\ FeatureOverlay`.
5. Privileges and flows that replace a base step: a `Denied` operator. A dialog flow that ends in a base step
   (Save As): open it as a modal overlay, close the modal when it commits, deny every other base action while the
   commit is pending, and let the base step finish it.
6. What a save or an answer stores (prompt options, flags, per-object feature values): a `SaveStep` or
   `AnswerStep` operator, built from `StoreWorking` / `KeepDefinition`.
7. Guard each action with the state the sources allow (e.g. `Live`; `screen = "consume"`).
8. `Next == BaseNext \/ <feature actions>` and `Spec == Init /\ [][Next]_allVars`. Name actions `You...`.
9. Cite a source for every action and rule in a comment. An uncited element is an Inference and an open question.
10. Write the feature's rules as INVARIANTs. Base rules stay in the cfg. To show a combination is reachable, add a
    reach target: a flag in `ext` that the step sets, and `REACH_<NAME> == ~ext.<flag>` as an INVARIANT. Its "break"
    is the shortest path to the combination (B3's `REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE`).
11. Write a view that imports the base view (`import { state as baseState, step as baseStep } from "./view.ts"`)
    and adds the feature's labels. Use `target` (`obj`, or `source` when `obj` is `"none"`) to read saved values.
12. Check it: `bash skills/qa-test-plan/references/models/run-feature.sh Feature.tla Feature.cfg view-feature.ts` (the tool finds this base from the `EXTENDS` line; the run lands under the primary checkout's `output/`). For a readable chart,
    add a chart cfg with a VIEW, as [b3-bcin-152/](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152/) does. Use `WithTemplate = TRUE` when the
    feature touches new reports, templates or Save As: it adds base paths the feature must answer for.

13. List the base × feature arrows and cover each in `model/coverage.md` (below).
14. Map every acceptance criterion to a rule, reach target or action, or `not modelled: <reason>`, in
    `model/ac-map.md`, and run `check-ac-map.mjs <feature-dir>` ([models README](../README.md#ac-map)). An AC with
    no row, or a rule it names that the cfg does not check, fails the check and `check-model-coverage.mjs`.
15. Turn each open Inference (Qn) into an assumption switch (below) and sweep them.

## Assumption switches

An Inference the sources do not settle becomes a BOOLEAN CONSTANT of the feature module, declared on the line after
a comment that names the question and both answers:

```
\* SWITCH Q4: Is a removal from the report a working-instance edit?; TRUE = it marks the report dirty and only Save commits it, FALSE = it does not mark the report dirty
CONSTANT RemovalIsWorkingEdit
```

- TRUE is the module's inference, FALSE the alternative the sources make plausible (say why in a comment). The
  actions branch on the constant (`FeatureEditAs("clear", RemovalIsWorkingEdit)`, `OfferedWhilePaused \/ retrieval = "on"`).
- The feature cfg pins every switch, to the inference by default: `CONSTANT RemovalIsWorkingEdit = TRUE`. Feature
  constants sit next to the base's; the default combination must give the same results as the module before the
  switches.
- One switch per question; the comment stays on one line (`Q<n>` is the briefing's question number).

`node skills/qa-test-plan/scripts/assumption-sweep.mjs <feature-dir> [--only Q4,Q5] [--max-runs 16]` runs every
combination of the switches (`--only`: just those; the others stay at their cfg value) and writes the decision table
`model/decisions.md` and `formal/decisions.json` (`formal-decisions/v1`), one row per combination: the answers in
plain words, the feature rules, base rules and deadlock broken with their shortest path, the reach targets that
became unreachable, and what changed from the default answers (newly broken, no longer broken, newly unreachable,
a shortest path of another length). A switch whose answer alone changes no rule result is named under the table:
the model has no rule that answer can break. `--briefing` runs no TLC: it reads `formal/decisions.json` and prints,
per Qn, the two rows to paste under that question in `briefing.md` (the inference, and that answer alone flipped);
it edits no file. For each combination it runs TLC (`../run-tlc.sh`, one worker, breadth first) until a run finishes with
no error: each run stops at the first break, the sweep records it, drops that rule (or turns the deadlock check off)
and runs again, so every rule is checked over the whole state space. It does not use TLC's `-continue`: TLC 1.7.4
prints a trace for every breaking state with it (387 MB on the BCIN-6386 pilot) and then crashes. Runs go one at a
time (a pilot run peaks at about 4.4 GB) under the primary checkout's `output/qa-test-plan/models/<module>/<UTC
stamp>-sweep/`. It refuses more combinations than `--max-runs` before running anything. Exit 0 when the sweep ran,
2 on a usage or layout error, 3 when TLC crashed. `SWEEP_TLC` names another runner (`<spec> <cfg> <out>`, writes
`<out>/tlc.out`) for tests. Tests: `npx vitest run skills/qa-test-plan/scripts/test/assumption-sweep.test.mjs`.

## Coverage check

`node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir | model-dir> [--list]` dumps the full TLC
state graph (`dump-graph.sh`), reads every state through the feature view and the base view, and lists the
**base × feature arrows**: reader-level steps taken by a feature action, or touching a state the feature view labels
differently from the base view. Hidden steps and steps that stay in one state are left out, as in the chart.

- `--list` prints the arrows as a `| From | Step | To | Covered by |` table to start `model/coverage.md`.
- Without it, the check compares the arrows with `model/coverage.md` and prints `{ok, arrows, problems}`: an arrow
  the table misses, a row the model no longer has, an empty or unreadable "Covered by", and (when the feature folder
  has `test-plan.md`) a TC id the plan does not have; `casesChecked` says whether that last check ran. "Covered by"
  is `TC-n[, TC-m]` or `Not tested: <reason>`; From, Step and To must match the `--list` text exactly.
- When `model/ac-map.md` exists, its problems (step 14) join the list and `acMapChecked` is true.
- Exit 0 ok, 1 problems, 2 usage or folder layout, 3 a failure (TLC, a view).
- A folder named `model` belongs to the feature folder above it. It holds one `.tla` that EXTENDS the base, its `.cfg` (same name) and one `view-*.ts`. The views need
  Node 22.18 or later. Cost: B3 (44,002 states) about 10 s; c1 (about 1.1 million states) about 1 minute and 4.5 GB
  peak memory. Example: [b3-bcin-152/coverage.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152/coverage.md).

Example: [DerivedElementsOnBase.tla](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/b3-bcin-152/DerivedElementsOnBase.tla). Hook examples: the R1 ports in
[r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md).
