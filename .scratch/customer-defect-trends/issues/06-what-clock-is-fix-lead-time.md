# What clock is fix lead time?

Type: grilling
Status: resolved
Blocked by: 01

## Question

The destination charts **fix lead time per Defect Release**. What interval, and how is it aggregated?

Decide:

1. **Start** — Jira `created`; first customer/support comment; entered In Triage; or Escalated timestamp.
2. **End** — statusCategory becomes Done; Resolution date; Defect Release set to a named train; or a “Fixed” resolution only (exclude Cannot Reproduce / Won’t Do).
3. **Open tickets** — exclude from lead time; show as in-progress; or treat “now” as the end (age, not lead time).
4. **Aggregate** — median, p75, mean, or all three. Per Defect Release, split Escalated vs not (and regression vs not if that split is on).
5. **Waiting time** — subtract waiting-on-customer / waiting-on-support if changelog can see it, or ignore.

Lead time is a manager signal about how long Customer Defects take to close, not a CSS SLA clock unless we explicitly choose that.

Jira census ([What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?](01-jira-fields-for-surface-regression-rca.md)): `created` always present. `resolutiondate` on 845/936 (2 Done issues lack it). First-to-Done is changelog `status` → Done, not `statuscategorychangedate` (that is the *last* category change). Release vs Fix Version usually match. First-comment time is `comments[0].created`. Charting Date of First Response is null on REST. Ticket is unblocked.

Live clock facts (field-only `/search/jql` over all 936, 2026-09-04; counts and field *names* only):

- **Statuses** (complete): Done 847, To Do 52, In Progress 34, Ready For Validation 3. No waiting-on-customer / waiting-on-support workflow status.
- **Resolutions** (complete): empty 91 (89 open + 2 Done), Done 458, Duplicate 90, Workaround 82, Will Not Fix 75, Not Reproducible 70, Resolved By Customer 66, Vendor Action 4. There is **no** `Fixed` resolution. Editmeta also lists unused `Fixed By Vendor`.
- **Open issues never have a resolution** (0). `resolution = Unresolved` in JQL is the empty-resolution set, not a stored name.
- **In Triage** is a query, not a timestamp. No entered-In-Triage field on the 936. Escalated has no dedicated clock (Yes or empty); a first-Yes time would be changelog of `customfield_10126`.
- **Waiting clocks that look usable are not:** Service Desk SLA `Time to resolution` / `Time to first response` (`cf[10725]`/`cf[10726]`) JQL-empty 0; REST returns a permission-error object, not an interval. `[CHART] Time in Status` JQL 845, REST null (same trap as Date of First Response). Case Status (`cf[10128]`) is ServiceNow-ish (C7 Closed 484, C5 Dev Evaluation 113, empty 173, …) — not a waiting-on-customer pause. Merge Date 35/936.
- Setting Defect Release is **not** close: changelog shows Unscheduled → named-train moves on still-open and Done tickets.

## Answer

[[Fix lead time]] is elapsed **calendar** time from Jira `created` to the **first** changelog `status` transition into a Done-category status (name `Done` in this corpus). Fallback: `resolutiondate` when that transition is missing (2 Done tickets). Not `statuscategorychangedate` (last category change; moves if the ticket leaves Done). Not Defect Release set to a named train (scheduling — Unscheduled → train happens on still-open tickets). Not first-comment time, In Triage entry, or Escalated-at.

**Who is in the set.** Currently Done Customer Defects, **every resolution**: Done, Duplicate, Workaround, Will Not Fix, Not Reproducible, Resolved By Customer, Vendor Action, and the two Done tickets with no resolution. There is no `Fixed` resolution. Open tickets (`statusCategory != Done`) are **excluded** from lead time — they still belong in volume / ranking / still-open count. Still-open count is a separate page number, not a lead-time point ([What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md)).

**Waiting.** Not subtracted. No waiting-on-customer workflow status; Service Desk SLA and charting Time-in-Status clocks are unusable on REST; Case Status is ServiceNow state, not a pause.

**Aggregate.** Median and p75 of those intervals, **per Defect Release**. Mean is not a v1 series. Each Done ticket still carries Escalated and [[Regression]] bits so later splits can use them; chart composition of those splits is [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md). Which Defect Releases and window is [Which Defect Releases and time window does the spec cover?](08-which-releases-and-time-window.md).

A currently-Done ticket that previously left Done still uses **first**-to-Done, not last.

Operator approved Q1=1, Q2=1, Q3=1, Q4=1, Q5=1, Q6=2 (2026-09-04).

## Comments

- Q1–Q6: operator approved all recommended answers (`created`; first-to-Done + `resolutiondate` fallback, calendar elapsed; every Done resolution; exclude open; ignore waiting; median + p75).
