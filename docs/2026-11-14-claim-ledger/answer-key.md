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
  all sources `ok`. *(That fixture was removed on 2026-11-27 (SPEC-records-only T41). It held
  `session-usage` rows, which are retired; cost now comes from `task-metric` rows. The worksheet below is
  kept as history.)*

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

- **2026-11-16, by function (SPEC-by-function, plan task 6). Signed by the owner 2026-11-17.**
  New metrics only; every number above is unchanged (`answerKey.test.mjs` green at 1,309 tests).
  The fixtures and hand counts below are pinned by `scripts/test/metrics/byFunction.test.mjs`.

  | Metric | Fixture | Hand count | Result |
  |---|---|---|---|
  | `verify.fallback` | 4 verify labels: pass, pass, pass, block | block 1 of 4 | 25% (1 / 4) = 1 − `verify.decided` (75%) |
  | `time.active-per-success:fixdirect` | fixes T1 green, T2 refailed; sessions s1 (T1, 600,000 ms), s2 (T2, 300,000 ms) | 900,000 ms ÷ 1 success | 900,000 ms (15 min) |
  | `time.active-per-run:fixdirect` | same | 900,000 ms ÷ 2 runs | 450,000 ms |
  | `time.active-per-run:fixdirect` | T1 with s1 reporting no time | no time reported | unavailable, `TIME_NOT_REPORTED` |
  | `cost.total:new-feature-test` | s1 qa-test-run + qa-wdio-author, $4, reported; s4 qa-test-plan, not covered; s5 qa-test-plan before receipts | s1 + s4 in; s5 left out (before 2026-11-16) | $4.00, partial `COST_COVERAGE:1/2` |
  | `cost.total:automation-review` | s2 qa-wdio-fix-jobs + qa-test-plan, $6.20; s3 qa-wdio-fix-jobs, $2 | s3 in; s2 spans two functions | $2.00; `sharedAcross` 1 session, $6.20 (also listed on New feature test) |
  | `cost.per-success:plan` | plan approved; one session stamped qa-test-plan + qa-test-run | cross-skill: no skill's spend | unavailable `NO_ELIGIBLE_SESSIONS`; `cost.total:new-feature-test` = $1.00 |
  | `time.active-total:new-feature-test` | s1 1,000 ms; s4 no time | 1 of 2 sessions | 1,000 ms, partial `TIME_COVERAGE:1/2` |
  | `turnaround.hand-verdict` | TC1 11-01 → 11-02, TC2 11-01 → 11-04, TC3 hand-only, TC4 no verdict | 1 d, 3 d | median 2 d, p75 2.5 d, n 2, too few |
  | `turnaround.fix-merge:fixdirect` | T1 attempts 11-01, 11-03, merged 11-04; T3 not merged | 11-01 → 11-04 | 3 d, n 1 |
  | `turnaround.fix-merge:fix` | T2 attempt 11-02, merged 11-02 | same day | 0 d, n 1 |
  | `turnaround.verify` | BCIN-1 resolved 10-25, pass label 10-28; BCIN-2 no defect row | 10-25 → 10-28 | 3 d, n 1 |
  | `turnaround.author-merge` | PR run 11-01, merged 11-03; no PRs | 2 d; none | 2 d, n 1; unavailable `NOTHING_TO_MEASURE` |

  Median and p75 are linear-interpolated: p75 of 1 d and 3 d is 1 + 0.75 × 2 = 2.5 d.

  Sign-off for this amendment:
  - [x] I checked the hand counts above, and they are right.
  - Corrections needed (if any): none
  - Signed: owner (stated in the build session, 2026-11-17)  Date: 2026-11-17

- **2026-11-17, RTT verify cost (SPEC-by-function §8). Signed by the owner 2026-11-17.**
  One new pinned number; every number above is unchanged. Pinned by
  `scripts/test/metrics/byFunction.test.mjs`.

  | Metric | Fixture | Hand count | Result |
  |---|---|---|---|
  | `cost.per-success:verify` | verify BCIN-152 pass; one session, $2, stamped `rtt-verify/BCIN-152/20261117T0200Z-jira-bot` | $2 ÷ 1 decided pass | $2.00, ok |

  Sign-off for this amendment:
  - [x] I checked the hand count above, and it is right.
  - Corrections needed (if any): none
  - Signed: owner (stated in the build session, 2026-11-17)  Date: 2026-11-17

- **2026-11-17, the real verify labels (SPEC-verify-labels). Signed by the owner 2026-11-17.**
  New fixtures only; every number above is unchanged (`answerKey.test.mjs` green, 1,362 tests).
  Pinned by `scripts/test/metrics/byFunction.test.mjs` and `scripts/test/readers/jira/verify.test.mjs`.

  | Metric / rule | Fixture | Hand count | Result |
  |---|---|---|---|
  | `verify.decided` | 4 verify labels: pass, pass, fail, block | verdicts 3 of 4 (a fail is a verdict) | 75% (3 / 4) |
  | `verify.fallback` | same | block 1 of 4 | 25% (1 / 4) = 1 − `verify.decided` |
  | `verify.precision` | pass (not reopened) and fail, both ≥ 30 days old | the fail is not a pass | 100% (1 / 1) |
  | label mapping | `ai-verify-blocked`; `ai-verify-block`; `ai-verify-failed` | — | block; block (legacy); fail |
  | precedence | pass 11-02, blocked 11-01, failed 11-03 | added last | fail |
  | precedence | pass and blocked, no dates | cautious reading | block |

  Sign-off for this amendment:
  - [x] I checked the hand counts above, and they are right.
  - Corrections needed (if any): none
  - Signed: owner (stated in the build session, 2026-11-17)  Date: 2026-11-17

- **2026-11-17, Stage 3 escape recall (SPEC-stage-3). Signed by the owner 2026-11-17.**
  The `defect.recall` row above (later-stage, `STAGE_3`) is removed: every AI-filed defect comes
  from New feature test or Automation review, so defect-filing recall is covered by those two
  functions' recalls (SPEC-stage-3 decision 2). The catalog no longer has the id, and no metric is
  later-stage now (`BUILT_STAGE` = 3). Every other number above is unchanged; the three new escape
  metrics are errors on the answer-key fixtures (`SOURCE_NOT_COLLECTED:jira`), never numbers
  (`answerKey.test.mjs` green, 1,440 tests). The fixtures and hand counts below are pinned by
  `scripts/test/metrics/escape.test.mjs`.

  | Metric | Fixture | Hand count | Result |
  |---|---|---|---|
  | `escape.recall` | 2 `ai-found` real (BCIN-1 merged PR, BCIN-2 `ai-verify-pass`); 1 `ai-found` not real (BCIN-3, Not Reproducible); 1 `ai-found` unconfirmed (BCIN-4, Done, no evidence); 2 `confirmed` (BCIN-5, BCIN-6); 1 `candidate` (BCIN-7); 1 `rejected` (BCIN-8); BCIN-9 with no escape state | hits BCIN-1, BCIN-2; misses BCIN-5, BCIN-6; pending BCIN-4, BCIN-7; outside n BCIN-3, BCIN-8, BCIN-9 | 50% (2 / 4), pending 2 |
  | `escape.recall` | no escape facts | 0 / 0 | unavailable, `NOTHING_TO_MEASURE` |
  | `escape.recall` (time span) | D-1 `ai-found` real created 10-20; D-2, D-3 `confirmed` created 11-10, 11-12 | all: 1 of 3; from 11-01: 0 of 2 | 33.3% (1 / 3); 0% (0 / 2) |
  | `escape.by-step` | `confirmed`: S-1 plan (11-03), S-2 plan (11-10), S-3 run (11-11), S-4 out of reach (11-12), S-5 no step (11-12); S-6 `candidate` (filing), S-7 `rejected`, S-8 `ai-found` | 5 confirmed escapes | count 5: plan 2, run 1, misclassified 0, filing 0, out of reach 1, not given 1 |
  | `escape.by-step` weekly | same, by Monday of the created day | week 11-02: S-1; week 11-09: S-2 … S-5 | 11-02: plan 1; 11-09: plan 1, run 1, out of reach 1, not given 1 |
  | `escape.by-code` | any rows, no signed codebook | — | unavailable, `NO_CODEBOOK` |

  Sign-off for this amendment:
  - [x] I checked the hand counts above, and they are right.
  - Corrections needed (if any): none
  - Signed: owner (stated in the build session, 2026-11-17)  Date: 2026-11-17

- **2026-11-17, trustworthy New feature test metrics (SPEC-nft-authentic). Awaiting the owner's
  signature.** No number in the pinned answer-key tables above moves (`answerKey.test.mjs` green
  unchanged). Three rules change, and one Stage 3 fixture result moves with them:

  1. **Genuineness (§4.5):** a defect is real unless archived (without positive evidence) or
     resolved Won't Fix. Open, Done, Duplicate and Not Reproducible defects are real; Won't Fix with
     positive evidence goes to the review queue.
  2. **An AI label beats an old "rejected" escape answer (§4.6):** settle records the Jira-derived
     state as `escapeSettledState`; a row settled `ai-found` whose latest answer is `rejected`
     reads `ai-found`. A `confirmed` answer is never overridden.
  3. **Run detection per feature (§4.4):** one unit per (feature, defect); found = `ai-found` and
     real, missed = confirmed escape at `run`, misclassified = confirmed escape at
     `misclassified`; no 30-day timer. A finding's verdict is the run's own, else the named
     defect's genuineness. Settle no longer writes `expected-defect` rows. Run metrics stay errors
     on the answer-key fixtures.

  | Metric | Fixture (Stage 3 amendment above) | Old result | New result | Why |
  |---|---|---|---|---|
  | `escape.recall` | same 9 rows | 50% (2 / 4), pending 2 | 66.7% (4 / 6), pending 1 | BCIN-3 (Not Reproducible) and BCIN-4 (Done, no evidence) are now real hits; only the candidate BCIN-7 is pending |

  Rule 1 applies wherever genuineness is used, including Automation review: an open or Duplicate
  defect named by a possible-prod TC now counts as product evidence (`review.prod-precision`,
  `review.prod-recall-observed`, `misclassified`, `hand.product-*`). On the live ledger of
  2026-11-17 none of those moves (old and new code give the same k / n / pending); only
  `defect.precision` moves, from 31 / 31 with 4 pending to 35 / 35 with 0 pending.

  Live check on a scratch copy of the primary data (collect of 2026-11-17 10:15 UTC):
  `escape.recall` 16 / 22, `run.detection.recall-observed` 16 / 17, `plan.coverage` recall
  112 / 139 and precision 112 / 116 (BCIN-6386 and the rebuilt BCVE-11350 freeze now counted),
  `defect.precision` 35 / 35 with 0 pending.

  Sign-off for this amendment:
  - [x] I checked the rule changes and the moved fixture result above, and they are right.
  - Corrections needed (if any):
  - Signed:  Date:

- **2026-11-18, every number correct and explainable (SPEC-data-accuracy). Awaiting the owner's
  signature.** No number in the pinned answer-key tables above moves (`answerKey.test.mjs` green
  unchanged). Three rules change:

  1. **Won't Fix leaves every recall (§4.2, owner decision 1).** A confirmed escape that is archived
     (without positive evidence) or Won't Fix is left out of `run.detection.recall-observed` and
     `escape.recall`; an unconfirmed one is pending. It is still listed in the leaked count and the
     step split, tagged "Won't Fix, not counted".
  2. **A reported finding is every product issue in the run's report (§4.1, owner decision 2).**
     `run.detection.precision` counts each `findings/issues/I-xx.md` of kind product (confirmed,
     suspected, intermittent), not only filing-table rows. Its Jira key comes from the issue file,
     then the filing table, then a match you confirm (§4.3).
  3. **"Corrected" means your answer changed the outcome (§4.4, default 5)** for `run.detection.*`
     and `escape.recall`.

  Live check on a scratch copy of the primary data (collect of 2026-11-18 03:35 UTC):

  | Metric | Before (live page, 2026-11-18 09:55) | After | Why |
  |---|---|---|---|
  | `run.detection.precision` | 8 / 8 · 3 pending | 6 / 10 · 26 pending | 36 reported issues, not 11 filed ones; BCIN-10867 to BCIN-10870 were closed Won't Fix in Jira that day, so they count as false alarms |
  | `run.detection.recall-observed` | 23 / 24 · 10 corrected | 19 / 19 · 3 corrected, 12 left out | BCIN-10464 (Won't Fix) and BCIN-10867 to BCIN-10870 (Won't Fix) left out; only answers that changed a result count as corrected |
  | `escape.recall` | 23 / 29 | 19 / 24 · 3 corrected, 7 left out | the same Won't Fix defects left out |
  | `plan.coverage.recall` | 112 / 139 (2026-11-17) | 112 / 163 | not this change: the BCIN-6386 and BCVE-11350 approved plans gained cases |

  Every rate's units panel adds up to its tile (hits = k, misses = n − k, pending = pending).
  Needs your input gains 25 "Which Jira defect is this?" cards; 11 older run folders are listed in
  Data coverage as `RUN_FORMAT_UNREAD`.

  Sign-off for this amendment:
  - [x] I checked the rule changes and the live results above, and they are right.
  - Corrections needed (if any):
  - Signed:  Date:

- **2026-11-18, unit details: authored PRs and contract coverage (SPEC-unit-details §2.5, §2.6).
  Signed by the owner on 2026-11-18.** No number in the pinned answer-key tables above moves
  (`answerKey.test.mjs` green; the cost fixture's one author row gained the `pr` a merged row always
  carries, so `cost.coverage:author` stays 0 / 1). Two rules change:

  1. **`author.merged` counts feature automation PRs, not author runs.** A run joins a PR by the PR
     it recorded (`pr.json` / `task.pr_url`, or `record-pr`), else, if it wrote tests, by the PR's
     changed spec files, then the feature key, a TC id or the branch name. A feature with no claimed
     PR gets its first PR naming the key as a unit marked "no qa-wdio-author run found". A run that
     opened no PR is left out ("superseded: <PR> of <KEY>" or "no PR opened (run <status>)").
  2. **`author.contract-coverage`: a TC is authored when a merged PR of its feature changed its
     `spec_path`** (was: the run itself reached the author and PR stages).

  Live check on a scratch copy of the primary data (collect of 2026-11-18 10:44 UTC, Jira read):

  | Metric | Before (live page, 2026-11-18) | After | Why |
  |---|---|---|---|
  | `author.merged` | 2 / 2 · 5 pending | 5 / 5 · 5 left out | 25162 (BCED-7586), 25313 and 25444 (BCIN-10482) now count; the 5 runs with no PR are left out with their reason |
  | `author.contract-coverage` | 2 / 15 | 15 / 15 | 25357 changed all three BCIN-9416 spec files; 25557 changed the BCIN-1140 one |

  Until the owner runs the `record-pr` backfill, 25313 sits on BCIN-9416 (its body names that key);
  after it, 25313 joins BCIN-152.

  Sign-off for this amendment:
  - [x] I checked the rule changes and the moved results above, and they are right.
  - Corrections needed (if any): none
  - Signed: the owner (sign-off given in the session chat)  Date: 2026-11-18

- **2026-11-22, cost per step; automation-review only; Automation fix tab (SPEC-verify-areview-cost, D1–D9).
  Signed by the owner on 2026-11-23.** No number in the pinned answer-key tables above moves
  (`answerKey.test.mjs` rewritten only where it pinned the removed Grok metrics). Rules that change:

  1. **Cost is split by run and step** (run-cost rows): a session's usage goes to the run whose stamp
     window holds it, then to the trace step; usage outside every run window ("rest of session") is
     never a function's spend and is shown under Spend. A function's Spend counts its own runs and the
     overlaps wholly its own.
  2. **Priced totals (D1, D9):** a session's reported total counts only when it covers the whole
     session. A resumed session's `cost-state` covers only its last process, and a session with no
     `cost-state` has none: both are priced from the transcript (main thread and subagents) at the repo
     rate table, which now has the Claude 5.x rates (Opus 5.5 $4 / $20, cache read $0.20, 5-minute
     writes ×1.25, 1-hour ×2), checked against Claude Code's own reported costs. Every function,
     New feature test included.
  3. **Automation review reads only automation-review** (D6): the Grok source and its metrics are gone
     (`review.*`, `hand.*`, `fallback`, `misclassified`, Grok `fix.*`, their turnarounds); the
     automation-review forms stay, plus new `areview.fallback` and `turnaround.hand-verdict:areview`.
     The Schedule panel and `areview.on-schedule` are removed (D4). AI-filed defects still all count.
  4. **Automation fix tab** (D3, D7, D8): `fix.*` covers fixes from automation-review and direct
     qa-wdio-fix-jobs runs (`fixdirect.*` retired); a proposal-only automation-review fix is left out
     of fix success and asks the owner why; a direct fix's PR is matched on GitHub when no run recorded it.

  Live check on a scratch copy of the primary data (collect of 2026-11-22 13:43 UTC):

  | Number | Before | After | Why |
  |---|---|---|---|
  | RTT verify Spend | $0 on the live page (server started before the `defect-verify` rename); $35.75 with current code | $48.52 in run windows · $14.35 outside, listed | 554c3eab priced $35.35 (its reported $7.96 covered only the last process); the 15 runs before #1247 read "steps not recorded" |
  | Automation review Spend | $134.63 (7 / 9 sessions reported, fix sessions included) | $57.15 · $31.93 outside, listed | fix sessions moved to Automation fix; 069af238 and 7d12b435 (no `cost-state`) priced; the 6-hour session 7d12b435 counts only its hand-check windows |
  | Automation fix Spend | — (new tab) | $84.38 · $34.79 outside, listed | 3 direct qa-wdio-fix-jobs sessions, priced; the 2 automation-review fixes of 2026-11-21 have no session record |
  | `fix.success` / `fix.precision` / `fix.false-fix` / `fix.unauthorized` | Grok and direct separately | 60 / 95 · 61 / 68 · 7 / 68 · 0 / 101 | both origins, origin breakdown |
  | `areview.fallback` · `turnaround.hand-verdict:areview` | — | 13 / 61 · median 0 d, p75 2 d, n 26 | new adapted metrics |
  | New feature test Spend | whole sessions, reported only | $459.70 (2 sessions priced, $34.88) | D9 |

  Every session reconciles (Σ runs + shared + not recorded + rest = session total); 0 console errors,
  no sideways scroll at 390 px. Screenshots `output/playwright/harness-scorecard/final-*.png`.

  Sign-off for this amendment:
  - [x] I checked the rule changes and the moved results above, and they are right.
  - Corrections needed (if any): none
  - Signed: the owner (sign-off given in the session chat)  Date: 2026-11-23

- **2026-11-23 amendment: Automation review metric fixes (SPEC-areview-metric-fixes.md, owner asks
  of 2026-11-23). Signed by the owner on 2026-11-23.** No number in the pinned answer-key tables above
  moves (`answerKey.test.mjs` unchanged); one adapted fixture moves: `areview.fallback` over the
  areview fixture reads 2 / 3, was 2 / 4 (row A4 is an IMAGE call, now left out). Rules that change:

  1. **MultiJob parents are not failed TCs** (asks 1-2): a `<job>#job` row the review left NOT
     ASSESSED by rule `R-NA-MULTIJOB` is left out of `areview.coverage` and `areview.fallback` with
     the reason "MultiJob parent: its failures are its children's". A MultiJob row the review called
     ENV (the trigger failed) still counts.
  2. **`areview.fallback` leaves out IMAGE calls** (ask 2): a baseline update is the owner's job, not
     something the pipeline gives up on.
  3. **IMAGE calls are asked at once** (ask 3): a pending IMAGE call gets a Needs your input card "Was
     this IMAGE failure only a baseline change?" (one per TC). "Only a baseline change" records
     `facts.imageVerdict: baseline` (the call was right, a hit); "More than a baseline change" records
     `not-baseline` (a miss). It is not the product verdict, so no product metric moves.
     A note still changes no number.
  4. **`areview.field-completeness`** (ask 4): a possible-prod card is also complete enough when the
     call's own hand check (not one inherited from a sibling) reproduced it to a conclusive verdict.
  5. **Re-runs of a day** (ask 4): between two of a call's own hand verdicts of the same day, the
     later run's verdict settles the row (`<date>-2` beats `<date>`). Before, the file path decided,
     and `2026-11-21/` sorted after `2026-11-21-2/`.
  6. **Fix details** (ask 5): no rule changes; each fix shows its PR link, opened and merged dates and
     why it missed or is pending (settle records `prOpenedAt` and `outcomeWhy`).

  Live check on a scratch copy of the primary data (collect of 2026-11-23 04:04 UTC):

  | Number | Before (live, 2026-11-23 00:57 collect) | After | Why |
  |---|---|---|---|
  | `areview.coverage` Failed TCs triaged | 56 / 61 | 56 / 56, 5 left out | rule 1: the 5 MultiJob parents |
  | `areview.fallback` Failed TCs the pipeline gave up on | 13 / 61 | 6 / 32, 29 left out | rules 1-2 (5 MultiJob, 24 IMAGE); rule 5 (the re-run gave BCIN-9446_02 a PASS and TC97485_18 a FAIL SCRIPT) |
  | `areview.field-completeness` | 3 / 26 | 16 / 26 | rules 4-5 (TC83617 and BCIN-9446_02 among the new hits) |
  | `areviewhand.conclusive` Hand checks that reached a verdict | 18 / 26 | 20 / 26 | rule 5 |
  | `areview.prod-precision` | 6 / 18 | 6 / 20 | rule 5: the two re-run verdicts (PASS, FAIL SCRIPT, both not product) settle those possible-prod calls as false prod calls |
  | `areview.image-precision` | 2 / 2, 22 pending | 2 / 2, 22 pending | unchanged until answered; 10 new cards (one per TC) |
  | `fix.success` | 32 / 91, 40 pending | 32 / 91, 40 pending | unchanged; every fix unit now shows its PR, dates and why |
  | Needs your input | 9 cards | 19 cards | rule 3 |

  0 console errors; screenshots `output/playwright/harness-scorecard/amf-*.png` (desktop and 390 px).

  Sign-off for this amendment:
  - [x] I checked the rule changes and the moved results above, and they are right.
  - Corrections needed (if any): none
  - Signed: the owner (sign-off given in the session chat)  Date: 2026-11-23

- **2026-11-24 amendment: Feature delivery tab (SPEC-feature-delivery.md, owner-approved 2026-11-24, built T1–T7 plus
  T5b; review amendments in its § 14). Waiting for the owner's signature.** No number in the pinned answer-key tables above
  moves (`answerKey.test.mjs` unchanged): this adds a new function, `feature-delivery`, with its own lanes and metrics.
  The golden case is BCIN-6386, frozen as fixtures from live Jira and GitHub of 2026-11-24.

  Rules (spec § 2–§ 5, § 14):
  1. **Population per release:** Jira `Feature` with one of the 13 configured QA owners, plus `Story` with Intent =
     Enhancement Request whose assignee or QA owner is one of them, in `Release version` = the release (26.12 is the
     baseline). Releases are added, removed and synced on the tab or with `run.sh delivery-release`; a release freezes
     90 days after its release date (Sync now still re-reads it).
  2. **Lead time:** first In Progress → first Done or Validated; stages dev / waiting for QA / validation; never estimated.
  3. **Rework:** every defect parented by the family or linked to the feature, resolved Done; time = created → the latest
     merged PR whose title carries the key (Jira resolution date when no PR); fixer = MOSS / by hand with MOSS PR closed /
     by hand, no MOSS PR / both / no PR found. Totals count each defect once.
  4. **Wasted MOSS PRs:** MOSS PRs on defects resolved anything but Done.
  5. **Why MOSS PRs were closed:** defect not valid → replaced (a person's PR merged after the close, or MOSS's own other
     merged PR, owner 2026-11-24) → your answer → asked in Needs your input.
  6. **R1:** Regression = Yes among family defects created before delivery. **R2:** delivered features with a Regression =
     Yes defect attributed at or after delivery. **Customer defects:** created ≥ 2026-10-01 (or the release's earliest In
     Progress, if later), mapped by a validated introducing PR (causation) or a Jira parent / link (jira); a release-bucket
     parent never counts. **Attributions checked:** a sample of 5 features, every attribution a card.

  Live check on a scratch copy (collect of 2026-11-24 10:55 UTC, `delivery@26.12` ok, 201 Jira and 25 GitHub calls on a
  re-sync; the first GitHub read was 109 searches):

  | Number | 26.12 |
  |---|---|
  | Features | 56 (50 Feature, 6 ER story); 646 defects; 559 PRs |
  | `delivery.lead-time` | median 14.9 d, p75 25.3 d, n 45, 7 pending, 4 left out (no In Progress) |
  | Stages dev / waiting for QA / validation | 8.0 d (n 50) / 1.8 d (n 47) / 4.7 d (n 46) |
  | `delivery.loop-backs` | 5 of 56 features |
  | `rework.count` | 439 resolved Done, 101 unresolved, in 41 of 56 features |
  | `rework.time` | median 1.9 d, p75 4.0 d, n 439 |
  | `rework.by-fixer` | MOSS 50 · by hand, MOSS PR closed 18 · by hand, no MOSS PR 229 · both 4 · no PR found 138 |
  | `moss.wasted` | 10 / 97 MOSS PRs (10 pending) |
  | `moss.close-reason` | 30 closed MOSS PRs: replaced 13, defect not valid 7, asked 10 |
  | `regression.during-test` (R1) | 18 / 639 (2.8%) |
  | `regression.after-delivery` (R2) | 2 / 49 delivered (BCDA-12220 ← BCDA-12528, BICP-50 ← BICP-114; jira), 7 pending |
  | `customer.by-feature` | 2 mapped (jira), 149 not mapped, of 151; causation 1 valid file (BCVE-10283), not a 26.12 feature |
  | `attribution.checked` | nothing to measure yet; the first sample (4 features, 5 cards) waits for your answers |
  | BCIN-6386 | lead 10.8 d; 14 defects, rework 6 (MOSS 5, by hand with MOSS PR closed 1); wasted 5 / 12; R1 0 / 14 |

  0 console errors; screenshots `output/playwright/harness-scorecard/fd-*.png` (desktop and 390 px).

  Sign-off for this amendment:
  - [x] I checked the rules and the 26.12 numbers above, and they are right.
  - Corrections needed (if any): none
  - Signed: the owner (sign-off given in the session chat)  Date: 2026-11-24


- **2026-11-26 amendment: Feature delivery T8, blame attribution (SPEC-feature-delivery.md § 15; the owner said go on
  2026-11-26).** No number in the pinned answer-key tables above moves
  (`answerKey.test.mjs` unchanged). Signed by the owner 2026-11-26. Method 3 can only add mappings to `customer.by-feature` and R2, and a customer
  defect left unmapped now says what blame found.

  Rules (§ 15):
  1. **Population:** the release's customer defects that have a resolution and are not family defects (106 on 26.12).
  2. **Fix PRs:** merged PRs whose title carries the key (the § 5.1 search and cache), at most 5 per defect.
  3. **Lines to blame (SZZ):** the lines each fix PR removes or replaces, blamed at its merge base. An insertion
     blames nothing; tests, lock files, docs and added files are left out.
  4. **Map:** a blamed change counts only if it was committed before the defect was created. Its keys (PR title,
     else commit headline) reach a feature through the family, or through a family defect. The feature with the
     most lines wins. Blame comes after causation and jira, and R2 keeps its date rule.
  5. **Reads:** read-only, one PR at a time, at least 1 s between GraphQL calls, cached per merged PR. A failure
     leaves the stored row and makes the receipt partial.

  Real check on a scratch copy of the live ledger (collect 2026-11-26 03:44 UTC, `delivery@26.12` ok, 62 fix PRs
  blamed from scratch in about 10 min; a re-sync makes no blame calls):

  | Number | Before T8 | After T8 |
  |---|---|---|
  | Blame rows | — | 106: blamed 18, no merged fix PR 78, no line to blame 10 |
  | `customer.by-feature` | 3 mapped (jira), 149 not mapped | 4 mapped (jira 3, blame 1), 148 not mapped, of 152 |
  | `regression.after-delivery` (R2) | 2 / 52 | 2 / 52 (no blame hit created after delivery) |
  | Unmapped customer defects, blame outcome | — | not fixed yet 44; no merged fix PR 77; no line to blame 10; changes found but no 26.12 family key 13; only changes made after the defect was created 4 |

  Hand checks:
  - **BCDA-12236 → BCVE-10211 (blame): plausible, weak.** The customer regression is about dashboard layout and
    fonts changing after upgrades. Its fix (exportservice#1441) adds a Chrome font-render-hinting setting. 1 of
    its 6 replaced lines (`"puppeteer@25.15.0"` in package.json) was last touched by BCVE-10667, "Upgrade
    puppeteer to 25.15", which is in the Q4 Puppeteer-upgrade feature. The other 5 lines lead to changes with no
    26.12 key. The "Did BCVE-10211 cause BCDA-12236?" sample card is the place to judge it.
  - **BCSA-6109 (found and fixed during the check):** the first rule also blamed the line above an insertion. That
    sent this JWT / user-group defect to the Google Maps feature: its fix appended a server setting right after
    the Mapbox entry. The rule is now SZZ (insertions blame nothing), and the defect is unmapped. Its replaced
    lines lead to US621305, which has no Jira key.
  - **BCFR-6424** (spike): its fix's line was last touched by BCFR-3422, which is not a 26.12 feature. It is
    unmapped, with that as the reason.

  0 console errors. Screenshots: `output/playwright/harness-scorecard/fd-blame-{tiles,units}-{desktop,mobile}.png`.

  Sign-off for this amendment:
  - [x] I checked the rules and the 26.12 numbers above, and they are right.
  - Corrections needed (if any): none
  - Signed: the owner (sign-off given in the session chat)  Date: 2026-11-26
