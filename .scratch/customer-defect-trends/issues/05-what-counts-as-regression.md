# What counts as a regression Customer Defect for the dashboard?

Type: grilling
Status: resolved
Blocked by: 01, 03

## Question

The destination includes a **regression statistic** on the full Customer Defect population. What counts?

This is **not** qa-browser-test Product defects. It is a dimension of Customer Defects, like Escalated.

Candidate definitions:

- Customer Defect Analysis `changeStatus`: `proven-regression` only, or proven+`suspected-regression`.
- A Jira field or label (only if research found one that is actually populated).
- Comment/RCA text mining (“regressed after 25.xx”).
- Repeat Customer Defect on the same feature after a fix (reopen or new key).

Decide:

1. The predicate (one of the above, or a combination with precedence).
2. Whether every chart splits Escalated × regression, or regression is its own chart (count and rate per Defect Release / surface).
3. What happens when regression evidence is missing (`unresolved` / `no-regression-evidence` / unlabeled) — a third bucket, or lumped with non-regression.

Chart composition (item 2) moved to [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md). Regression is Jira-as-is; [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md) no longer assigns Regression.

## Answer

**Regression** := the Jira **Regression** field (`customfield_10040`, single-select) has value **Yes** (option id `10020`). Same shape as Executive Escalation.

Not Yes — including **No**, **TBD**, **Found by new feature testing**, and empty — is not Regression. No third bucket. No Customer Defect Analysis `changeStatus`, no comment mining, no qa-browser-test Product defect.

This is a chart split, not a membership gate: the population stays every Customer Defect; Regression vs not is a dimension like Escalated.

Live check (approximate-count, full Customer Defect JQL): Yes 88, No 775, empty 0, other values 73 (TBD / Found by new feature testing in sample). Field catalog: one match, name `Regression`, id `customfield_10040`. Sample Yes key: BCIN-9765.

Operator: “regression means for jira ticket the regression field is yes.”
