# Which operator-JQL tickets are missing from live membership or no-progress?

Type: research
Status: resolved
Blocked by:

## Question

Compare live Jira against Customer Defect Triage ingest/dashboard. The operator’s membership JQL (no 14-day clause) is:

```
status != Done
and type = Defect
and "affected customers[paragraph]" IS NOT empty
and "Executive Escalation[Dropdown]" IS empty
and "Release[Version Picker (single version)]" IN (empty, "Urgent Research", Unscheduled)
and project IN ("BI-Framework CTC", "BI-Modeling Editors CTC", "BI-Dashboards CTC", "BI-Visualizations CTC", "BI-Integrations CTC", "BI-SecAuth CTC", QA-Consumption)
and labels NOT IN (lizhu_Q3, yaoli_Q3, shuanwang_Q3, sxiong_Q3, pchen_Q3, xuyin_Q3, xuezhang_Q3, bizhu_Q3, bxu_Q3, yatong_Q3, miyan_Q3, yihu_Q3)
ORDER BY project DESC, "cf[10422]" ASC, priority DESC, summary ASC
```

Live open JQL (six keys) is Defect + `statusCategory != Done` + customers not empty + `project IN (BCFR, BCED, BCDA, BCVE, BCIN, BCSA)` + `(escalation = Yes OR release = Unscheduled OR release IS EMPTY)`. Stale fetch is the same Defect/customers/projects plus `updated <= -14d` (no release/escalation/Urgent Research/Q3/QA-Consumption). Production no-progress tags `fields.updated`, not meaningful progress. Default Live hides stale-only scheduled rows.

Return:

1. Keys in the operator JQL that are absent from the latest hour projection (`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/runtime/hours/` newest `projection.json`).
2. For each missing key: likely cause (QA-Consumption, Q3 label, Urgent Research not in open JQL, `updated` within 14d, `status` vs `statusCategory`, hidden on live but present on `?view=no-progress`, other).
3. Keys on the no-progress tab that the operator JQL would **exclude** (escalated Yes, Q3 label, other releases).
4. Whether Jira `labels NOT IN (...)` dropped unlabeled issues (quote the actual search result count vs `labels is EMPTY OR labels NOT IN (...)`).

Do not change code. Cite JQL run evidence and projection path/hour.

## Answer

Hour `run-2026-08-27T11-30` (31 projection rows). Operator JQL returned **23** keys; **19 are absent** from the projection. All 19 are `Release = Urgent Research`, escalation empty, live-six project, **updated inside 14 days**. Live open JQL does not include Urgent Research; stale `updated <= -14d` misses them.

QA-Consumption (`QAC`) is a valid project and matched **0** keys. `status` vs `statusCategory` did not explain any miss.

Verbatim `labels NOT IN (…Q3)` dropped unlabeled: **23 vs 48** (`labels is EMPTY OR labels NOT IN`). Overlay must use the EMPTY OR form.

**7 of 8** no-progress projection keys would be excluded by verbatim operator JQL: 5 unlabeled (NULL trap), 1 `yaoli_Q3` (`BCDA-10854`), 1 release `26.12` (`BCSA-4762`). `BCSA-4944` is in both (stale-only Urgent Research; hidden on default Live).

The 19 missing keys are a **membership** hole (fresh Urgent Research), not a 14-day clock miss. Four `nwang_Q3` BCSA Urgent Research keys are in operator JQL because `nwang_Q3` is not in the exclusion list.

Findings: [02-operator-jql-missing-keys.md](../research/02-operator-jql-missing-keys.md) on `research/cdt-ops-02-jql-missing-keys` (`4f0e4eef566104d88c45c8fb440d50babc90b1f0`).
