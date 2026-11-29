# Automation review tab: progressive disclosure (owner, 2026-11-29)

The tab showed every metric at the same weight. It now leads with the few numbers the owner reads first and
folds the rest away. Every fold can still be opened, down to the TC.

## D1 Top counts
Three counts, in this order:
- **Defects AI discovered**: ai-discovered and Regression = Yes.
- **Jobs reviewed**: distinct Jenkins jobs in the daily summaries, with pipeline runs and failed TCs as the sub-line.
- **Hand repros done (by TC)**: distinct TCs with a hand verdict, with the number of hand checks as the sub-line.

## D2 Metric focus + drill
A section shows its **focus** metrics in full: the tile beside a pipeline → job → TC drill (`/api/areview-drill`).
The drill is the metric's own units grouped, so every level adds up to the tile (k = hits, n = settled).
Its other metrics sit in one collapsed **More** fold. Each one is a row that opens into the same tile and drill.

| Section | Focus | More (collapsed) |
|---|---|---|
| Product issue classification | prod-precision, prod-recall-observed | the other 8 |
| Product issue confirmation | areviewhand.conclusive, areviewhand.product-recall-observed | product-precision, blocked-by-scope |
| Defect filing | defect.precision, defect.count (pipeline workflow) | — (the defect lists fold away) |

A defect is placed under the pipeline and job of the pipeline TC that names it (the TC's jiraKeys, else the
ticket's tcIds). A defect with no such TC goes under "(no pipeline TC)".
A TC row in the drill shows its fail frequency (failed ÷ reviewed rounds) from `/api/tc-fail-frequency`.
That merges the old **By pipeline** and **Review metrics by pipeline** tables into the drills.

## D3 Cost · time · model
- Models: a skill's models also come from the paying attempts of its task-metric records (not only from the
  success units, which carry no model on this tab). `none` (a rule, no LLM) is not a model.
- **By pipeline** table: one row per pipeline (All first), with records, cost coverage, USD/run, USD/success,
  AI time/run, attempts, retry share and people minutes. It replaces "Cost, attempts and retries by pipeline".
  A row's **Records** button filters the records table to that pipeline.
- **Records behind this**: one row per record × stage (analyze / hand check / file, by attempt kind), with that
  stage's attempts, cost and time; first or retry (an attempt n > 1). Filter by pipeline, day, stage or attempt,
  10 rows a page.
- **Same-day re-runs** (issue #1307): a `-N` run (`grid:2026-11-26-2`) keeps its records in Spend and in the
  records table, its rows marked `re-run of <base run>`. For first / retry, `areview.attempts-mean` and
  `areview.retry-cost-share`, a job × TC of the re-run is the same case as that job × TC of the base run: its
  attempts follow the base run's, so they are retries. METRICS-CATALOG.md "Same-day re-runs" holds the rule.
- Then Per skill, Turnaround, Cost by stage and TC fail frequency.

Opened folds stay open across a table sort, filter or page.
