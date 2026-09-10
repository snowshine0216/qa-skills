# Handoff — BCIN-9446 blocker rerun

## Goal
Finish the **persistence** tests the operator demanded. The completed run’s 36 blocked units are **invalid** (wrong object bind / never dispatched). Next session must: (1) **Save As** every listed candidate whose Library name ≠ logical fixture name into `Shared Reports/BCIN-9446` under the logical name; (2) **re-run every blocked unit** (and the authoring sibling of each blocked consumption unit). Do **not** skip listed candidates. Do **not** treat `decision: unresolved` as “do not open.”

## Stage status
- Prior run: **invalid / no value** — `output/qa-browser-test/BCIN-9446/runs/strategy-test/` (relocated from `runs/20260910T023603Z-b2889212`). `task.status=completed`, `finalized_at=2026-09-10T09:00:07.073Z`. Keep as evidence only. **Do not `--resume` it as the result.**
- Next: **new** `qa-browser-test` run, same plan, same Library, after Save As materialization.
- Persistence-only scope still applies: Edit with current selections / prompt remain-visible. Save / Save As / overwrite / certify **test family** stays out of scope except the **fixture Save As** in Remaining step 1.
- Plan: `output/qa-plan-orchestrator/BCIN-9446/runs/20260908T071400Z-1897fa7d/qa_plan_final.md`

## Branch + PR
- Checkout: `/Users/xuyin/Documents/Repository/qa-skills` on `main` (`3e6403c0a`). No feature PR for this campaign.
- Grok worktree `2026-09-07-34d2b018` is **gone** from `git worktree list`. Recreate it if the next Grok session binds there (see Next command). **Data root is always the primary checkout `output/`**, never a Grok clone.

## Environment & ports
- Library: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary`
- Project: `B7CA92F04B9FAE8D941C3E9B7E0CD754`
- Credentials: `set -a; source /Users/xuyin/Documents/Repository/qa-skills/.env; set +a`
- Lanes: `QA_BROWSER_LANES=5`, `QA_LANE_1..5` = `ai-admin-1..5`
- **Required:** `ALLOW_FALLBACK=1` so consumption is not blocked when Grok cannot dispatch named `qa-scenario-executor`
- Candidate source of truth (review-only, **not** auto-ingested by the live run):  
  `output/qa-browser-test/BCIN-9446/invalidated-review-20260910T004319Z-395414fb/review/test_objects_manifest.json`
- Live run artifacts (invalid): `output/qa-browser-test/BCIN-9446/runs/strategy-test/`
- Invalid reports (do not cite as the answer):  
  `.../strategy-test/final_report.md`  
  `.../strategy-test/reverification_report.md`

## Done (with evidence)
- [x] Persistence authoring that **did** open listed oids after skip-clone: 06, 07, 09, 10, 12–14, 17–24, 27–33 **pass**; 16 fail (outline expand/collapse); 26 fail (template prompt replaced by first-grid). Evidence: `strategy-test/scenarios/<id>/result.json`.
- [x] Operator rules recorded: skip clone / search or URL / Add to Library — `strategy-test/review/operator-amendment-skip-clone-open-source.txt`. Persistence-only — `review/operator-amendment-persistence-only.txt`.
- [x] Stage 8/8.6 reports written, then the operator **rejected** the 36-block outcome as invalid.

## Remaining (ordered)
- [ ] **1. Save As every name mismatch** (operator 2026-09-10). Open the **candidate** (search candidate name or `goto` oid URL). If Library name ≠ logical fixture name, File > Save As into `Shared Reports/BCIN-9446` with the **logical** name. Create that folder if missing. One-click Save As (`.mstrmojo-SaveAsEditor` `.okButton`). Do **not** File > Save onto the source. Record new oid/open_url per copy.

  | Logical name (Save As target) | Candidate to open | oid / how to find | URL |
  |---|---|---|---|
  | `RPT_NormalObjectPrompt` | `normal report, object prompt` | `3F1269F1174613C42C4853BE491D0F98` | `.../app/B7CA92F04B9FAE8D941C3E9B7E0CD754/3F1269F1174613C42C4853BE491D0F98/` |
  | `RPT_NormalElementPrompt` | `RPT_PromptFilter_001` | search name (manifest `object_id` is a folder path, not an oid) | Shared Reports/BCIN-9123 |
  | `RPT_TemplatePrompt` | `TemplatePrompt2` | `EB7FB10640EEC36251DEC0A47DADC790` | `.../EB7FB10640EEC36251DEC0A47DADC790/` — always Template 2 |
  | `RPT_Static` | `report with Prompt, do not prompt` | `1EF42E34BA4F3E80C4079FADDB99A4A8` | `.../1EF42E34BA4F3E80C4079FADDB99A4A8/` |
  | `RPT_OptionalPrompt` | same physical as Static | same oid | Save As a **second** copy named `RPT_OptionalPrompt` |
  | `RPT_AttrQualPrompt` | `QA-AttrQual-Prompt-Report` | `476F29920A4901D9F078F99C4F7EF855` | `.../476F29920A4901D9F078F99C4F7EF855/` |
  | `RPT_HierarchyAttrPrompt` | `DE332568 - Hierarchy Prompt` | `4A368F5F7A4037A3C66FEB9E7AFA71DD` | `.../4A368F5F7A4037A3C66FEB9E7AFA71DD/` |
  | `RPT_ValuePrompt` | `RPT_ValuePromptDate` | `C017D7E5E344F04AD4DD85A4D660C557` | `.../C017D7E5E344F04AD4DD85A4D660C557/` |
  | `RPT_DisplayForms` | `Revenue per Customer` | `2DA151E14F2F906EBBDC2F8F4546D032` | `.../2DA151E14F2F906EBBDC2F8F4546D032/` |
  | `RPT_AdvancedSort` | `advanced sort` | `FB98AE216C4E7C2620956FAF7FBD5FC1` | `.../FB98AE216C4E7C2620956FAF7FBD5FC1/` |
  | `RPT_Subset` | `subset report` | `CDECB1F1A74CC0DBF66DE1960E0D096C` | `.../CDECB1F1A74CC0DBF66DE1960E0D096C/` |
  | `RPT_Mdx` | `sapQueryReportCreatedFromLibrary` | `6DF2BA5407447DEFEF9E109509E61082` | `.../6DF2BA5407447DEFEF9E109509E61082/` |
  | `RPT_FlatGrid` | `Advanced multi-key grid` | search that name under Shared Reports/BCIN-8337 (manifest id is a path) | |
  | `RPT_WithPageBy` | `With-page-by structure` / `RPT_BCIN8337_WithPageByStructure` | **`260E450A1549C425E656D99543105AB6`** | `.../260E450A1549C425E656D99543105AB6/` |
  | `RPT_Subtotaled` | `subtotal` | `6AEC78726846331E768A9FAEC827AA3B` | `.../6AEC78726846331E768A9FAEC827AA3B/` |
  | `RPT_OutlineCompact` | `normalReportOutlineMode` | `977C11C542DA039CFFC2129C8FD6F0ED` | `.../977C11C542DA039CFFC2129C8FD6F0ED/` |
  | `RPT_Drillable` | `0 -- Lifetime Value Dataset` | `AC995CAB4836031D56A014B13ED06CA4` | `.../AC995CAB4836031D56A014B13ED06CA4` |
  | `RPT_Linked` | `tutorial_linkReportTest-link-to-sql-view` | `AC393B15D949049173C71DBDF7DD8B01` | `.../AC393B15D949049173C71DBDF7DD8B01/` |
  | `DSH_DossierShortcut` | `Dashboard-Dossier modern-grid viz` | search name in BCIN-8337; **9D5155BC… is a folder oid, not the dossier** | |
  | `RPT_SqlView` | `viewFilterWithPrompt-sqlview` | `FC788D110D4535431EA0DC86A11388C2` | `.../FC788D110D4535431EA0DC86A11388C2` |
  | `RPT_SqlViewOverwriteTarget` | `Prompt report for sales-sqlview` | `0E756CFC4E94341213BBF0B23DC9F811` | `.../0E756CFC4E94341213BBF0B23DC9F811/` |
  | `RPT_NotInUserLibrary` | `Test Report - my reports` | `8E4B55D3F54277E6D8884E811515E96F` | `.../8E4B55D3F54277E6D8884E811515E96F/` |

  Names already equal (open as-is, no Save As unless a BCIN-9446 copy is still required): `RPT_MetricQualPrompt` `E5450999…`, `RPT_LevelPrompt` `9D156B05…`, `RPT_NestedPrompt` `CD1249EC…`, `RPT_OverwriteTarget` `A2F84B1B…`.

- [ ] **2. Bind the new copies** into the next run’s seed (`created: true`, `operator_confirmed_reuse` with the **Save As oid**, `folder_path: Shared Reports/BCIN-9446`, `physical_name` = logical name). Executor prompts must search the **logical name** / new oid, never “skip because unresolved.”

- [ ] **3. New qa-browser-test run** (old run is finalized and invalid). Persistence scope + every blocked unit **and** authoring siblings of blocked consumption (consumption is only valid after a fresh authoring pass on the named copy):

  Blocked (36) — must all execute:
  `scenario-01--Library-Report--authoring`, `scenario-02--Library-Report--authoring`, `scenario-02--Library-Report--consumption`, `scenario-03--Library-Report--authoring`, `scenario-03--Library-Report--consumption`, `scenario-04--Library-Report--consumption`, `scenario-05--Library-Report--consumption`, `scenario-06--Library-Report--consumption`, `scenario-07--Library-Report--consumption`, `scenario-08--Library-Report--authoring`, `scenario-10--Library-Report--consumption`, `scenario-11--Library-Report--authoring`, `scenario-11--Library-Report--consumption`, `scenario-12--Library-Report--consumption`, `scenario-13--Library-Report--consumption`, `scenario-14--Library-Report--consumption`, `scenario-15--Library-Report--authoring`, `scenario-15--Library-Report--consumption`, `scenario-16--Library-Report--consumption`, `scenario-17--Library-Report--consumption`, `scenario-18--Library-Report--consumption`, `scenario-19--Library-Report--consumption`, `scenario-20--Library-Report--consumption`, `scenario-21--Library-Report--consumption`, `scenario-22--Library-Report--consumption`, `scenario-23--Library-Report--consumption`, `scenario-24--Library-Report--consumption`, `scenario-25--Library-Report--authoring`, `scenario-25--Library-Report--consumption`, `scenario-27--Library-Report--consumption`, `scenario-28--Library-Report--consumption`, `scenario-29--Library-Report--consumption`, `scenario-30--Library-Report--consumption`, `scenario-31--Library-Report--consumption`, `scenario-32--Library-Report--consumption`, `scenario-33--Library-Report--consumption`

  Authoring siblings to re-run **before** those consumption units (previously pass/fail on the **source**, not the Save As copy): 06, 07, 10, 12, 13, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 27, 28, 29, 30, 31, 32, 33 authoring. 04/05 have no authoring sibling in scope.

- [ ] **4. Dispatch rules:** `ALLOW_FALLBACK=1`. Named `qa-scenario-executor` fails on Grok → `general-purpose` + verbatim task. Forward frozen task **plus** operator override: open the Save As copy (logical name / new oid); Add to Library if needed; no File > Save onto the **source**. After each authoring **pass**, consumption of that scenario must actually run (not sit on `requires_artifact`).
- [ ] **5. Rewrite reports** from the new run only. Do not reuse the invalid 22/2/36 matrix as the answer.

## Deviations
- Live pipeline never ingested `test_objects_manifest.json`. It used `objects_to_create.seed.json` + classifier. Auto-reuse selected 1 object and rejected 29 (`candidate is not a compatible required aggregate entry`).
- `decision: unresolved` was treated as “do not open the candidate.” Operator intent: **use the candidate**; Save As if names differ. Scenario-15 **saw** `RPT_BCIN8337_WithPageByStructure` (`260E450A…`) as first search hit and refused it.
- 01–03 searched logical `RPT_NormalObjectPrompt`, found `normal report, object prompt` / `3F1269F1…`, and refused it (clone-folder text).
- 27 consumption units never dispatched: authoring commits stamped `SCENARIO_DEGRADED` (Grok named-agent fallback) so no `artifact_ready`. That is a start gate, not “object missing.”
- Prior reports (`final_report.md`, `reverification_report.md`) are **not** the campaign result.

## Awaiting human confirmation
- none — operator 2026-09-10: Save As all name mismatches; re-run all blockers; new session, same worktree.

## Gotchas & landmines
- **Never skip a listed candidate.** Search candidate name or goto oid. First-ranked hit with that oid **is** the object.
- Duplicate names: pick the row whose href contains the listed oid (NormalObjectPrompt: `3F1269F1…` not bxu `65C097E7…`).
- Save As is **fixture provisioning**, not the out-of-scope Save-outcomes test family.
- File > Save is two-click (`.okBtn`); Save As is one-click (`.okButton`).
- Add to Library live control: `[data-feature-id=navbar-add-to-library-report]`.
- Seamless Edit: caret `.icon-v-down.edit-nav-arrow` then “Edit with current selections”. Not `navbar-authoring-enter`.
- Do not `--resume` the finalized invalid run expecting it to become the result.
- Data root: `/Users/xuyin/Documents/Repository/qa-skills/output/`. Grok clones are not the data root.
- `DSH_DossierShortcut` candidate `object_id` in the review manifest is a **folder** oid; search the candidate **name**.
- `RPT_Static` and `RPT_OptionalPrompt` share one physical source; Save As **twice** (two logical names).
- Secrets stay in `.env`. No Teams/Feishu/GitHub issue filing unless asked.

## Next command to run
Recreate the Grok worktree if the next session cwd is missing, then start from the primary checkout (data root):

```bash
# If this path is missing, recreate the worktree (optional; data still lives under the primary checkout):
# git -C /Users/xuyin/Documents/Repository/qa-skills worktree add \
#   /Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-07-34d2b018 HEAD

cd /Users/xuyin/Documents/Repository/qa-skills
set -a; source .env; set +a
export ALLOW_FALLBACK=1
export QA_BROWSER_LANES=5

# Continue from this handoff: Save As name-mismatched candidates into
# Shared Reports/BCIN-9446 under the logical fixture name, bind new oids,
# then start a NEW qa-browser-test run for the blocked units + authoring siblings.
# Do not --resume 20260910T023603Z-b2889212 / runs/strategy-test as the result.

echo "Handoff: docs/handoffs/2026-09-10-bcin-9446-blocker-rerun.md"
```
