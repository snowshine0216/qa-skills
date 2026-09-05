# What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?

Ticket: `.scratch/customer-defect-trends/issues/01-jira-fields-for-surface-regression-rca.md`

Queried: 2026-09-04 against live Jira `https://strategyagile.atlassian.net`. Population is the full Customer Defect set (open and Done): no `statusCategory != Done` filter.

## Methods

Population JQL (also used as the prefix of every occupancy JQL):

```
issuetype = Defect AND cf[10355] IS NOT EMPTY AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
```

Commands (credentials via `skills/jira-cli/scripts/lib/jira-env.sh`; REST via `/rest/api/3`):

- `GET /field` — catalog, 182 fields. Compact dump: `/tmp/cdt-research-01/fields-compact.json`.
- `POST /search/approximate-count` — occupancy. Counts below are Jira approximate counts.
- `POST /search/jql` — bounded issue samples (`maxResults` 10–50).
- `GET /issue/{key}/editmeta` — allowed values on a live Defect (`BCIN-9765`). Field-context endpoints returned HTTP 403.
- `GET /issue/{key}/comment` — heading titles and axis-token presence only; comment bodies and customer text not retained.
- `GET /issue/{key}/changelog` — field names, status transitions, assignee/regression/release items.
- `GET /project/{key}/components` — BCFR, BCED, BCDA, BCVE, BCIN.

Repo sources (write-back and known field ids):

- `skills/customer-defect-triage/config/jira-source.json`
- `docs/design/customer-defect-triage/stage-1-data-fidelity.md`
- `skills/customer-defect-analysis/references/classify.md`
- `skills/customer-defect-analysis/references/jira-comment.md`
- `skills/customer-defect-analysis/references/publish.md`
- `skills/customer-defect-analysis/scripts/lib/publish/attach-comment.mjs`
- `skills/customer-defect-analysis/scripts/lib/publish/attach-and-comment.sh`

Samples (keys only):

- Updated-desc 25: `BCVE-10034`, `BCIN-9765`, `BCED-7224`, `BCED-7229`, `BCIN-9759`, `BCIN-9758`, `BCDA-11479`, `BCFR-3834`, `BCED-7209`, `BCFR-6192`, `BCFR-6171`, `BCIN-9749`, `BCVE-10125`, `BCVE-9934`, `BCIN-8660`, `BCFR-6009`, `BCVE-9108`, `BCED-7235`, `BCVE-10329`, `BCVE-10051`, `BCDA-10743`, `BCDA-10197`, `BCED-7200`, `BCVE-10332`, `BCDA-11474`
- Done by `resolutiondate` desc 10: `BCIN-958`, `BCDA-2714`, `BCVE-10125`, `BCDA-10743`, `BCVE-9857`, `BCVE-9337`, `BCVE-10242`, `BCVE-10019`, `BCVE-9883`, `BCVE-9836`
- Created-asc 20 (oldest): `BCFR-5`, `BCDA-5870`, `BCED-98`, `BCIN-158`, `BCIN-172`, `BCDA-7351`, `BCDA-2952`, `BCIN-176`, `BCDA-2948`, `BCIN-178`, `BCDA-2953`, `BCDA-2947`, `BCFR-3052`, `BCIN-181`, `BCDA-5833`, `BCDA-5811`, `BCDA-8616`, `BCED-1993`, `BCVE-392`, `BCDA-5713`
- `comment ~ "changeStatus"` (5): `BCDA-11474`, `BCIN-9765`, `BCIN-9758`, `BCVE-10329`, `BCVE-10332`
- Changelog keys: `BCVE-10125`, `BCIN-958`, `BCVE-10034`, `BCDA-11474`, `BCVE-9836`, `BCED-7229`

Population approximate-count: **936** (Done 847, not-Done 89).

Sanitization: no descriptions, comment bodies, customer names, emails, or ServiceNow case ids. Option values, labels, component names, version names, heading titles, field ids, and counts only.

---

## 1. Surface

Nothing in the catalog is named Surface.

**Components (`components`)** — not used.

- All five projects return 0 project components (`GET /project/{key}/components`).
- Population `component is not EMPTY`: **0**.
- Defect editmeta on `BCIN-9765`: Components is editable but `allowedValues` length 0.

**Labels (`labels`)** — often present, not a surface vocabulary.

- Population nonempty: **741 / 936**.
- Updated-desc 25 distinct labels are process/owner/agent/migration tokens (`QE_Cust_Defect`, `xuyin_Q3`, `auto-fix-attempted`, `MovedFromLibraryCTC`, …).
- Surface-like label occupancy on the population: `Dashboards` 3, `Filters` 1; `Library`, `Report`, `Workstation`, `iOS`, `Android`, `Visualization`, `Grid`, `Dossier`, `Hyper`, `BIWeb`, `Web` all 0.
- Labels-only 50 oldest + 50 newest: 53 distinct names; top are `Title_Reviewed` (31), `QE_Cust_Defect` (16), `Crash_Pattern_TBD` (13), owner-quarter tags, `Moved_DoneInLibraryCTC` / `MovedFromLibraryCTC`. Not a closed product-surface set.

**Custom fields that look surface-like — empty on this population, absent from Defect editmeta:**

| Field id | Catalog name | Population nonempty |
|---|---|---|
| `customfield_10884` | Platform | 0 |
| `customfield_10224` | Certified Platforms | 0 |
| `customfield_10046` | Product Pillar | 0 |
| `customfield_10388` | Focus Areas | 0 |

**Summary** — no reliable convention in the updated-desc 25.

- 3/25 start with an ad-hoc bracket prefix (date/patch/abbreviation). Prefixes are not a closed surface list. Full summaries not retained.
- Informal product words appear inside free-text summaries (`dashboard`, `grid`, `library`, `workstation`, …) as English, not a field.

**Project (`project`)** — always populated. Sample split: BCVE 7, BCIN 5, BCED 5, BCDA 4, BCFR 4 in the updated-desc 25. This is the five-project membership key, not a per-ticket surface token.

**Build Number (`customfield_10044`)** — populated **934 / 936** as a short-text field. Changelog display name on `BCIN-958` is `Found in Build`. Values in the updated-desc 25 are opaque strings (mostly length 27–33, one length 7), not a surface enum.

---

## 2. Regression

There **is** a Jira field named Regression, distinct from Executive Escalation.

**`customfield_10040` Regression** — single-select. Catalog type `option`. Editmeta allowed values on `BCIN-9765`: `Yes`, `No`, `Found by new feature testing`, `TBD`.

Population occupancy (sums to 936):

| Value | Approximate count |
|---|---|
| Yes | 88 |
| No | 775 |
| TBD | 53 |
| Found by new feature testing | 20 |

Changelog items use field name `Regression` / `customfield_10040`. Observed transitions: `TBD → No` (`BCVE-10125`, `BCIN-958`, `BCVE-10034`), `TBD → Yes` (`BCED-7229`), `TBD → Yes → No` (`BCDA-11474`), `TBD → No → Yes` (`BCVE-9836`).

**Not a regression field:**

- **Issue type.** Population is `issuetype = Defect` only. Editmeta `issuetype.allowedValues` = `['Defect']`. No Regression issuetype. (Other issue types can have `cf[10355]` filled: approximate-count 4989 outside this population.)
- **`customfield_10126` Executive Escalation.** Separate select. Editmeta allowed values: `Yes` only. Population nonempty = `= "Yes"` = **112**. Empty means not escalated.
- **`customfield_10225` Test Category.** Populated **934 / 936**, value `Acceptance` on all 25 updated-desc issues and all 50 newest. JQL `cf[10225] = "Regression"` = 0. Absent from Defect editmeta on `BCIN-9765` (present on the issue payload; not edited in sampled changelogs).
- **Labels.** `labels = regression` and `labels = Regression` = 0. `Regression_Agent` = 10 (agent tag, not the field). `summary ~ "regression"` = 0.

**Customer Defect Analysis `changeStatus` is not written back to a Jira field.**

Repo:

- `changeStatus` lives on `analysis/causation.json` with values `proven-regression` / `suspected-regression` / `no-regression-evidence` / `unresolved` (`skills/customer-defect-analysis/references/classify.md:38-45`).
- Publish POSTs attachments and a wiki **comment** only (`attach-comment.mjs` `commentUrl` → `/rest/api/2/issue/{key}/comment`; `attach-and-comment.sh` has no issue-field PUT).
- Draft contract headings are `How to reproduce in-house`, `Workaround`, `Classification and causal evidence` (`jira-comment.md:9-21`). Renderer emits an `Axes:` line with `scopeDomain` / `changeStatus` / `causalStatus` (`causal-renderer.mjs`).

Live catalog: no field named `changeStatus`, `scopeDomain`, or `causalStatus`.

Live comments (JQL `comment ~ "changeStatus"`): **5** issues, listed above. Those five have heading tree:

- H2: `In-house reproduction and regression investigation`
- H3s include `Environment and fixture`, `Detailed reproduction steps`, `Actual result`, `Expected result`, `Code-path findings`, `Deployment lineage`, `Regression assessment`, `Recommended next engineering checks` (plus occasional extras: `Previous-version control arm`, `Network findings`, `Discriminating control`, `Candidate fix assessment`).

The tokens `scopeDomain`, `changeStatus`, and `causalStatus` appear as **inline labels under `Regression assessment`**, not as custom fields. Observed token values on those five (not always the classify.md enum): `product-code`; `suspected-regression`; `no-regression-evidence`; `not-regression-on-available-evidence`; `proximal-mechanism`; plus free-text after the token that is not an enum member.

The current skill H2 `Classification and causal evidence` matches JQL on **1** issue (`BCIN-9758`); that issue’s ADF headings were still the investigation tree above, not that H2.

`changeStatus` comment text and `customfield_10040` do not match:

| Key | Comment token (from ADF text nodes) | `customfield_10040` |
|---|---|---|
| `BCIN-9765` | `suspected-regression` | Yes |
| `BCIN-9758` | `suspected-regression` (JQL also hits `proven-regression` on this key) | Yes |
| `BCVE-10329` | `no-regression-evidence` | No |
| `BCVE-10332` | `not-regression-on-available-evidence` | No |
| `BCDA-11474` | `changeStatus` present; value not a classify.md enum member | changelog `TBD → Yes → No` |
| `BCDA-10771` | JQL `comment ~ "proven-regression"` | No |

Population comment-token approximate-counts: `proven-regression` 2, `suspected-regression` 4, `no-regression-evidence` 16, `scopeDomain` 5, `changeStatus` 5.

---

## 3. RCA / category

No catalog field named RCA or Root Cause.

**Structured selects (not RCA write-back from Customer Defect Analysis):**

**`customfield_10043` Issue Category** — select. Population nonempty **580 / 936**. Absent on 356. Editmeta allowed values (16): Performance, Security, Stability, Functionality, Diagnostics and Errors, Data, Deployment, Scalability, Infrastructure, Upgrade and Compatibility, Accessibility, Certification, Inconsistent Behavior, Internationalization, Operational, Usability.

Nonzero population counts:

| Value | Count |
|---|---|
| Functionality | 403 |
| Operational | 73 |
| Stability | 54 |
| Deployment | 18 |
| Performance | 17 |
| Data | 6 |
| Security | 5 |
| Infrastructure | 2 |
| Diagnostics and Errors | 1 |
| Upgrade and Compatibility | 1 |

Usability / Compatibility / Documentation / Scalability / Accessibility / Certification / Inconsistent Behavior / Internationalization: 0 on this population (Compatibility/Documentation were guessed names; Compatibility is not in editmeta).

**`customfield_10052` Finding Source** — select. Population nonempty **928 / 936**. Origin-of-finding, not root-cause class. Nonzero: Other 741, Automatic Crash Reporting: Customer 128, Customer 29, Security: Customer 14, End to End 11, Automation 2, Customer Validation 1, Customer Visit 1, Security: Pen Test(Int) 1.

**Empty / unused category-like fields:** `customfield_10751` Category (JWM) 0; `customfield_10718` Work category 0; `customfield_10054` Verdict 0; `customfield_10225` Test Category is filled but constant `Acceptance` (see Regression).

**`customfield_10050` Latest Status** — textarea/ADF. Population nonempty **416 / 936**. On the updated-desc 25, 2 present (`BCED-7209`, `BCFR-6192`). Those two are ADF `doc > paragraph > text` only: **no heading nodes**. Free text, not a category enum. Body not retained.

**`customfield_10850` ENG Status** — textarea/ADF. Population nonempty **88 / 936**. 9/25 in the updated-desc sample; ADF paragraphs only. Changelog shows repeated ENG Status edits (`BCVE-10125` 9 items). Free text.

**Comments** — headings exist on some issues, not one RCA schema.

- Analysis-like comments (5 keys): structured investigation headings listed in §2; RCA/regression lives in the `Regression assessment` prose, not a field.
- `BCVE-10034` (29 comments): different heading set (`Reproduction Confirmed`, `Steps Observed`, `Expected vs Actual`, `Concerns / Caveats`, `Verification`, `Fix attempt N/3 — failed`, …).
- `BCVE-10125` (18 comments) and `BCFR-3834` (40 comments): **0** ADF heading nodes.
- Label `RCA_ONLY` appeared on oldest-sample `BCED-98` (and 2/100 in the labels sample). Not a field.

**`customfield_10128` Case Status** — ServiceNow-status candidate in the triage source contract (`jira-source.json:27-30`, `stage-1-data-fidelity.md:49`). Editmeta values `C1 - New` … `C7 - Closed`. Workflow/case state, not RCA. Changelog on sampled issues includes this field.

---

## 4. Clocks

**`created`** (system `created`, JQL `created` / `createdDate`). Present on every sampled issue (25 + 10 Done + 20 oldest). Datetime.

**`resolutiondate`** (catalog name Resolved, JQL `resolved` / `resolutiondate`). Population nonempty **845 / 936**. Done issues **847**; Done with `resolved is EMPTY`: **2** (`BCIN-958`, `BCDA-2714` in the Done sample — both `statusCategory=done`, `resolution=null`, `resolutiondate=null`). On Done issues that do have it, value is a datetime (e.g. `BCVE-10125` `2026-09-03T05:37:45.544-0400`).

**Status-category changelog to Done.**

- System field `statuscategorychangedate` / catalog **Status Category Changed** / JQL `statusCategoryChangedDate`. Present on all 25 updated-desc and all 20 oldest. It is the **last** status-category change, not the first transition into Done. On Done issues that also have `resolutiondate`, the two timestamps are milliseconds apart (`BCVE-10125` resolved `...45.544`, statuscategorychangedate `...45.642`). If the issue later leaves Done, this field moves (example path `BCVE-10034`: Ready For Validation → In Progress; never Done).
- Changelog `status` items carry from/to **status names**, not category keys. Sampled Done transitions: `Ready For Validation → Done` (`BCVE-10125`, same instant as resolution), `To Do → Done` (`BCIN-958`, no resolution item), `In Progress → Done` (`BCVE-9836`). First-to-Done requires scanning changelog for a to-status whose category is `done` (status name `Done` in this sample). Other sampled names: `To Do` (category `new`), `In Progress` / `Ready For Validation` (category `indeterminate`).
- `resolution` changelog item co-occurs with the Done transition when resolution is set (`BCVE-10125` to `Done`; `BCVE-9836` to `Duplicate`). Sampled resolution names: Done, Not Reproducible, Workaround, Will Not Fix, Duplicate.

**Fix Version vs Release (`customfield_10422`).**

- Catalog name of `customfield_10422` is **Release**, not “Defect Release”. Version picker. Triage source contract: `jira-source.json:17-20`, `stage-1-data-fidelity.md:50`.
- Population: Release nonempty **924**, empty **12**. `fixVersion` nonempty **923**, empty **13**. Affects versions (`versions` / `affectedVersion`) nonempty **0**.
- Release names on Defect editmeta (51), including numbered trains (`26.10`, `25.08`, …) and buckets `Never`, `Patch`, `Roadmap`, `Unscheduled`, `Urgent Research`. Population: Unscheduled 31, Never 242.
- Updated-desc 25: Release name equals the single Fix Version name on every issue. Newest 50: **47 equal, 3 mismatch** (`BCVE-10230` Release `Unscheduled` / fix `Urgent Research`; `BCDA-11384` `Urgent Research` / `26.09`; `BCFR-6187` `Urgent Research` / `Unscheduled`). Oldest 20: two with Release empty and fix `25.08` (`BCFR-5`, `BCDA-5870`).
- Same version object can back both fields (`BCIN-9765`: Release and `fixVersions[0]` share version id `12573` `Unscheduled`).
- Fix Version is **absent from Defect editmeta** on `BCIN-9765` but present on the issue and in changelog (`Fix Version|fixVersions`). Release **is** editable. Changelog often records both (`BCVE-10125` Release 2 items, Fix Version 1; `BCVE-10034` Release 5, Fix Version 9) — they are not locked 1:1.

**First comment.**

- Not a custom field. `GET /issue/{key}/comment?orderBy=created` → `comments[0].created`.
- `BCVE-10125`: issue `created` `2026-07-09T10:04:59.917-0400`, first comment `2026-07-09T10:05:02.480-0400` (~3s).
- `BCFR-5`: issue `created` `2025-07-21T23:02:21.812-0400`, first comment `2025-07-30T04:23:41.136-0400` (~8 days).
- Updated-desc 25 all had `comment.total >= 1`.

**`customfield_10025` `[CHART] Date of First Response`.** Charting plugin datetime. JQL `cf[10025] is not EMPTY` approximate-count **707**, but REST search and `GET /issue` return **null** on those keys (newest hits of that JQL, oldest 20, `BCFR-5`, updated-desc 25). Not a usable issue-payload clock.

**`customfield_10056` Merge Date.** Date picker. Population nonempty **35 / 936**. 0 in updated-desc 25, Done 10, and oldest 20.

**Assignee changes.**

- System `assignee`. Population `assignee is EMPTY`: **1**. 25/25 updated-desc had an assignee.
- Changelog field `assignee|assignee`. Counts on sampled keys: `BCVE-10125` 3, `BCIN-958` 0, `BCVE-10034` 6, `BCDA-11474` 0, `BCVE-9836` 0, `BCED-7229` 4. Each history item is one assignee change; timestamps are `changelog.histories[].created`.

---

## Field id / catalog name / populated

Population = approximate-count nonempty on the Customer Defect JQL (n≈936). Sample = updated-desc 25 unless noted.

| Field id | Catalog name | Type | Population nonempty | In updated-desc 25 |
|---|---|---|---|---|
| `project` | Project | project | 936 (by JQL) | 25/25 |
| `issuetype` | Issue Type | issuetype | 936 Defect | 25/25 Defect |
| `components` | Components | array | 0 | 0/25 |
| `labels` | Labels | array | 741 | 19/25 nonempty |
| `summary` | Summary | string | (system) | 25/25; no closed prefix convention |
| `customfield_10884` | Platform | option | 0 | 0/25; absent editmeta |
| `customfield_10224` | Certified Platforms | option | 0 | 0/25; absent editmeta |
| `customfield_10046` | Product Pillar | option | 0 | 0/25; absent editmeta |
| `customfield_10040` | Regression | option | 936 | 25/25 (No 13, TBD 7, Yes 4, Found by new feature testing 1) |
| `customfield_10126` | Executive Escalation | option | 112 (all Yes) | 2/25 Yes |
| `customfield_10225` | Test Category | option | 934 | 25/25 Acceptance |
| `customfield_10043` | Issue Category | option | 580 | 25/25 (Functionality 20, plus Operational/Deployment/Data/Security) |
| `customfield_10052` | Finding Source | option | 928 | 24 Other, 1 Security: Customer |
| `customfield_10050` | Latest Status | textarea/ADF | 416 | 2/25; paragraphs only |
| `customfield_10850` | ENG Status | textarea/ADF | 88 | 9/25; paragraphs only |
| `customfield_10751` | Category | jwm-category | 0 | 0/25 |
| `customfield_10718` | Work category | work-category | 0 | 0/25 |
| `customfield_10054` | Verdict | option | 0 | 0/25 |
| `customfield_10128` | Case Status | option | (not counted here) | present on issues; SN-status candidate |
| `created` | Created | datetime | 936 | 25/25 |
| `resolutiondate` | Resolved | datetime | 845 | 3/25 (the 3 Done rows) |
| `statuscategorychangedate` | Status Category Changed | datetime | (sampled always) | 25/25 |
| `status` | Status | status | 936 | 25/25 + `statusCategory.key` |
| `fixVersions` | Fix versions | version[] | 923 | 25/25 |
| `customfield_10422` | Release | version | 924 | 25/25 |
| `versions` | Affects versions | version[] | 0 | 0/25 |
| `customfield_10025` | [CHART] Date of First Response | datetime | JQL 707; REST null | REST null 25/25 |
| `customfield_10056` | Merge Date | date | 35 | 0/25 |
| `assignee` | Assignee | user | 935 | 25/25 |
| `comment` | Comment | comments-page | (sampled all ≥1) | 25/25; first-comment clock via comments API |
| `customfield_10044` | Build Number | textfield | 934 | 25/25 |
| `customfield_10190` | Triaged | option (Yes) | 252 | 7/25 |

---

## What was not found

- No catalog field named Surface, RCA, Root Cause, changeStatus, scopeDomain, causalStatus, or Defect Release.
- No component names on BCFR/BCED/BCDA/BCVE/BCIN.
- No Regression issuetype and no `regression` label on this population.
- No write-back of Customer Defect Analysis `changeStatus` into `customfield_10040` or any other field; publish is comment+attachment only.
- Skill contract comment H2s (`How to reproduce in-house`, `Workaround`, `Classification and causal evidence`) were not the ADF headings on the five `changeStatus` comment issues.
- Latest Status is not a structured RCA/category field (ADF paragraphs when present).
- Affects versions unused (0).
- `[CHART] Date of First Response` is not populated on the REST issue JSON in this investigation, despite a nonempty JQL count.
- Field-context option APIs are admin-gated (403); allowed values taken from Defect editmeta instead.
