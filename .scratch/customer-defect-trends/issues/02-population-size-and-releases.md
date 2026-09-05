# How large is the full Customer Defect population, and which Defect Release values exist?

Type: research
Status: resolved
Blocked by:

## Question

Count the full Customer Defect population on live Jira:

```
issuetype = Defect
AND cf[10355] IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
```

No status filter. No Unscheduled/Escalated membership filter.

Report aggregates only (no issue keys required unless a release name is ambiguous):

- Total keys.
- Split by `statusCategory` (open vs Done).
- Split by Executive Escalation = Yes vs not.
- Split by Defect Release (`customfield_10422`) name, including Unscheduled, empty, and the ten most common named trains.
- Rough created-date span (min/max year or quarter).

Compare, as a fact, to Customer Defect Triage’s open In Triage query (Done excluded, Escalated-or-Unscheduled clause) so later tickets know how much wider this corpus is.

Sanitize: counts and release *names* only. No summaries, customers, or comments.

Do not recommend a time window. Facts only.

## Answer

Live Jira as of 2026-09-04T03:03:04Z: **936** Customer Defects (`issuetype = Defect`, `cf[10355]` not empty, projects BCFR/BCED/BCDA/BCVE/BCIN, no status or Unscheduled/Escalated filter). **847 Done / 89 open**. Executive Escalation Yes **112**, not Yes **824** (all empty). Defect Release: Unscheduled **31**, empty **12**, **34** named trains (**893**); most common named: Never 242, Urgent Research 99, then 26.07 43, 26.09 37, 25.12 36, 26.04 35, 25.09 32, 26.08 30, 26.06 29, and a 10th-place tie 25.06 / 26.02 at 27 each. Created **2025-07-21 through 2026-09-03** (2025 Q3–2026 Q3). Triage open In Triage query (Done excluded, Escalated-or-Unscheduled-or-empty) is **27**; this corpus is **34.7×** that query (open-only Customer Defects are **3.3×** it).

Findings: `.scratch/customer-defect-trends/research/02-population-size-and-releases.md`
