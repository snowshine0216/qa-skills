# Customer Defect Trends

Status: approved (map empty 2026-09-04)

A new product: a manager dashboard over the full [[Customer Defect]] population, plus a durable categorized [[RCA class]] record for later test attention. Not Customer Defect Triage on `:4319`. Not the knowledge dashboard. Not qa-plan-orchestrator.

Language: `CONTEXT.md` § Customer defects. Cheap prototype of the [[Manager page]]: [prototypes/11-cheap-manager-view.html](prototypes/11-cheap-manager-view.html) (intended reading). Provenance: [map.md](map.md) and `issues/01`–`11`.

Implementation is a **separate** plan after this spec. This file names the contract; it does not pick output root, port, refresh cadence, or how much Customer Defect Triage ingest to reuse.

---

## 1. Product

A manager reads the [[Manager page]] to see which [[Delivery surface]], [[Capability]], and customer names (standing [[Customer ranking]]) draw the most Customer Defects, volume and [[Fix lead time]] per [[Defect Release]], and a categorized [[RCA class]] mix. Customer names stay off the [[Trends record]].

The [[Trends record]] is overlay truth plus copied Jira dimensions and clocks. A later test-planning export is a sanitized projection of that record. This spec does not auto-inject scenarios or XF patterns into qa-plan-orchestrator.

The manager is not the clerk. [[Overlay accept]] lives on a separate operator surface (shape is implementation). Unaccepted drafts are not visible on the Manager page and are not a chart state.

---

## 2. Population

A **Customer Defect** is a Jira Defect in `BCFR`, `BCED`, `BCDA`, `BCVE`, or `BCIN` whose Affected Customers field (`customfield_10355`) is not empty. Open and Done both count. Every current Defect Release name counts, including Unscheduled and empty.

```jql
issuetype = Defect
AND cf[10355] IS NOT EMPTY
AND project IN (BCFR, BCED, BCDA, BCVE, BCIN)
```

This is not [[In Triage]]. The triage open query is a strict subset (27 vs 936 as of 2026-09-04). `BCEN` and `BHDE` stay out. Priority is unused. qa-browser-test Product defects are a different population.

N moves as Jira moves. Census below is a snapshot, not a freeze.

**As of 2026-09-04T03:03:04Z:** 936 keys (847 Done / 89 open); Escalated Yes 112 (empty 824; no stored `"No"`); Regression Yes 87 (No 775; TBD / Found by new feature testing the rest; empty 0); Attention set union 184 (intersection 15); created 2025-07-21–2026-09-03. Findings: [research/02](research/02-population-size-and-releases.md), [research/01](research/01-jira-fields-for-surface-regression-rca.md).

---

## 3. Jira-as-is dimensions

These are copied onto the Trends record as snapshots. They are not overlays.

| Dimension | Field | Predicate / grain |
|---|---|---|
| [[Escalated]] | Executive Escalation `customfield_10126` | value **Yes**. Chart split, not a membership gate. |
| [[Regression]] | Regression `customfield_10040` | value **Yes** (option id `10020`). Any other value (No, TBD, Found by new feature testing, empty) is not Regression. Chart split, not a membership gate. Not CDA `changeStatus`. |
| [[Defect Release]] | Release `customfield_10422` | **Current** name, aggregated by name (not per-project version id). Exact stored string. Empty is its own bucket (missing data), not Unscheduled and not overlay Unknown. Not created-in, closed-in, first-named-from-changelog, or Fix Version. |
| [[Issue Category]] | `customfield_10043` | Copied as-is. Not a chart or split. Visible on Issue detail. |
| Project | Jira project | Copied as-is. Not a chart or split. Visible on Issue detail. |
| Open vs Done | `statusCategory` | Still-open is a strip number. Open tickets count in volume; they are not Fix lead time points. Volume bars do not stack open vs Done. |

[[Regression rate]] = Regression Yes / bucket volume (open + Done). Not Done-only, not Attention-set-only, not Fix lead time.

---

## 4. Overlay dimensions

Jira has no Surface field and no RCA field. Components are unused. Labels are process tags. These three overlays exist only on the Trends record.

### Delivery surface

Manager-grain tokens with Surface coordinate *grammar* (PascalCase, hyphen-joined, open-ended depth, no slash, no spaces; `BIWeb` not `BI-Web`): e.g. `Library-Report`, `Library-Dashboard`, `Workstation-Dashboard-Editor`, `Workstation-Dashboard-Metric-Editor`.

Not the QPO Surface coordinate identity: no `authoring|consumption` mode, not the per-run `platform_matrix`, not `skills/qa-plan-orchestrator/references/surface-coordinates.md`. Later test-planning may join when strings coincide.

Store the manager-grain token. Use a finer token only when the defect is specific to that variant, then ADD it. Charts bar each stored token as-is. No hyphen roll-up. No Cross-surface bucket — spanning is multiple tokens.

Starter (not closed): `Library-Report`, `Library-Dashboard`, `Library-Document`, `BIWeb-Report`, `Workstation-Report`, `Workstation-Dashboard`, `Workstation-Dashboard-Editor`, `Workstation-Dashboard-Metric-Editor`, `iOS-Dashboard`, `Android-Dashboard`.

### Capability

Open feature tags (export, advanced sort, prompt, …). Prefer a capability-matrix slug when one fits; that article is not required. New tags are kebab-case slugs, exact-string match, no fuzzy synonyms. Starter is empty except that preference.

### Shared overlay rules (both tiers)

Multi-label. Ranking counts a Customer Defect in every token it carries (bar totals may exceed ticket count; the page says so). Empty list → **Unknown** per tier, independently. Ranking is among labeled tickets; unlabeled rate is always visible, as a rate, not a bar. 0 labeled → empty chart + caption “0 labeled; unlabeled 100%,” not a fake Unknown bar. If a tier has more than 15 tokens, show top 15 + “N more” (expands remaining tokens on the chart, not a key list).

Parallel **trends registries** (Delivery surface and Capability): living token lists, own starters + ADD on overlay accept. Not the per-ticket record. Do not write trends tokens into the QPO Surface-coordinate registry.

### RCA class

Closed single-label overlay. New member = spec change, not ADD. Empty → Unknown (not a stored member). Assigned rows require an [[RCA gist]].

| Value | Meaning | Test attention |
|---|---|---|
| `missed-test` | Coverage existed; this case was not in it. | Extend or fix an existing test. |
| `no-test` | This behavior had no coverage. | Add a test. |
| `spec-gap` | Expected behavior unspecified, contradictory, or undocumented. | Spec first, then tests. |
| `environment-bound` | Failure depends on customer-only configuration, data, capacity, warehouse, or deployment. | Not a product-test add. |
| `unsupported` | Authoritative contract says the requested behavior is not supported. | No product test. |
| `upgrade-path` | Failure is in upgrade, metadata update, or migration, not steady-state. | Test the upgrade/migration path. |
| `process-gap` | Review, monitoring, triage, or handoff. | Process, not a test. |

Precedence when two could apply: `unsupported` → `environment-bound` → `upgrade-path` → `spec-gap` → `missed-test` → `no-test` → `process-gap`. The gist may mention a secondary reason.

Gist: sanitized 1–2 sentences; no customer names, no ServiceNow ids, no comment paste. Required when class is set; absent when Unknown. The gist is what later test-planning reads; the enum is what ranks.

Not RCA class values: Issue Category names; CDA tokens (`product-code`, `upgrade-migration`, `environment-config`, `unsupported-capability`, `unresolved`, `proven-regression`, `suspected-regression`, `no-regression-evidence`, `changeStatus`, `causalStatus`); Jira resolution names; Delivery surface / Capability tokens; the string `Unknown`.

`unsupported` / `environment-bound` / `upgrade-path` overlap *jobs* with CDA `scopeDomain` but are not those tokens, carry no locator proof bar, and do not copy `product-code` (exploded into `missed-test` / `no-test` / `spec-gap` / `process-gap`).

---

## 5. Overlay accept and fill

Overlays persist only on [[Overlay accept]] by a [[Trends operator]] (same kind of person as Customer Defect Triage). A model draft is not an accept. Implementation may not persist unattended. Overlays never write back to Jira.

**Drafts.** Model may draft all three overlays, including the gist. The human accepts the bundle or a subset (overlays are independent). Draft source is a sanitizer-passed bundle: summary, description, comments. Sanitizer strips customer names, ServiceNow `INC`/`SN` ids, and credentials *before* the model sees them. Existing triage `redactText` is credentials-only and is not sufficient. Persist **rejects** a gist that still matches those patterns, even after overlay accept. CDA / Stage 5 / rca text may be extra sanitized context when it exists; it does not fill the overlay.

**When.** Eligible = every Customer Defect. [[Attention set]] = Escalated Yes ∪ Regression Yes (as-of 2026-09-04: union 184). The operator overlay-accepts the attention set first, then continues until a **majority of the population** has each overlay independently — unlabeled rate under 50% for Delivery surface, Capability, and RCA class. Remainder stays unlabeled and visible. Not 100%. Not a membership cut. Not a Jira Done-gate.

**[[Manager-ready]]** is an implementation milestone: unlabeled under 50% on all three overlays. The binary may render before that. Requiring all keys labeled before the binary ships is out of scope.

**ADD.** The same overlay accept that writes a new Delivery surface or Capability token ADDs it to the matching trends registry. RCA class stays closed.

**Revision.** Latest overlay accept wins. A model cannot persist over an accepted row without a new overlay accept. Jira field edits do not mutate overlays. Partial re-accept is allowed. A row may have Delivery surface accepted and RCA class still Unknown; accepting RCA class still requires a gist in that same overlay accept.

---

## 6. Defect Release series

Corpus = all history of the sealed five-project population. Chart window = corpus. No created-date cut, no trailing-N membership cut, no widen control. A later UI may paginate; that is not a spec cut.

Every current name is a bucket. Exact stored string. No fold, no Other, no “no train.” Distinct names include Never, Urgent Research, Patch, Roadmap, 27-H1, Unscheduled, empty, `25.06.01` ≠ `25.06`, `25.12.01` ≠ `25.12`, `23.12 (11.3.12)`, `23.03 (11.3.9)`. Urgent Research is not Unscheduled.

Two ranked series. They do not share one ranked bar chart.

1. **[[Calendar-shaped Defect Release]]** — current name matches `^\d{2}\.\d{2}(\.\d+)?( \([^)]+\))?$`. Examples: `26.07`, `25.06.01`, `23.12 (11.3.12)`. Axis: chronological (parsed `YY.MM` then `.PP`, oldest → newest). Volume is bar height, not sort.
2. **[[Standing Defect Release]]** — everything else, including Never, Urgent Research, Patch, Roadmap, Unscheduled, 27-H1, empty, and any future name that fails the pattern. Axis: volume-descending; Never first; empty last. Lead time and Regression do not re-sort this axis.

New Jira Version names become new exact-name buckets and join a series by that pattern. Not an overlay; no ADD-to-registry.

---

## 7. Fix lead time

Elapsed **calendar** time from Jira `created` to the **first** changelog `status` transition into a Done-category status (name `Done` in this corpus). Fallback: `resolutiondate` when that transition is missing. A currently-Done ticket that previously left Done still uses first-to-Done, not last.

Set = currently Done Customer Defects, **every** resolution (Done, Duplicate, Workaround, Will Not Fix, Not Reproducible, Resolved By Customer, Vendor Action, and Done with empty resolution). There is no `Fixed` resolution. Open tickets are excluded from lead time.

Waiting is not subtracted. Aggregate = median and p75 per Defect Release. Mean is not a v1 series.

On the page: range bar to p75 with a median tick; numbers on the right. A bucket with 0 Done stays as an aligned gap labeled “n=0 Done”. Caption: Done only; every resolution; waiting not subtracted.

---

## 8. Trends record

One denormalized row per Customer Defect (the whole population).

**Stores:** key, project, current Defect Release name (exact or empty), Escalated, Regression, copied Issue Category, Delivery surface list, Capability list, RCA class, RCA gist (only when class is set), `created`, first-to-Done timestamp (`resolutiondate` fallback), statusCategory (Done vs open).

Overlay fields written only by Overlay accept. Jira-as-is fields are refreshable snapshots (cadence is implementation). Trends registries stay separate living token lists. Path is implementation.

**Does not store:** derived Fix lead time, Affected Customers text, ServiceNow ids, `hasServiceNowCase`, summary, customer names.

A later test-planning export is a sanitized projection of this record (no names, no ServiceNow ids, no gist that fails the sanitizer).

There is no population-scale RCA store to reuse (ticket 03). CDA, Stage 5, and `output/rca/` are not a fill source.

---

## 9. Manager page

Standing page, no tabs, no click required to read:

1. **Summary strip** — population N, still-open count, three unlabeled rates (Delivery surface, Capability, RCA class). Always full-corpus. Not a filter. Not clickable. Escalated / Regression / Attention set counts are not strip stats.
2. **Delivery surface ranking** and **Capability ranking** — as §4.
3. **Customer ranking** — standing chart on this page (not an overlay, not clerk-assigned). Jira-as-is parse of Affected Customers (`customfield_10355` ADF textarea): split commas/newlines after stripping ServiceNow URLs and `INC`/`SN` ids; identity is case-folded exact string; display names keep first-seen casing. Multi-label (bar totals may exceed ticket count). Empty parse → unlabeled, not an Unknown bar. 0 indexed → empty series + caption “0 labeled; unlabeled 100%” (and “index missing; run refresh” when the live index is absent). More than 15 names → top 15 + “N more”. Escalated / Regression split applies. Names are visible here. Aggregation reads `live/customer-index.json` (gitignored product cache), not the Trends record.
4. **Two Defect Release sections** — Calendar-shaped, then Standing. Each has three charts on the same bucket order: volume, Fix lead time, dedicated Regression (count + Regression rate).
5. **RCA class mix table** — all seven closed members, sorted by labeled count. Unknown is a rate beside the table, not a row. No gist column.

**Splits.** Independent, one visible at a time. Default: Escalated vs not (grouped bars). Regression vs not is the same chart family via a split control. Applies to Delivery surface ranking, Capability ranking, Customer ranking, volume, lead time, and the RCA mix (two count columns, not a filter). Dedicated Regression chart takes **only** the Escalated split (Regression is the metric). Strip does not recompute. Not a 2×2. Not a complement-hiding filter. Customer is **not** an Escalated-style split on every other chart and **not** a page-level filter that recomputes volume / lead time / RCA for one name.

**Dedicated Regression.** Inside each Release section. Bar = count of Regression Yes. Rate = Yes / bucket volume (open + Done).

**Not a chart or split on v1:** Jira project, Issue Category, hyphen roll-up / Cross-surface. Page-level customer filter is out.

**PII on this page.** [[Customer ranking]] and drawer [[Customer breakdown]] show parsed display names. Live Issue detail shows stripped Affected Customers text and `hasServiceNowCase` (boolean only: `customfield_10454` nonempty, or a ServiceNow link / `INC`/`SN` id present). Names and ServiceNow ids never appear on the durable [[Trends record]], gist, test-planning export, Bucket list **Keys** columns, or tracked files. Prototypes and this spec store no live names and no case ids. Fixture names (`Acme Fixture Co`) are allowed in tests.

---

## 10. Click-through

Two levels, right-hand drawer.

**Bucket list (Keys)** — click a ranking bar (including Customer ranking), Release chart bar, or RCA mix row/column. Columns: key, Defect Release, Escalated, Regression, RCA class (or —), Delivery surface tokens, Capability tokens, Done vs open. No gist, names, `hasServiceNowCase`, Issue Category, or summary.

The drawer also has a **Customers** toggle: [[Customer breakdown]] of **that mark only** (ranked parsed names for the keys in the click, ids stripped). Not the whole population. Not a Bucket list column.

Membership = the tickets that constitute the clicked mark, intersected with the split side if a grouped bar/column was clicked:

| Click | Keys |
|---|---|
| Delivery surface / Capability bar | carry that token |
| Customer ranking bar | index list includes that name (case-folded) |
| Volume bar | exact current Defect Release name |
| Lead-time bar | currently Done, that exact Defect Release name |
| Dedicated Regression bar | Regression Yes, that exact Defect Release name (and Escalated Yes if that grouped bar) |
| RCA mix row/column | that RCA class (and the split side of the column) |

A Customer ranking bar opens Keys of that name (still no names column). Any other chart mark still opens Keys plus Customer breakdown of that mark. Missing live index → empty customer rollup `{ customers: [], reason: 'index-missing' }`; chart and drawer routes do not call Jira.

**Issue detail** — click a key. RCA gist if assigned; stripped Affected Customers text and `hasServiceNowCase` from the live customer index (not stored on the Trends record); Issue Category; project; status/resolution; clocks and Fix lead time if Done; Jira link. Extra live fields may appear here; they are not Trends record fields. No ServiceNow ids anywhere. A missing index does not Jira-fetch from serve.

---

## 11. Implementation may / deferred

**May:** render this page including standing Customer ranking; rebuild `live/customer-index.json` on `refresh` (gitignored; not the Trends record); fold that index into `projections/manager.json` at `project` time; show stripped Affected Customers and `hasServiceNowCase` on Issue detail from the index; export a sanitized projection of the Trends record (`export-test-planning`); paginate charts (not a spec cut); draft overlays; present an unlabeled queue (attention set first, then the rest until manager-ready); persist overlay fields only on overlay accept; ADD Delivery surface / Capability on that accept; ship the binary before manager-ready; accept any eligible key; re-accept.

**Deferred (not this spec):** output root, port, refresh cadence; how much Customer Defect Triage ingest to reuse versus a separate source policy; overlay-accept operator surface (not the Manager page); page-level customer filter; persisting names on the Trends record; customer-name registry / fuzzy merge of spelling variants.

**Must not:** put overlay-accept or drafts on the Manager page; persist names, ServiceNow ids, summary, `hasServiceNowCase`, or derived Fix lead time on the Trends record or in test-planning export; silent persist; write overlays to Jira; mechanically fill from CDA, Stage 5, rca, Issue Category, or Jira project; chart Issue Category or Jira project; mix the two Release series; 2×2 splits; always-on corpus table; hover-to-reveal names; Teams/Feishu card on v1; treat strip N as a drill-down; extend `:4319` or the knowledge dashboard; auto-inject into qa-plan-orchestrator; auto-assign to Jira; Jira-fetch from serve when the customer index is missing.

---

## 12. Out of scope

Extending Customer Defect Triage; the knowledge dashboard; QPO auto-inject; Priority as a dimension; auto-assign; source projects `BCEN`/`BHDE`; qa-browser-test Product defects as the population; CDA `changeStatus` as Regression; Jira project or Issue Category as Delivery surface, Capability, or RCA class; writing trends tokens into the QPO Surface-coordinate file; hyphen roll-up or Cross-surface; CSS SLA / first-comment / In Triage enteredAt / Escalated-at / age as Fix lead time; subtracting waiting; mean lead time; a `Fixed` resolution; created-in or closed-in train; trailing created-date or trailing-N cut; folding Unscheduled/empty/dotted patches/parenthetical aliases; mixing standing names onto the calendar-shaped series; treating Urgent Research as Unscheduled; requiring CDA before RCA class; putting customer names on the Trends record, gist, or test-planning export; treating customer as a third overlay; a page-level customer filter that recomputes every chart for one name; names or gist on the Bucket list Keys columns.

---

## Provenance

| Ticket | Locked |
|---|---|
| Destination grilling | New product; spec destination; implement next; full population; Escalated split; Priority unused |
| [01](issues/01-jira-fields-for-surface-regression-rca.md) | No Surface field; Regression on every issue; Issue Category 580/936; clocks |
| [02](issues/02-population-size-and-releases.md) | N=936 snapshot; Defect Release names |
| [03](issues/03-where-rca-and-regression-already-live.md) | No population-scale RCA store |
| [04](issues/04-what-is-the-surface-axis.md) | Delivery surface + Capability overlays |
| [05](issues/05-what-counts-as-regression.md) | Regression field = Yes |
| [06](issues/06-what-clock-is-fix-lead-time.md) | created → first-to-Done; median + p75 |
| [07](issues/07-rca-category-taxonomy.md) | Closed RCA class + gist |
| [08](issues/08-which-releases-and-time-window.md) | All history; two series; exact names |
| [09](issues/09-who-assigns-category-and-regression.md) | Overlay accept; model drafts; Attention set first |
| [10](issues/10-manager-page-versus-durable-record.md) | Page vs record; splits; click-through |
| [11](issues/11-cheap-manager-view.md) | This is the page; range mark; drawer; majority fill; Manager-ready |
