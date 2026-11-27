# T36: backfill dry run on the primary checkout (2026-11-27)

Checkpoint G input. **Nothing has been written** to the primary checkout's `output/`. The real run waits for the owner's approval of this report.

## Run

- Code: branch `claude/task-metrics-phase8` at `6606d1ec0` (T35).
- Command, from the worktree, with no `QA_SKILLS_MAIN_ROOT` (main root resolved to the primary checkout):
  `node skills/harness-scorecard/scripts/backfill-task-metrics.mjs --t0 docs/2026-11-26-pipeline-scope/evidence/metrics/t0-status-before.json` → exit 0.
- Ledger: `output/harness-scorecard/ledger.sqlite`, read-only (`DatabaseSync` `readOnly`); newest row written `2026-11-27T03:55:25.465Z`.
- **Nothing written, checked:** a `stat` listing (path, size, mtime) of every file under `output/{qa-test-plan,qa-test-run,qa-wdio-author,qa-wdio-fix-jobs,defect-verify,qa-formal,harness-scorecard}`, 72,417 files, hashed before and after: identical (`32d2932e…`).
- The same run on a full sandbox copy (40,083 files, content-hashed before and after: identical) gave a byte-identical report.

## Per skill, next to T0

| Skill | Records | = scorecard today (current ledger) | T0 (2026-11-26) | Why they differ |
|---|---|---|---|---|
| qa-test-plan | 41.7217 (ledger 30.0952 + transcript 11.6265) | 41.7217, diff 0 | per-run:plan 23.7927 | T0's per-run figure left BCIN-6386-formal (11.6265) out as `pending`; BCIN-10750 (6.3024) reached the ledger on 2026-11-27, after T0. 23.7927 + 11.6265 + 6.3024 = 41.7217. |
| qa-test-run | 370.2254 | 370.2254, diff 0 | per-run:run 370.2254 | — |
| qa-wdio-author | 131.2089 | 131.2089, diff 0 | per-run:author 131.2089 | — (96.7573 of it is one `shared_session` record over 2 runs) |
| plan + run + author | 543.1560 | — | cost.total:new-feature-test 536.8535 | diff 6.3024 = BCIN-10750, written after T0 (warn `T0_DIFFERS`) |
| qa-wdio-fix-jobs | 84.3786 | 84.3786, diff 0 | cost.total:automation-fix 84.3786; per-run:fixdirect 0 (`NO_ELIGIBLE_SESSIONS`) | — |
| defect-verify | 52.5570 | 52.5570, diff 0 | unavailable (`NO_TASK_METRICS`) | defect-verify is adopted and had no records; the backfill gives it 4.0356 (BCIN-10936) + 3 `shared_session` records (35.1126, 6.9562, 6.4526) + 1 Codex run (unavailable) |

Not in any record, as today's scorecard does not count them either:
- **Rest of session** (usage outside every run window): plan 14.9670, fix-jobs 34.7870, defect-verify 14.7083 (64.46 total).
- **Reported − priced** (runtime-reported session total minus the priced transcript total): plan 2.4166, fix-jobs 5.6096, defect-verify 0.3315.

## What would be written: 25 records

- qa-test-plan 4: BCIN-6386-formal r1 (transcript, 11.6265, priced by the skill's own writer: the Checkpoint D record); BCIN-10750 r1 (ledger run-cost trace, 6.3024, see the fallback below); BCIN-6386 and BCVE-11350 synthetic r1 (no closed owner-review; whole-session ledger amounts 20.1571 and 3.6357, one `(not recorded)` step).
- qa-test-run 3, qa-wdio-author 3 (two of them link the shared author session with a usd-0 attempt), qa-wdio-fix-jobs 7 (three Codex runs unavailable), defect-verify 2 (BCIN-10936 with its cost-report steps; the Codex BCFR-6572 run unavailable).
- `shared_session` 6: 3 defect-verify batches, 1 author, 1 fix-jobs group, 1 Codex fix-jobs session (unavailable, tokens kept).
- The 15 verdictless defect-verify batch runs get no run record; their cost is in the 3 defect-verify `shared_session` records.
- No folder holds a live record today, so nothing is skipped as `LIVE_RECORD`.

## Checks

- warn `TRANSCRIPT_FALLBACK` qa-test-plan/BCIN-10750: the skill's own record prices round 1 at 6.2119, because the round ends at the owner-review close (08:40:30) while the stamp and the ledger window run to 08:40:37. The backfill uses the ledger's traced run-cost (6.3024) so no total is lost.
- warn `T0_DIFFERS` cost.total:new-feature-test 6.3024 (BCIN-10750, see above).
- No abort, no problem.

## Real-run rehearsal on the sandbox copy

`--write` on the sandbox (`QA_SKILLS_MAIN_ROOT` = a scratch copy, never the primary): 25 records written, all 25 pass `validateTaskMetrics`, totals per skill equal the table above. A second `--write`: 0 written, no `versions/` file.

## Decisions for the owner (from [design-backfill.md](../../design-backfill.md))

1. Rest of session and reported − priced go into no record (records equal today's scorecard, not the whole-session sums).
2. A transcript run more than $0.01 from its ledger split falls back to the ledger (BCIN-10750).
3. A run paid by a shared record gets a usd-0 `backfill` link attempt.
4. qa-wdio-fix-jobs keeps only the last round's record per folder.
5. The 15 verdictless defect-verify batch runs get no run record.
6. Backfilled records carry `harness_version: "unknown"`.
7. Plan folders with no closed owner-review get a synthetic r1 (minutes 0, gate clock null, `context.synthetic_round: 1`).
8. A `shared_session` record lives in its first run folder by path.
9. T0 differences warn; the current-ledger reconciliation is the gate.

## Generated report (verbatim)

# Task-metrics backfill — dry run (nothing written)

Outcome: ok · skills: qa-test-plan, qa-test-run, qa-wdio-author, qa-wdio-fix-jobs, defect-verify · written: 0

## Reconciliation

| Skill | Ledger records | Ledger reference | Ledger diff | Transcript records | Transcript reference | Transcript diff | Records only | Rest of session (excluded) | Reported − priced | T0 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| qa-test-plan | 30.0952 | 30.0952 | -0.000000 | 11.6265 | 11.6265 | 0.000000 | 0.0000 | 14.9670 | 2.4166 | 23.7927 (cost.per-run:plan, partial: SOURCE_PARTIAL:qa-test-plan, QUARANTINED:1) |
| qa-test-run | 370.2254 | 370.2254 | 0.000000 | 0.0000 | 0.0000 | 0.000000 | 0.0000 | 0.0000 | 0.0000 | 370.2254 (cost.per-run:run, ok) |
| qa-wdio-author | 131.2089 | 131.2089 | -0.000000 | 0.0000 | 0.0000 | 0.000000 | 0.0000 | 0.0000 | 0.0000 | 131.2089 (cost.per-run:author, ok) |
| qa-wdio-fix-jobs | 84.3786 | 84.3786 | 0.000000 | 0.0000 | 0.0000 | 0.000000 | 0.0000 | 34.7870 | 5.6096 | 0.0000 (cost.per-run:fixdirect, unavailable: NO_ELIGIBLE_SESSIONS) |
| defect-verify | 52.5570 | 52.5570 | 0.000000 | 0.0000 | 0.0000 | 0.000000 | 0.0000 | 14.7083 | 0.3315 | — (cost.per-run:verify, unavailable: NO_TASK_METRICS) |

- cost.total:new-feature-test (qa-test-plan + qa-test-run + qa-wdio-author): records 543.1560, T0 536.8535, diff 6.302435, differs
- cost.total:automation-fix (qa-wdio-fix-jobs): records 84.3786, T0 84.3786, diff 0.000000, ok
T0 snapshot (asOf 2026-11-26) predates ledger rows of 1 session(s) written later: claude:c82e8af7-017c-443d-8c43-5fce7e2959a5

## Checks

- warn TRANSCRIPT_FALLBACK qa-test-plan/BCIN-10750: transcript 6.2119, ledger 6.3024 → ledger source (transcript records differ from the ledger split by -0.090524 (> 0.01))
- warn T0_DIFFERS cost.total:new-feature-test: 6.302435

## Runs

| Skill | Run | Source | USD | Records to write | Skipped | Problems |
| --- | --- | --- | --- | --- | --- | --- |
| defect-verify | defect-verify/BCED-8036/20261118T0604Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCFR-6572/20261125T0240Z-codex | unavailable | — | BCFR-6572 → defect-verify/BCFR-6572/20261125T0240Z-codex/metrics/BCFR-6572.json | — | — |
| defect-verify | defect-verify/BCIN-10864/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCIN-10865/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCIN-10866/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCIN-10875/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCIN-10887/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCIN-10936/20261124T0101Z-claude | run-cost | 4.0356 | BCIN-10936 → defect-verify/BCIN-10936/20261124T0101Z-claude/metrics/BCIN-10936.json | — | — |
| defect-verify | defect-verify/BCVE-11686/20261118T0604Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11754/20261121T0230Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11755/20261121T0227Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11756/20261119T0107Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11757/20261121T0230Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11760/20261121T0229Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11761/20261121T0229Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11800/20261121T0227Z-claude | shared | — | — | — | — |
| defect-verify | defect-verify/BCVE-11817/20261121T0228Z-claude | shared | — | — | — | — |
| qa-test-plan | qa-test-plan/BCIN-10750 | run-cost | 6.3024 | plan_round:BCIN-10750:r1 → qa-test-plan/BCIN-10750/metrics/plan_round_BCIN-10750_r1-414b7fd6.json | — | — |
| qa-test-plan | qa-test-plan/BCIN-6386 | session | 20.1571 | plan_round:BCIN-6386:r1 → qa-test-plan/BCIN-6386/metrics/plan_round_BCIN-6386_r1-b9072930.json | — | — |
| qa-test-plan | qa-test-plan/BCIN-6386-formal | transcript | 11.6265 | plan_round:BCIN-6386-formal:r1 → qa-test-plan/BCIN-6386-formal/metrics/plan_round_BCIN-6386-formal_r1-0a4e8137.json | — | — |
| qa-test-plan | qa-test-plan/BCVE-11350 | session | 3.6357 | plan_round:BCVE-11350:r1 → qa-test-plan/BCVE-11350/metrics/plan_round_BCVE-11350_r1-aa025c26.json | — | — |
| qa-test-run | qa-test-run/BCIN-6386/runs/20261117-1439 | session | 99.1259 | test_run:20261117-1439 → qa-test-run/BCIN-6386/runs/20261117-1439/metrics/test_run_20261117-1439-63d8815e.json | — | — |
| qa-test-run | qa-test-run/BCIN-6386/runs/20261118-0952 | session | 80.2463 | test_run:20261118-0952 → qa-test-run/BCIN-6386/runs/20261118-0952/metrics/test_run_20261118-0952-90244035.json | — | — |
| qa-test-run | qa-test-run/BCVE-11350/runs/20261118-1132 | session | 190.8532 | test_run:20261118-1132 → qa-test-run/BCVE-11350/runs/20261118-1132/metrics/test_run_20261118-1132-1f1385b9.json | — | — |
| qa-wdio-author | qa-wdio-author/BCIN-6386/runs/20261119T014955Z-3841e9d0 | session | 34.4516 | wdio_author:20261119T014955Z-3841e9d0 → qa-wdio-author/BCIN-6386/runs/20261119T014955Z-3841e9d0/metrics/wdio_author_20261119T014955Z-3841e9d0-bf6034e6.json | — | — |
| qa-wdio-author | qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d | shared | 0.0000 | wdio_author:20261121T073710Z-364a3d9d → qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d/metrics/wdio_author_20261121T073710Z-364a3d9d-49dbccf7.json | — | — |
| qa-wdio-author | qa-wdio-author/BCVE-11350/runs/20261123T054629Z-975db39f | shared | 0.0000 | wdio_author:20261123T054629Z-975db39f → qa-wdio-author/BCVE-11350/runs/20261123T054629Z-975db39f/metrics/wdio_author_20261123T054629Z-975db39f-aeb01cb0.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/20261125-web-dossier | unavailable | — | wdio_fix:20261125-web-dossier:5d23ac7d → qa-wdio-fix-jobs/20261125-web-dossier/metrics/wdio_fix_20261125-web-dossier_5d23ac7d-af315265.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/20261125-web-dossier-followup | unavailable | — | wdio_fix:20261125-web-dossier-followup:ae57be32 → qa-wdio-fix-jobs/20261125-web-dossier-followup/metrics/wdio_fix_20261125-web-dossier-followup_ae57be32-6a3fb286.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/ColorThemeDark_WDIO | session | 0.0000 | wdio_fix:ColorThemeDark_WDIO:925c13e7 → qa-wdio-fix-jobs/ColorThemeDark_WDIO/metrics/wdio_fix_ColorThemeDark_WDIO_925c13e7-68be335b.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/QAC-569-library-wdio-ship | unavailable | — | wdio_fix:QAC-569-library-wdio-ship:dfdb6c27 → qa-wdio-fix-jobs/QAC-569-library-wdio-ship/metrics/wdio_fix_QAC-569-library-wdio-ship_dfdb6c27-ff1c501b.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/ReportEditor-20261116 | shared | 11.4399 | wdio_fix:ReportEditor-20261116:a265901d → qa-wdio-fix-jobs/ReportEditor-20261116/metrics/wdio_fix_ReportEditor-20261116_a265901d-133caab0.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/ReportEditor-20261116-slice2 | shared | 0.0000 | wdio_fix:ReportEditor-20261116-slice2:10228688 → qa-wdio-fix-jobs/ReportEditor-20261116-slice2/metrics/wdio_fix_ReportEditor-20261116-slice2_10228688-c09792fd.json | — | — |
| qa-wdio-fix-jobs | qa-wdio-fix-jobs/Snapshots_Blade | session | 32.1493 | wdio_fix:Snapshots_Blade:664e8f9b → qa-wdio-fix-jobs/Snapshots_Blade/metrics/wdio_fix_Snapshots_Blade_664e8f9b-38d15616.json | — | — |

## Shared sessions

| Task id | Skill | USD | Host | Runs | Status |
| --- | --- | --- | --- | --- | --- |
| shared_session:claude:df5ecbea-891b-4a95-92aa-fa05293e1a18 | defect-verify | 6.9562 | defect-verify/BCED-8036/20261118T0604Z-claude | defect-verify/BCED-8036/20261118T0604Z-claude; defect-verify/BCVE-11686/20261118T0604Z-claude | write |
| shared_session:claude:6c048265-d362-4aff-b085-b95bcbbd1ad6 | defect-verify | 6.4526 | defect-verify/BCIN-10864/20261119T0107Z-claude | defect-verify/BCIN-10864/20261119T0107Z-claude; defect-verify/BCIN-10865/20261119T0107Z-claude; defect-verify/BCIN-10866/20261119T0107Z-claude; defect-verify/BCIN-10875/20261119T0107Z-claude; defect-verify/BCIN-10887/20261119T0107Z-claude; defect-verify/BCVE-11756/20261119T0107Z-claude | write |
| shared_session:claude:554c3eab-3df1-4cd9-85ac-1e8f2aee5a46 | defect-verify | 35.1126 | defect-verify/BCVE-11754/20261121T0230Z-claude | defect-verify/BCVE-11754/20261121T0230Z-claude; defect-verify/BCVE-11755/20261121T0227Z-claude; defect-verify/BCVE-11757/20261121T0230Z-claude; defect-verify/BCVE-11760/20261121T0229Z-claude; defect-verify/BCVE-11761/20261121T0229Z-claude; defect-verify/BCVE-11800/20261121T0227Z-claude; defect-verify/BCVE-11817/20261121T0228Z-claude | write |
| shared_session:claude:af0b4ce5-dfb6-4c84-af4f-da80172f7a8a | qa-wdio-author | 96.7573 | qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d | qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d; qa-wdio-author/BCVE-11350/runs/20261123T054629Z-975db39f | write |
| shared_session:codex:01a210ab-5f30-7d10-8511-62ed342b06fb | qa-wdio-fix-jobs | — | qa-wdio-fix-jobs/20261125-web-dossier | qa-wdio-fix-jobs/20261125-web-dossier; qa-wdio-fix-jobs/20261125-web-dossier-followup; qa-wdio-fix-jobs/QAC-569-library-wdio-ship | write |
| shared_session:claude:efd55abd-b818-4189-a674-4603d38ccca1 | qa-wdio-fix-jobs | 40.7894 | qa-wdio-fix-jobs/ReportEditor-20261116 | qa-wdio-fix-jobs/ReportEditor-20261116; qa-wdio-fix-jobs/ReportEditor-20261116-slice2 | write |

## Problems

- none

## Never costed

Unstamped run folders (never costed, never touched): qa-test-plan/BCIN-10482; qa-test-plan/BCIN-1140; qa-test-plan/BCIN-1140-android; qa-test-plan/BCIN-1140-authoring; qa-test-plan/BCIN-1140-ios; qa-test-plan/BCIN-1140-web; qa-test-plan/BCIN-152; qa-test-plan/BCIN-9416; qa-test-plan/PILOT-1106; qa-test-plan/blind-BCIN-9416-20261020; qa-test-plan/models; qa-wdio-fix-jobs/20261028-afternoon; qa-wdio-fix-jobs/20261105-afternoon; qa-wdio-fix-jobs/Alert_CreateAlert; qa-wdio-fix-jobs/LibraryHomePage_WDIO; qa-wdio-fix-jobs/LibraryHomePage_WDIO-TC83617-20261028; qa-wdio-fix-jobs/LibraryHome_FolderLevelSharing-20261027; qa-wdio-fix-jobs/LibraryWeb_CustomAppNotification_Pipeline; qa-wdio-fix-jobs/LibraryWeb_CustomApp_CustomizedEmail_Pipeline-20261016; qa-wdio-fix-jobs/LibraryWeb_CustomApp_GranularControl_Pipeline; qa-wdio-fix-jobs/LibraryWeb_CustomApp_GranularControl_Pipeline-20261020; qa-wdio-fix-jobs/LibraryWeb_CustomApp_PinPanel_Pipeline; qa-wdio-fix-jobs/LibraryWeb_CustomApp_Pipeline; qa-wdio-fix-jobs/LibraryWeb_Report_CancelExecution-20261028; qa-wdio-fix-jobs/LibraryWeb_Report_Execution; qa-wdio-fix-jobs/LibraryWeb_Report_GridViewContextMenu; qa-wdio-fix-jobs/LibraryWeb_Report_GridViewContextMenu-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_MDXReport; qa-wdio-fix-jobs/LibraryWeb_Report_MDXReport-20261020; qa-wdio-fix-jobs/LibraryWeb_Report_MDXReport-20261026; qa-wdio-fix-jobs/LibraryWeb_Report_Menubar; qa-wdio-fix-jobs/LibraryWeb_Report_ObjectsPanel; qa-wdio-fix-jobs/LibraryWeb_Report_ObjectsPanel-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_PageBy; qa-wdio-fix-jobs/LibraryWeb_Report_PageBy-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_Prompt; qa-wdio-fix-jobs/LibraryWeb_Report_ReportFilter_Transitions; qa-wdio-fix-jobs/LibraryWeb_Report_SearchShortcuts-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_SearchShortcuts-20261026; qa-wdio-fix-jobs/LibraryWeb_Report_SearchShortcuts-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_ShortcutMetrics; qa-wdio-fix-jobs/LibraryWeb_Report_Sort; qa-wdio-fix-jobs/LibraryWeb_Report_Sort-20261023; qa-wdio-fix-jobs/LibraryWeb_Report_Sort-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_Sort-20261028; qa-wdio-fix-jobs/LibraryWeb_Report_SqlView-20261028; qa-wdio-fix-jobs/LibraryWeb_Report_Subset; qa-wdio-fix-jobs/LibraryWeb_Report_SubsetReportsFunc; qa-wdio-fix-jobs/LibraryWeb_Report_SubsetReportsFunc-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_Template; qa-wdio-fix-jobs/LibraryWeb_Report_Template-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_Template-20261026; qa-wdio-fix-jobs/LibraryWeb_Report_Template-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_Template-20261028; qa-wdio-fix-jobs/LibraryWeb_Report_Threshold; qa-wdio-fix-jobs/LibraryWeb_Report_Threshold-20261023; qa-wdio-fix-jobs/LibraryWeb_Report_Threshold-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261020; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261021; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261023; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261026; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_UICheck-7840-20261027; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo-20261019; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo-20261021; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo-20261023; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo-20261023-23; qa-wdio-fix-jobs/LibraryWeb_Report_UndoRedo-20261028; qa-wdio-fix-jobs/LibraryWeb_Subscription_MultiJob; qa-wdio-fix-jobs/Library_web_report_SaveStandaloneFilter; qa-wdio-fix-jobs/Library_web_report_SeamlessEditing; qa-wdio-fix-jobs/PR-24921; qa-wdio-fix-jobs/Recent_WDIO; qa-wdio-fix-jobs/ReportEditor_edit_design_mode; qa-wdio-fix-jobs/ReportEditor_undoredo_rerun; qa-wdio-fix-jobs/ReportEditor_undoredo_stage2; qa-wdio-fix-jobs/ReportEditor_undoredo_tqmsuser; qa-wdio-fix-jobs/Reset_WDIO-20261019pm; qa-wdio-fix-jobs/Snapshot-TC99182_06-TC99187_06-20261027; qa-wdio-fix-jobs/Snapshot_E2E; qa-wdio-fix-jobs/Snapshot_Report_And_InfoWindow; qa-wdio-fix-jobs/Snapshots_SendToBackground; qa-wdio-fix-jobs/Snapshots_SendToBackground-20261020; qa-wdio-fix-jobs/SubscriptionWebTest; qa-wdio-fix-jobs/WDIO_Accessible_Tooltips-20261019pm; qa-wdio-fix-jobs/WDIO_ReleaseWrokingSet_All; qa-wdio-fix-jobs/WDIO_ReleaseWrokingSet_All-20261016; qa-wdio-fix-jobs/WDIO_ReleaseWrokingSet_All-TC96178_06-20261027; qa-wdio-fix-jobs/WDIO_TimeoutNotification-20261016; qa-wdio-fix-jobs/WDIO_TimeoutNotification-20261019pm; qa-wdio-fix-jobs/_ci; qa-wdio-fix-jobs/_combined-20261016; qa-wdio-fix-jobs/_combined-20261019; qa-wdio-fix-jobs/_gen; qa-wdio-fix-jobs/_reporteditor-20261023; qa-wdio-fix-jobs/_undoredo-savefilter-20261016; qa-wdio-fix-jobs/browser-cache; qa-wdio-fix-jobs/diagnosis; qa-wdio-fix-jobs/report-editor-failures; qa-wdio-fix-jobs/session-20261020-report-editor; qa-wdio-fix-jobs/tools; qa-wdio-fix-jobs/work; defect-verify/_pilot/20261125T1002Z-claude; qa-test-run/BCIN-10482/runs/20261103-2145; qa-test-run/BCIN-10482/runs/20261107-1002; qa-test-run/BCIN-10705/runs/20261113-1128; qa-test-run/BCIN-1140-android/runs/20261112-0919; qa-test-run/BCIN-1140-android/runs/20261112-1011; qa-test-run/BCIN-1140-android/runs/20261112-1428; qa-test-run/BCIN-1140-android/runs/20261113-rerun; qa-test-run/BCIN-1140-android/runs/20261114-xfunc; qa-test-run/BCIN-1140-authoring/runs/20261107-1616; qa-test-run/BCIN-1140-ios/runs/20261112-0919; qa-test-run/BCIN-1140-ios/runs/20261112-1011; qa-test-run/BCIN-1140-ios/runs/20261112-1428; qa-test-run/BCIN-1140-ios/runs/20261113-rerun; qa-test-run/BCIN-1140-ios/runs/20261114-xfunc; qa-test-run/BCIN-1140-web/runs/20261112-0831; qa-test-run/BCIN-1140-web/runs/20261112-1011; qa-test-run/BCIN-1140-web/runs/20261112-1428; qa-test-run/BCIN-1140-web/runs/20261113-rerun; qa-test-run/BCIN-1140-web/runs/20261114-xfunc; qa-test-run/BCIN-152/runs/20261026T061958Z-library-11.6.1100.01029-r2; qa-test-run/BCIN-152/runs/20261105-0952-csort-options; qa-test-run/BCIN-9416/runs/20261023-1959-rerender; qa-test-run/BCIN-9416/runs/20261027-092328-r2-preflight; qa-test-run/BCIN-9416/runs/20261027-142730-r2-build01116; qa-test-run/BCIN-9416/runs/20261027-173729-r2-build01144; qa-wdio-author/BCED-5250/runs/20260824T075413Z-66199535; qa-wdio-author/BCED-7586/runs/20261017T015620Z-62d4ca1c; qa-wdio-author/BCED-7586/runs/20261017T021319Z-7f6d04a0; qa-wdio-author/BCIN-1140/runs/20261114T090530Z-daaeb2bc; qa-wdio-author/BCIN-1140/runs/20261114T090948Z-aa87442d; qa-wdio-author/BCIN-152/runs/20261021T012244Z-976894ef; qa-wdio-author/BCIN-9016/runs/20260831T015126Z-d1f2ea95; qa-wdio-author/BCIN-9016/runs/20260831T015242Z-abbf945a; qa-wdio-author/BCIN-9016/runs/20260831T045135Z-a63be92d; qa-wdio-author/BCIN-9122/runs/20260826T014221Z-de286737; qa-wdio-author/BCIN-9122/runs/20260826T100402Z-87c6a8c1; qa-wdio-author/BCIN-9122/runs/20260827T033304Z-9052af48; qa-wdio-author/BCIN-9123/runs/20260910T055034Z-e2684216; qa-wdio-author/BCIN-9123/runs/20260920T210545Z-93a93b7c; qa-wdio-author/BCIN-9123/runs/20260920T210636Z-beb9fb8d; qa-wdio-author/BCIN-9416/runs/20261027T061117Z-3dcf3c05; qa-wdio-author/BCIN-9416/runs/20261028T041420Z-400844eb; qa-wdio-author/BCIN-9446/runs/20260920T035234Z-35940667; qa-wdio-author/BCIN-9446/runs/20260920T212927Z-c7ae3ad8; qa-wdio-author/BCIN-9446/runs/20260920T224406Z-45a9357f; qa-wdio-author/BCVE-8232/runs/20260901T025257Z-7ff53e4e; qa-wdio-author/streamline-retirement/runs/20261028-discovery; qa-wdio-author/streamline-retirement/runs/20261028-implement-spec1160
