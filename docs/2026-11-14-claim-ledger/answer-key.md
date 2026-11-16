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
- **2026-11-16, Stage 2 cost metrics (new; signed by the owner 2026-11-16).** No number above moves. The
  real fixtures have no session stamps, so every cost metric on them is `error`
  (`SOURCE_NOT_COLLECTED:usage`). The cost rules (METRICS-CATALOG §3 "Cost per success") are checked
  against a small synthetic ledger instead, `fixtures/answer-key-cost/ledger.json`. Its rows are the
  state **before** settle, so the test runs the §4.3 attribution first. `RECEIPTS_SINCE` = 2026-11-16,
  all sources `ok`.

  Sessions (USD as reported; tokens = input + output + cache read + cache creation):

  | Session | Stamped runs | Status | USD | Tokens | Primary model | §4.3 class |
  |---|---|---|---|---|---|---|
  | `claude:s1` | fix-jobs `run-a`, `run-b` | reported | 6.50 | 1000+200+4000+800 = 6000 | claude-opus-5-5 | shared-skill |
  | `claude:s2` | fix-jobs `run-c` | reported | 2.50 | 300+100+1500+100 = 2000 | claude-sonnet-5 | single |
  | `claude:s3` | fix-jobs `run-d` | reported | 4.00 | 4 | claude-opus-5-5 | single |
  | `claude:s4` | fix-jobs `run-e` + qa-wdio-author `BCIN-1/runs/r1` | reported | 1.25 | 40 | claude-opus-5-5 | shared-cross-skill |
  | `codex:c1` | fix-jobs `run-g` | tokens-only | — | 2000+500+7500+0 = 10000 | gpt-5.6-sol | single |

  Run rows (`fixdirect.success` units; green = hit, refailed / abandoned = miss, open = pending):

  | Row | Run | Date | Outcome | Paid by | Covered |
  |---|---|---|---|---|---|
  | TC0 | `run-z` | 2026-11-15 | green | — | before receipts |
  | TC1 | `run-a` | 2026-11-16 | green (hit) | s1 | yes |
  | TC2 | `run-b` | 2026-11-16 | abandoned (miss) | s1 | yes |
  | TC3 | `run-c` | 2026-11-17 | green (hit) | s2 | yes |
  | TC4 | `run-d` | 2026-11-17 | open (pending) | s3 | (pending, left out) |
  | TC5 | `run-e` | 2026-11-16 | refailed (miss) | s4 | no (cross-skill) |
  | TC6 | `run-f` | 2026-11-16 | green (hit) | — | no (no stamp) |
  | TC7 | `run-g` | 2026-11-17 | green (hit) | c1 | no (tokens only) |
  | `author-pr:BCIN-1:r1` | qa-wdio-author `r1` | 2026-11-16 | merged (hit) | s4 | no (cross-skill) |

  Hand count:
  - Settled `fixdirect` units since 2026-11-16: TC1, TC2, TC3, TC5, TC6, TC7 = 6. TC4 is pending;
    TC0 is before receipts.
  - USD sessions: s1 and s2. s3 is left out with its pending row, s4 is cross-skill, and c1 has no
    USD. Spend = 6.50 + 2.50 = **9.00** over runs TC1, TC2, TC3 = **3**, with successes TC1, TC3 = **2**.
  - Token sessions: s1, s2 and c1. Tokens = 6000 + 2000 + 10000 = **18000** over runs TC1, TC2, TC3,
    TC7 = **4**, with successes TC1, TC3, TC7 = **3**.

  | Metric | State | Value | Detail |
  |---|---|---|---|
  | `cost.coverage:fixdirect` | ok | 50.0% | k 3 / n 6, pending 1, before receipts 1 |
  | `cost.per-success:fixdirect` | partial (`COST_COVERAGE:3/6`) | 4.50 USD | 9.00 USD ÷ 2 successes; 3 runs, 2 sessions; left out: 1 pending session, 1 not reported (c1); cross-skill: 1 session, 1.25 USD (s4) |
  | `cost.per-run:fixdirect` | partial | 3.00 USD | 9.00 USD ÷ 3 runs |
  | `tokens.per-success:fixdirect` | partial | 6000 tokens | 18000 ÷ 3 successes; 4 runs, 3 sessions |
  | `cost.coverage:author` | ok | 0.0% | k 0 / n 1; cross-skill: 1 session, 1.25 USD |
  | `cost.per-success:author` | unavailable | — | `NO_ELIGIBLE_SESSIONS` (its only session is cross-skill) |

  Model breakdown (`tooFew` = fewer than 5 settled runs):

  | Metric | Model | Result | Settled | Too few |
  |---|---|---|---|---|
  | `cost.per-success:fixdirect` | claude-opus-5-5 | 6.50 USD (1 success, 2 runs), partial: TC5 is opus and uncovered, 2 of 3 covered | 3 | yes |
  | `cost.per-success:fixdirect` | claude-sonnet-5 | 2.50 USD (1 success, 1 run), ok | 1 | yes |
  | `fixdirect.success` | claude-opus-5-5 | 1 / 3, 1 pending (TC1 hit; TC2, TC5 miss; TC4 pending) | 3 | yes |
  | `fixdirect.success` | — (no model) | 2 / 2 (TC0, TC6) | 2 | yes |
  | `fixdirect.success` | claude-sonnet-5 | 1 / 1 | 1 | yes |
  | `fixdirect.success` | gpt-5.6-sol | 1 / 1 | 1 | yes |

  The trace of `cost.per-success:fixdirect` lists sessions s1 and s2 with their cache files
  (`harness-scorecard/cache/usage/claude-s1.json`, `claude-s2.json`) and run rows TC1, TC2 and TC3.
  `answerKey.test.mjs` pins all of these numbers.

  Sign-off for this amendment:
  - [x] I checked the hand count and the cost values above, and they are right.
  - Corrections needed (if any): none
  - Signed: owner (asked for in the build session, 2026-11-16)  Date: 2026-11-16
