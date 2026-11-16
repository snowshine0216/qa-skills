# Answer key: worksheet for owner sign-off (Task 18)

Fixtures: `skills/harness-scorecard/scripts/test/fixtures/answer-key/` — sanitized projections of the
review pages `~/Work/qa-runs/review-html/reporteditor-review-2026-10-30.html`, `afternoon-review-2026-11-06.html`
and `afternoon-review-2026-11-10.html` (classification tables and overall counts only), plus the summary JSON,
hand reports and handoff of those days. **First call** is the Review Bot triage the metrics score: the summary JSON
when it lists the TC, else the review page (column "From"). **Final** is the class on the review page, which some
pages revise by hand after the hand check; a revision counts as a false first call. Check each row against the
review page and the hand report, then sign at the bottom. Once signed, `answerKey.test.mjs` pins these numbers.

## Pipeline TC rows (94)

| Date | TC | Job | First call | From | Final (page) | Hand verdict | Fallback reason | Source |
|---|---|---|---|---|---|---|---|---|
| 2026-10-30 | JOB:E2E-Tanzu-ReportEditor | E2E-Tanzu-ReportEditor | not-assessed | json | not-assessed | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | JOB:LibraryWeb_Report_ContextualLinking | LibraryWeb_Report_ContextualLinking | not-assessed | json | not-assessed | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9416_04 | LibraryWeb_Report_DerivedElements | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9416_12 | LibraryWeb_Report_DerivedElements | possible-prod | json | possible-prod | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9416_13 | LibraryWeb_Report_DerivedElements | possible-prod | json | possible-prod | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9016_03 | LibraryWeb_Report_Execution | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9016_06 | LibraryWeb_Report_Execution | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-9016_07 | LibraryWeb_Report_Execution | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC84709_4 | LibraryWeb_Report_Execution | script | page | script | — | — | `review-html/reporteditor-review-2026-10-30.html` |
| 2026-10-30 | JOB:LibraryWeb_Report_Formatting | LibraryWeb_Report_Formatting | not-assessed | json | not-assessed | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6511_07 | LibraryWeb_Report_MDXReport | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_01 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_02 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_03 | LibraryWeb_Report_MDXReport | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_05 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_06 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_09 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_10 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_11 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_12 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6512_13 | LibraryWeb_Report_MDXReport | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6530_03 | LibraryWeb_Report_MDXReport | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6530_04 | LibraryWeb_Report_MDXReport | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6530_05 | LibraryWeb_Report_MDXReport | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC85654 | LibraryWeb_Report_Menubar | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | JOB:LibraryWeb_Report_MultiJob | LibraryWeb_Report_MultiJob | env | json | env | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC85824_3 | LibraryWeb_Report_ObjectsPanel | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC81156_3 | LibraryWeb_Report_PageBy | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC85101 | LibraryWeb_Report_Prompt | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99552_01 | LibraryWeb_Report_ScopeFilter | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99552_02 | LibraryWeb_Report_ScopeFilter | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99552_04 | LibraryWeb_Report_ScopeFilter | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99643_03 | LibraryWeb_Report_ScopeFilter | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99643_04 | LibraryWeb_Report_ScopeFilter | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99643_05 | LibraryWeb_Report_ScopeFilter | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC99643_07 | LibraryWeb_Report_ScopeFilter | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC85322 | LibraryWeb_Report_Sort | possible-prod | json | **script** | hand-pass | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6460_02 | LibraryWeb_Report_SubsetReportsFunc | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_01 | LibraryWeb_Report_SubsetReportsFunc | possible-prod | json | possible-prod | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_02 | LibraryWeb_Report_SubsetReportsFunc | possible-prod | json | possible-prod | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_03 | LibraryWeb_Report_SubsetReportsFunc | script | json | **possible-prod** | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_04 | LibraryWeb_Report_SubsetReportsFunc | script | json | **possible-prod** | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_05 | LibraryWeb_Report_SubsetReportsFunc | script | json | **possible-prod** | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_06 | LibraryWeb_Report_SubsetReportsFunc | possible-prod | json | possible-prod | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6468_07 | LibraryWeb_Report_SubsetReportsFunc | possible-prod | json | possible-prod | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-7306_09 | LibraryWeb_Report_Template | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-7306_10 | LibraryWeb_Report_Template | script | json | **possible-prod** | product | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-7306_11 | LibraryWeb_Report_Template | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | BCIN-6488_12 | LibraryWeb_Report_Theme | image | json | image | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | JOB:LibraryWeb_Report_UICheck | LibraryWeb_Report_UICheck | not-assessed | json | not-assessed | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC97485_03 | LibraryWeb_Report_UndoRedo | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC97485_10 | LibraryWeb_Report_UndoRedo | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-10-30 | TC97485_18 | LibraryWeb_Report_UndoRedo | script | page | script | — | — | `review-html/reporteditor-review-2026-10-30.html` |
| 2026-10-30 | TC97485_21 | LibraryWeb_Report_UndoRedo | script | json | script | — | — | `20261030-reporteditor/handoff_summary.json` |
| 2026-11-06 | JOB:LibraryHome_54nav_MultiJob | LibraryHome_54nav_MultiJob | env | json | env | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | JOB:LibraryHome_yfwtn_MultiJob | LibraryHome_yfwtn_MultiJob | env | json | env | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC23913 | LibraryHomePage_WDIO | script | json | script | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC73977 | LibraryHomePage_WDIO | script | json | script | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC83617 | LibraryHomePage_WDIO | image | json | image | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC84217_01 | LibraryHomePage_WDIO | image | json | image | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC84217_02 | LibraryHomePage_WDIO | image | json | image | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC86625_02 | LibraryWeb_CustomApp_CustomizedEmail_Pipeline | possible-prod | json | possible-prod | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | JOB:LibraryWeb_CustomApp_Multijob | LibraryWeb_CustomApp_Multijob | env | json | env | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | JOB:LibraryWeb_Subscription_MultiJob | LibraryWeb_Subscription_MultiJob | env | json | env | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC56748 | Reset_WDIO | image | json | image | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC91429_03 | WDIO_FolderManagement | script | json | script | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-06 | TC92703 | WDIO_ListView_ContentDiscovery | image | json | image | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| 2026-11-10 | TC70781_08 | DefaultView_WDIO | possible-prod | page | possible-prod | product | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC84516 | Language_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | JOB:LibraryHome_54nav_MultiJob | LibraryHome_54nav_MultiJob | env | page | env | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | JOB:LibraryHome_yfwtn_MultiJob | LibraryHome_yfwtn_MultiJob | env | page | env | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC23913 | LibraryHomePage_WDIO | script | page | script | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC83617 | LibraryHomePage_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC84217_01 | LibraryHomePage_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC84217_02 | LibraryHomePage_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC81427 | LibraryWeb_ContentGroup_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | JOB:LibraryWeb_CustomApp_Multijob | LibraryWeb_CustomApp_Multijob | env | page | env | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC90864_08 | LibraryWeb_CustomApp_PinPanel_Pipeline | script | page | script | fallback | fixture | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC70842 | PersonalGroup_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC72230 | PersonalGroup_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC72236 | PersonalGroup_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC56748 | Reset_WDIO | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC99187_04 | Snapshot_Report_And_InfoWindow | script | page | script | fallback | inconclusive | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC99187_05 | Snapshot_Report_And_InfoWindow | script | page | script | fallback | inconclusive | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC99187_08 | Snapshot_Report_And_InfoWindow | script | page | script | fallback | inconclusive | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC99187_09 | Snapshot_Report_And_InfoWindow | script | page | script | fallback | inconclusive | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC89690_01 | WDIO_ListView_ContentDiscovery | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC92703 | WDIO_ListView_ContentDiscovery | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC86366 | WDIO_ListView_Issues | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC91581_01 | WDIO_ListView_Issues | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC96197_04 | WDIO_ReleaseWrokingSet_All | possible-prod | page | possible-prod | fallback | credentials | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC96197_08 | WDIO_ReleaseWrokingSet_All | possible-prod | page | possible-prod | fallback | credentials | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC93008_01 | WDIO_TimeoutNotification | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |
| 2026-11-10 | TC93008_02 | WDIO_TimeoutNotification | image | page | image | — | — | `review-html/afternoon-review-2026-11-10.html` |

## Fix episodes (14)

| TC | Episode start | Furthest step | Local reruns | Bounced on | Source |
|---|---|---|---|---|---|
| BCIN-9016_03 | 2026-10-30 | implemented | 2/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| BCIN-9016_06 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| BCIN-9016_07 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| BCIN-9416_04 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| BCIN-9416_12 | 2026-10-30 | handed | — | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| BCIN-9416_13 | 2026-10-30 | handed | — | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| TC23913 | 2026-11-06 | handed | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| TC73977 | 2026-11-06 | handed | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| TC85322 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| TC85654 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| TC85824_3 | 2026-10-30 | implemented | 0/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| TC91429_03 | 2026-11-06 | handed | — | — | `20261106-afternoon/afternoon-review-2026-11-06-summary.json` |
| TC97485_03 | 2026-10-30 | implemented | 0/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |
| TC97485_10 | 2026-10-30 | local-green | 3/3 | — | `20261030-reporteditor/handoff-qa-automation-review-20261030.md` |

## Page revised the first call (5) — each counts as a false first call

| TC | First call (summary JSON) | Final (page) | Page |
|---|---|---|---|
| TC85322 | possible-prod | script | `review-html/reporteditor-review-2026-10-30.html` |
| BCIN-6468_03 | script | possible-prod | `review-html/reporteditor-review-2026-10-30.html` |
| BCIN-6468_04 | script | possible-prod | `review-html/reporteditor-review-2026-10-30.html` |
| BCIN-6468_05 | script | possible-prod | `review-html/reporteditor-review-2026-10-30.html` |
| BCIN-7306_10 | script | possible-prod | `review-html/reporteditor-review-2026-10-30.html` |

## Quarantined (1)

- `20261030-reporteditor/handoff-qa-automation-review-20261030.md#L12` — NO_TC_ID

## Metric results on these fixtures

| Metric | State | k | n | Pending | Value | Reason |
|---|---|---|---|---|---|---|
| `review.coverage` | partial | 90 | 94 | 0 | 95.7% | SOURCE_PARTIAL:grok-summary-json |
| `review.prod-precision` | partial | 7 | 8 | 1 | 87.5% | SOURCE_PARTIAL:grok-summary-json (amended 2026-11-16, see Amendments) |
| `review.prod-recall-observed` | partial | 5 | 9 | 0 | 55.6% | SOURCE_PARTIAL:grok-summary-json, OPTIONAL_SOURCE_NOT_COLLECTED:jira, SOURCE_PARTIAL:grok-fix-artifacts, QUARANTINED:1 |
| `misclassified` | partial | 4 | 9 | 0 | 44.4% | SOURCE_PARTIAL:grok-summary-json, OPTIONAL_SOURCE_NOT_COLLECTED:jira, SOURCE_PARTIAL:grok-fix-artifacts, QUARANTINED:1 |
| `hand.conclusive` | ok | 10 | 17 | 0 | 58.8% |  |
| `hand.product-precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `hand.product-recall-observed` | partial | 9 | 9 | 0 | 100.0% | OPTIONAL_SOURCE_NOT_COLLECTED:jira, SOURCE_PARTIAL:grok-fix-artifacts, QUARANTINED:1 |
| `fallback` | partial | 11 | 94 | 0 | 11.7% | SOURCE_PARTIAL:grok-summary-json |
| `defect.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `defect.count` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `defect.recall` | later-stage | — | — | — | — | STAGE_3 |
| `fix.success` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `fix.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `fix.false-fix` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `fix.unauthorized` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `fixdirect.success` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-wdio-fix-jobs |
| `fixdirect.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-wdio-fix-jobs |
| `fixdirect.false-fix` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-wdio-fix-jobs |
| `fixdirect.unauthorized` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `plan.approved` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-test-plan |
| `plan.coverage.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-test-plan |
| `plan.coverage.recall` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-test-plan |
| `run.detection.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-test-run |
| `run.detection.recall-observed` | error | — | — | — | — | SOURCE_NOT_COLLECTED:qa-test-run |
| `author.merged` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `author.first-ci-green` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `author.contract-coverage` | error | — | — | — | — | SOURCE_NOT_COLLECTED:github |
| `verify.decided` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `verify.precision` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `verify.coverage` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |
| `escape.rate` | error | — | — | — | — | SOURCE_NOT_COLLECTED:jira |

## Sign-off

- [x] I checked every row above against the original files and the counts are right.
- Corrections needed (if any): none
- Signed: owner (checkbox ticked; confirmed in the build session)  Date: 2026-11-14

## Amendments

- **2026-11-16, `review.prod-precision` 5/6 (3 pending) → 7/8 (1 pending).** The owner approved
  the rule "a known product issue counts as a correct possible-prod call". On 2026-10-30
  `BCIN-9416_12` and `BCIN-9416_13` were first called possible-prod, and that day's hand report
  skipped both as `known FAIL PRODUCT` (confirmed by hand on 2026-10-29). They were pending and
  are now correct calls. No other number on this worksheet moves; the companion rule "a hand
  verdict on the same TC within 7 days" settles nothing in these fixtures.
