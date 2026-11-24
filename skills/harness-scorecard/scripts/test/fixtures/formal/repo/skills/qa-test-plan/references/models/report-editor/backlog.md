# Report-editor base backlog

What the `report-editor` base does not settle yet: base gaps, escapes the base cannot reach, probe drift, open
constants and open questions. Feature runs add rows; a reviewed base pull request closes them. The loop, the kinds
and who may edit what: [behavior-model.md, "The base backlog"](../../behavior-model.md#the-base-backlog). Checked by
`node skills/qa-test-plan/scripts/check-base-registry.mjs`.

Rules: `BG-n` ids are never reused. Kind is `base-gap`, `unreachable-escape`, `probe-drift`, `open-constant` or
`open-question`. Status is `open` or `closed: #<PR> <YYYY-MM-DD>`. A plan folder adds open rows only; it never edits
a closed row. Write a literal pipe in a cell as `\|`.

| ID | Opened | Kind | Item | Source | Status |
|---|---|---|---|---|---|
| BG-1 | 2026-11-24 | open-constant | `CarriedIsUnsaved`: do consumption sort and page-by changes carried into the editor by Edit count as unsaved? A CONSTANT; P2 could not apply a consumption view filter, so no probe settled it | [probes.md](probes.md) ("Probes not run yet", last paragraph); `ReportWorkingInstance.tla` CONSTANTS | open |
| BG-2 | 2026-11-24 | open-constant | `AddClearsUndo`: adds never arm Undo (P10), but does an add also clear an armed history? A CONSTANT | [probes.md](probes.md) (P10; "Probes not run yet", last paragraph); `ReportWorkingInstance.tla` CONSTANTS | open |
| BG-3 | 2026-11-24 | open-question | Probe P8 (S34) never run: does Resume apply a report-filter qualification added while paused, does the grid change before Apply when live, and the Undo state after each. Not modeled yet | [probes.md](probes.md) ("Probes not run yet", P8) | open |
| BG-4 | 2026-11-24 | open-question | Probe P13 (S44) never run: does report consumption offer any Save, Save As or Duplicate entry, and where does Duplicate save? Not modeled yet | [probes.md](probes.md) ("Probes not run yet", P13) | open |
| BG-5 | 2026-11-24 | open-question | Probe P14 (S45) never run: on a report created from a template, does File > Save open a Save As dialog or overwrite the template object? It decides BG-9 | [probes.md](probes.md) ("Probes not run yet", P14); `YouCreateAReportFromATemplate` | open |
| BG-6 | 2026-11-24 | open-question | Probe P16 (S55) never run: do an editor view filter and a non-default page-by selection persist through Save, and does a consumption-side sort or view filter persist with no save? Not modeled yet | [probes.md](probes.md) ("Probes not run yet", P16) | open |
| BG-7 | 2026-11-24 | open-question | Probe P19 (S66) never run: after a session timeout with an unsaved edit at `/edit`, does the restored editor show the edit or the saved definition, and is it paused? Not modeled yet | [probes.md](probes.md) ("Probes not run yet", P19) | open |
| BG-8 | 2026-11-24 | open-question | Probe P21 (S73) never run: does cancelling a running execution stop it, what does the grid show, and does the editor return to paused? Not modeled yet | [probes.md](probes.md) ("Probes not run yet", P21) | open |
| BG-9 | 2026-11-24 | open-question | S45 contradicts RA/template-and-certify.md:104: does File > Save on a template-created report open Save As or overwrite the source? R1 follows S45; probe P14 (BG-5) decides it | [r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md) ("Caveats", "Open in the base") | open |
| BG-10 | 2026-11-24 | open-question | `INV_ASK` breaks on the base: Resume alone marks the report dirty, so Close asks to save with no edit (P6). Observed product behavior; is it intended? | [report.md](report.md); [probes.md](probes.md) (P6); [r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md) ("Verification") | open |
| BG-11 | 2026-11-24 | open-question | `INV_NOLOSS` breaks on the base: browser Back, reload or closing the tab drops unsaved edits with no prompt (P20). Observed product behavior; is it intended? | [report.md](report.md); [probes.md](probes.md) (P20); [r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md) ("Verification") | open |
| BG-12 | 2026-11-24 | probe-drift | The Library build the probes ran on was not recorded (the UI shows no version and `/api/status` returns none), so the drift check cannot compare builds. Record it (About dialog, release notes or the deployment record) at the next probe rerun; `registry.json` `build.build` is `null` until then | [README.md](README.md) ("Build stamp"); [registry.json](../registry.json) | open |
| BG-13 | 2026-11-24 | base-gap | Models grow large (c2: 23 million states): the coverage check must read the TLC state graph, not only the 500-state chart. The one B4 base-contract gap R1 left open; R3 closed it with `check-model-coverage.mjs` | [b4-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/b4-results.md) ("Base-contract gaps"); [r1-results.md](../../../../../docs/plans/2026-11-24-formal-coverage-base-model/r1-results.md) | closed: #1259 2026-11-24 |
| BG-14 | 2026-11-24 | open-question | Inference, no source: is a report created from a template dirty before its first edit? The base assumes a choice no probe or catalog row settles | [handoff 2026-11-24](../../../../../docs/handoffs/2026-11-24-formal-coverage-base-model.md) ("Open questions", From R1) | open |
| BG-15 | 2026-11-24 | open-question | Inference, no source: what does a session timeout do to a report that was never saved (no save target)? P19 (BG-7) covers a saved report only | [handoff 2026-11-24](../../../../../docs/handoffs/2026-11-24-formal-coverage-base-model.md) ("Open questions", From R1) | open |
| BG-16 | 2026-11-24 | base-gap | Thresholds: the base has no threshold objects, so "Remove from report" on a metric a threshold uses cannot be modeled | BCIN-6386-formal `model/coverage.md` (Results) | open |

The other three B4 base-contract gaps (the feature veto, template objects with a source binding, the save and
answer hooks) were closed by R1 in the same pull request and predate this backlog.
