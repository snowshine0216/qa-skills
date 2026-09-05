# What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?

Type: research
Status: resolved
Blocked by:

## Question

On live Jira, for the full Customer Defect population (`issuetype = Defect`, Affected Customers `cf[10355]` not empty, project in `BCFR, BCED, BCDA, BCVE, BCIN`, **no** `statusCategory != Done` filter), which fields already carry:

1. **Surface** — components, labels, a custom field, summary conventions, or nothing reliable.
2. **Regression** — a field, label, or issuetype distinct from Executive Escalation (`customfield_10126`). Check whether Customer Defect Analysis `changeStatus` is ever written back to Jira.
3. **RCA / category** — custom fields, structured comment headings, Latest Status (`customfield_10050`), or only free text.
4. **Clocks** — created, resolution date, status-category changelog to Done, Fix Version vs Defect Release (`customfield_10422`), first-comment, assignee changes.

Answer from Jira field catalog + a bounded sample of issues (keys and field *names/values that are not customer text*). Cite field ids. Do not dump descriptions, comments, customer names, or ServiceNow case ids.

Do not recommend a dashboard policy. Facts only.

## Answer

On live Jira (population ≈936: Defect, `cf[10355]` nonempty, projects BCFR/BCED/BCDA/BCVE/BCIN, including Done):

1. **Surface** — no Surface field. Components are unused (0 on all five projects). Labels are common (741/936) but process/owner tags, not a surface vocabulary. Platform / Product Pillar / Certified Platforms are empty. Summaries have no closed prefix convention. Project key is the only complete product-area split.

2. **Regression** — `customfield_10040` Regression (Yes/No/TBD/Found by new feature testing) is populated on every issue and is distinct from Executive Escalation `customfield_10126`. There is no Regression issuetype or `regression` label. Customer Defect Analysis `changeStatus` is **not** written back to Jira fields; publish only posts comments. Five issues have `changeStatus` as inline comment text under heading `Regression assessment`; those values do not match `customfield_10040`.

3. **RCA / category** — no RCA/Root Cause field. `customfield_10043` Issue Category is a defect-class select (580/936). `customfield_10052` Finding Source is origin-of-finding (928/936). Latest Status `customfield_10050` is free-text ADF paragraphs (416/936), not headings. Comment headings are not one RCA schema.

4. **Clocks** — `created` always present. `resolutiondate` on 845/936 (2 Done issues lack it). First-to-Done is changelog `status` → `Done`, not `statuscategorychangedate` (last category change). Release `customfield_10422` and Fix Version are usually the same version name (3/50 newest mismatched); catalog name is Release, not Defect Release. First-comment time is `comments[0].created`. `[CHART] Date of First Response` is null on REST payloads. Assignee changes are changelog `assignee` items.

Findings: [`.scratch/customer-defect-trends/research/01-jira-fields-for-surface-regression-rca.md`](../research/01-jira-fields-for-surface-regression-rca.md)
