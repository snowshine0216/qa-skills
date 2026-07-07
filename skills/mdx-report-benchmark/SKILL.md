---
name: mdx-report-benchmark
description: >
  Benchmarks LLM browser agents against a standardized MDX report creation flow in
  MicroStrategy Library — log in, select a project, create a report from SAPBW MDX Source
  (AV_TUTO › Query_CharacteristicValue_Mandatory), place Years hierarchy and Region
  hierarchy on Rows and Cost on Columns, answer the mandatory element-list prompt with
  South, and save. Use when the user wants to run the MDX report creation benchmark,
  mentions mdx-report-benchmark, or asks to create the SAPBW
  Query_CharacteristicValue_Mandatory tutorial report.
command: echo "agent-driven benchmark — follow the workflow below"
---

## Parameters

| Parameter | Default | Notes |
|---|---|---|
| `report_name` | (required) | Save-as name, e.g. `minimax-1` |
| `user` / `password` | `mstr1` / `123456` | Use `bxu` with **empty** password for alt user |
| `env_url` | `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/` | Overridable |
| `rows` | Years hierarchy + Region under Region hierarchy | Order matters |
| `columns` | Cost | |
| `prompt_answer` | `South` | Mandatory element-list answer |
| `save_folder` | My Report folder | |

Record `T0` before Step 1. Record `T_end` after Step 10.

## Workflow

**1. Navigate.** Open `<env_url>`. Verify: Library home loads.

**2. Log in.** Fill user/password; submit. Verify: project list visible, no login error.

**3. Select project.** Click `MicroStrategy Tutorial Project`. Verify: project context set.

**4. Open New Report dialog — MDX Sources tab.** Create New → Report → (flyout) Report.
Dialog `.ant-modal.mstrd-dossier-creator-wrapper` opens. Click the `MDX Sources` tab.
Verify: MDX source tree visible.

**5. Select MDX cube and create.** Expand SAPBW → AV_TUTO →
select `Query_CharacteristicValue_Mandatory`. Click **Create**.
Verify: report editor open (`div.mstr-report-editor`, URL contains `/edit`).

**6. Place Years on Rows.** In ALL OBJECTS panel, find `Years` hierarchy.
Right-click → Add to Rows. Verify: Years in Rows zone.

**7. Place Region on Rows.** Find `Region` under Region hierarchy.
Right-click → Add to Rows. Verify: Region alongside Years in Rows zone.

**8. Place Cost on Columns.** Find `Cost`. Right-click → Add to Columns.
Verify: Cost in Columns zone.

**9. Answer mandatory prompt.** Prompt panel appears. Locate `South` in Available list
(`div.mstrListBlockItem`). Click it → click Add (`span.mstrBGIcon_tbAdd`) →
click Apply (`div.mstrPromptEditorButtonRun`). Verify: report grid renders with data.

**10. Save.** Click Save (`button.save-btn`). In Save As dialog (`div.mstr-save-as-dialog`),
enter `<report_name>` in `input[name="reportName"]`; navigate to `<save_folder>`; click Save.
Verify: dialog closes; title shows `<report_name>`; no error toast.

Screenshot final state → `output/mdx-report-benchmark/<report_name>/final.png`.

## Results block

```
Step 1  Navigate    PASS/FAIL   Step 6  Years row   PASS/FAIL
Step 2  Login       PASS/FAIL   Step 7  Region row  PASS/FAIL
Step 3  Project     PASS/FAIL   Step 8  Cost col    PASS/FAIL
Step 4  Dialog      PASS/FAIL   Step 9  Prompt      PASS/FAIL
Step 5  MDX cube    PASS/FAIL   Step 10 Save        PASS/FAIL
Duration: <N>s   Screenshot: output/mdx-report-benchmark/<report_name>/final.png
```

## Known UI landmarks (verified in domain skills)

| Element | Selector | Source file |
|---|---|---|
| New Report dialog | `.ant-modal.mstrd-dossier-creator-wrapper` | report-authoring.md |
| Dialog tabs | `.ant-tabs-tab` (MDX Sources = 3rd) | report-authoring.md |
| Project dropdown | `.ant-select.project-selector` | report-authoring.md |
| Report editor | `div.mstr-report-editor` | report-editor.md |
| ALL OBJECTS panel | `.mstr-object-browser-container.project-object-browser` | report-editor.md |
| Save button | `button.save-btn` / `button.mstr-save-btn` | report-editor.md |
| Save As dialog | `div.mstr-save-as-dialog` | report-editor.md |
| Report name input | `input[name="reportName"]` | report-editor.md |
| Prompt available item | `div.mstrListBlockItem` | prompt-answering-ui.md |
| Prompt Add button | `span.mstrBGIcon_tbAdd` | prompt-answering-ui.md |
| Prompt Apply button | `div.mstrPromptEditorButtonRun` | prompt-answering-ui.md |

MDX Sources inner tree selectors (SAPBW/AV_TUTO cube picker) are **not confirmed** —
discover at runtime and capture in `skills/strategy-test/drafts/inbox.md`.

> Browser flow cannot be executed from this authoring context — not live-tested.
