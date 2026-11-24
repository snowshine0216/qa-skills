# R1 base contract fixes: results, 2026-11-24

Plan: [Phase 1R, R1](../2026-11-23-qa-test-plan-run-formal-coverage.md). Base: [skills/qa-test-plan/references/models/](../../../skills/qa-test-plan/references/models/README.md)
(contract version R1; it lived in `model/` here until R2). Gaps fixed: the "Base-contract gaps" table in [b4-results.md](b4-results.md).

## What changed in the base

| Gap (B4) | R1 fix |
|---|---|
| A feature cannot veto a base action | `Denied(a)`: a constant operator bound in the cfg. Every base action checks `Allowed("<its name>")` (no feature dialog open and not denied). |
| No template objects, no create-from-template open, no source binding apart from the save target | Object `"tmpl"` (fixture `WithTemplate`), per-object flag `tmplOf`, action `YouCreateAReportFromATemplate` (S6, S45), variable `source` (the object the instance came from) apart from `obj` (the save target, `NoObj` before a first save). Save and Save As keep `source` (P11: no reload); a new instance rebinds it. |
| Prompt answers and save options bypass FeatureEdit | Hooks `SaveStep(a, tgt)` (what `YouSave`, `YouSaveAs`, `YouChooseSave` persist) and `AnswerStep(from)` (what answering does to the definition), with stated variable ownership. |
| (B4 ports) feature edits that do not arm Undo; a page reload | `FeatureEditAs(undo, marks)` and `EditorReload`, so modules stop writing base variables directly. |
| Build unknown | Build stamp in the module header: probes ran 2026-11-24 on tec-l-1183620; the build was not recorded (`/api/status` returns no version). |

TLC rejects a zero-arity constant bound to a state-level definition, so `AnswerStep` takes the prompt origin as
its argument. One-argument and two-argument operators bind fine, at state and action level.

**Bugs found and fixed during R1.**
- `Leave` pinned `nextVer`, `parent` and `kind`. That silently disabled a close-dialog Save whose `SaveStep` stores a
  new version (TLC warned "nextVer was changed while it is specified as UNCHANGED" on the c2 port). `Leave` no longer
  owns them; each caller sets them (`NoSave` or its `SaveStep`).
- A fresh-context review of the base diff (no frame or ordering bug found; the "unchanged when `WithTemplate = FALSE`"
  claim confirmed transition by transition) found four contract defects, all fixed:
  1. On a never-saved report the close dialog's Save is a Save As (S45), but it reached the veto and the hook as
     `"YouChooseSave"`. A feature vetoing `"YouSaveAs"` did not cover it, and the template flag default did not
     apply. Now a veto on either name applies, and the hook sees `a = "YouSaveAs"`.
  2. After that save, `Leave` kept `obj = NoObj`. `Leave(lost, o)` now takes the new save target.
  3. `EditorReload` dropped unsaved edits without counting a silent loss, and kept `promptFrom`. Both are fixed.
  4. Creating a report from a prompted template with data on skipped the prompts. It now prompts first (Inference,
     as Resume, S26).
  Also: a template flag only on an existing template object; README notes on name-keyed vetoes and on a `SaveStep`
  that stores a version other than `wVer`.

## Verification (final runs, after the Leave fix)

| Check | Before R1 | After R1 | Verdict |
|---|---|---|---|
| Base, non-prompted | 13,218 states; INV_NOLOSS (3), INV_ASK (3) break; TypeOK, INV_LIVE, INV_CONSUME, NoDeadlock hold | 15,814 states; same breaks, same paths; same rules hold | unchanged |
| Base, prompted | 20,899; INV_NOLOSS (3), INV_ASK (4) | 24,647; same | unchanged |
| Base under `VIEW PreR1View` | n/a | exactly 13,218 and 20,899 distinct states | behavior on the old variables is the same |
| Base, template fixture | n/a | 48,885; same breaks; same rules hold | new fixture adds no break |
| Base, prompted template fixture | n/a | 76,711; INV_NOLOSS (3), INV_ASK (4); same rules hold | new fixture adds no break |
| Base chart | 25 states, 165 steps | 25 states, 165 steps | unchanged |
| Able to fail (Undo does not refresh the grid) | INV_LIVE breaks (4) | INV_LIVE breaks (4) | still caught |
| B3 (BCIN-152) | 36,131; both REACH probes in 5 steps | 44,002; same breaks and paths; same rules hold; chart 91 states | unchanged |
| c3 (BCIN-150) probes | PRE 4 steps, POST 5 | PRE 4, POST 5 | reached |
| c3 feature rules | INV_F1–F6 hold (20,892) | INV_F1–F6 hold (21,147); REACH witness 5 steps (was 6: Save As dialog is one step now) | same |
| c2 (BCFR-6240) probes | STEP4 4 steps, STEP5 5 | STEP4 3, STEP5 4 (choosing and answering a template is one step now) | reached |
| c2 feature rules | F1–F5, INV_ASK, INV_NOLOSS break; F6 holds (23,279,139 states) | F1, F2, INV_ASK, INV_NOLOSS break; **F3, F4, F5 and F6 hold** (1,476,310 states, plain TLC, no warnings) | see findings |
| c1 (BCIN-8324) judge probes | in flight 3 steps; Save after Save As 2 | 3 and 4 (the commit is the dialog flow now) | reached |
| **c1 escape BCFR-6266** | **not reachable** (BASE gap) | **reached in 5 steps**: create a report from a template → File > Save As → save under a new name → the Save As completes → Save, with a third Save enabled, `source = "tmpl"`, `obj = "copy"`, copy not flagged as a template | reached |
| c1 feature rules | INV_F2, F4, F8, F9 and the two base rules break; the rest hold (462,152) | INV_F2, F4, F9 and the two base rules break; **INV_F8 holds**; the rest hold (1,125,548; template fixture: 3,531,140, plain TLC, no error) | see findings |

Contract deviations left: **none**. c3 uses `Denied` for privileges and `SaveStep` for the Save As folder. c2
uses `AnswerStep` and `SaveStep` and has no actions of its own. c1 uses `Denied` to make the base Save As the
commit of its dialog flow, `SaveStep` for its ghosts and the legacy reload flag, `EditorReload` for the reload and
`FeatureEditAs` for panel changes.

## Findings

- **c1, INV_F8 (no Save As privilege, no copy):** the B4 break was a model gap (the base Save As could not be
  gated). With the veto it holds over the whole state space.
- **c1 on the template fixture:** before the review fix, INV_F8 broke in 4 steps (create from a template → edit →
  close → choose Save). That was the base defect above (the Save As alias escaped the veto by name), not a product
  question. After the fix the rule holds there too.
- **c2, F3–F5 now hold:** in B4 they broke only through the unhooked base Save and Save As ("default options",
  "stores the editor's definition as is"), which skipped the prompt option. With `SaveStep` every save applies an
  option, so those were contract artifacts. F1 (submitting pre-filled answers with no template shows a result) and
  F2 (Resume after Pause asks the prompts again) still break: requirement questions, as in B4.
- **c1, unchanged:** INV_F4 (base Save As keeps Undo, P11; the sources say it is cleared), INV_F9 (Undo of an
  earlier template edit reverts a later panel change) and INV_F2 (Freeform SQL and Python after Save As) still break,
  as in B4.

## Caveats

- **The ports are not blind.** They were written after the escapes were unsealed, by the author of the base. They
  test the contract, not the method. A future blind backtest needs newly sealed escapes, and the base author has now
  read these three.
- **Reachability, not detection.** The c1 module still has no "Set as Template" checkbox (the B4 FEATURE gap), so no
  rule can break on the BCFR-6266 path; the escape state is now reachable and visible as an arrow to cover.
- **Model bounds the ports changed:** c2's template-chosen child page became part of the answer step, and Save As
  writes only the copy (B4's c2 also allowed Save As over the original). c3's Save As folder dialog became one step.
  c3 keeps B4's bound that Save As starts from the original (now a `Denied` clause).
- **Open in the base:** S45 contradicts RA/template-and-certify.md:104 (does File > Save on a template-created report
  open Save As or overwrite the source?). R1 follows S45; probe P14 still decides it. Whether a new report from a
  template is dirty before its first edit is an Inference.

## Where the material is

Ports, cfgs and runs: the worktree's gitignored `output/qa-formal-spike/2026-11-24/r1/` (`c1/`, `c2/`, `c3/`,
`verify/`). They sit next to the B4 material in the main checkout's `output/qa-formal-spike/2026-11-24/b4/`, but this
session could not write into the main checkout. Copy `r1/` there before removing the worktree.
