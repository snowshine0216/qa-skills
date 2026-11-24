# B4 blind backtest results, 2026-11-24

Rule fixed before any result: PASS if the composed model (base + a blind feature module) reaches the escape path for
at least 2 of the 3 sealed candidates. The alternate is a bonus and does not count.

## How it ran

1. **B0:** a selector subagent sealed 3 escaped defects in `output/qa-formal-spike/sealed/escapes.json` (SHA-256
   `abf220e0…557f`). The base author never read the file.
2. **Contamination audit:** a sealed-side subagent compared `sources.md`, `probes.md` and the base model with
   the sealed candidates. All three candidates and the alternate came out **clean**.
3. **Blind sources:** the same subagent prepared each candidate's feature sources with nothing dated on or after
   the escape and nothing that mentions it.
4. **Blind modeling:** three fresh subagents each wrote a feature module on the base. They saw only their own
   sources, the base and the B3 example.
5. **Judge:** a subagent mapped each escape's repro steps to model actions. It added only probe invariants (no
   action, guard or constant changed) and ran TLC.

Raw material (Jira excerpts, the blind models, the judge's runs) stays in the main checkout's gitignored
`output/qa-formal-spike/2026-11-24/b4/`.

## Result: PASS (2 of 3), plus the bonus alternate

| Candidate | Escape → feature | Verdict | Why |
|---|---|---|---|
| 1 | BCFR-6266 → BCIN-8324 (Save As) | FAIL | **BASE gap:** no create-from-template open and no template object. The instance's source binding and the editor's save target are the same variable (`obj`), so "the instance stays bound to its template after Save As" cannot be expressed. **FEATURE gap:** the blind module left out the Set as Template flag. |
| 2 | BCFR-6781 → BCFR-6240 (template object prompt) | PASS | Reached in 4 steps: editor URL → Resume (prompt) → choose a template → answer, with Save enabled after a template edit. |
| 3 | BCIN-9432 → BCIN-150 (derived metric, Cloud Reporter) | PASS (abstract) | Reached in 4 steps: open → Edit → insert derived metric → OK, with removing a template object enabled. |
| alt | BCFR-6287 → BCIN-8324 | PASS (bonus) | Reached in 5 steps: editor → Save As → Save As over the existing name → confirm overwrite. |

## What the result does and does not show

- **Reachability, not detection.** None of the three blind modules has a rule that breaks on its own escape path.
  The base makes the escape states *reachable* and therefore visible as base × feature arrows to cover. Rules alone
  did not flag them.
- **Both passes rest on abstraction.** The base treats every template edit as one generic action, and template
  objects are not told apart.
- **The blind models found real requirement questions**, which is the plan-time value ADR 0056 already recognised:
  - c1: the sources contradict each other on whether Freeform SQL and Python reports stay executed after Save As;
    the sources and the build disagree on whether Save As clears Undo; closing after a panel-only change asks nothing.
  - c2: the sources make "Keep/Discard saves drop template edits" a requirement, which would make the escape's
    second symptom correct behavior.
  - c3: the sources contradict each other on whether a Cloud Reporter can overwrite a Public Objects report.

## Base-contract gaps the blind modelers hit

Fixed in R1 (except the coverage check, which is R3): see [r1-results.md](r1-results.md).

| Gap | Hit by | Fix |
|---|---|---|
| A feature cannot veto a base action (privileges on Edit, Save, Save As) | c1, c3 | A base guard hook, for example `ext.deny` (the set of base actions the feature forbids in the current state) |
| No template objects, no create-from-template open, no source binding separate from the save target | c1 | Add an object property for template, a create-from-template open, and a `source` variable apart from `obj` |
| Prompt answers and save options (Static / Keep / Discard) bypass FeatureEdit | c2 | Hooks so a feature can shape what answering, Save and Save As persist |
| Models grow large (c2: 23 million states) | c2 | A coverage check that reads the TLC state graph, not only the 500-state chart |
