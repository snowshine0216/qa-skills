# What does the manager page show versus the durable record?

Type: grilling
Status: resolved
Blocked by: 04, 05, 06, 07, 08, 09

## Question

The destination is a spec for a manager dashboard **and** a categorized RCA record. What is on the page, and what is only in the record?

Lock the first-ship surface:

1. **Required charts** — [[Delivery surface]] ranking and [[Capability]] ranking (multi-label: a ticket counts in every token it carries; unlabeled rate per tier is visible); volume per Defect Release and [[Fix lead time]] per Defect Release as **two ranked series** locked in [Which Defect Releases and time window does the spec cover?](08-which-releases-and-time-window.md) ([[Calendar-shaped Defect Release]] vs [[Standing Defect Release]]; exact current name; all-history; Unscheduled ≠ empty; Never not mixed with `YY.MM` — this ticket only decides sections vs two charts, axis sort, and how the series are *shown*); clock locked in [What clock is fix lead time?](06-what-clock-is-fix-lead-time.md) (`created` → first-to-Done, every Done resolution, open excluded, median + p75); each split Escalated vs not and [[Regression]] vs not (Jira Regression = Yes; [What counts as a regression Customer Defect for the dashboard?](05-what-counts-as-regression.md)). Decide whether that is two independent splits, a combined Escalated × Regression breakdown, and/or a dedicated Regression volume/rate chart. Jira project is **not** the ranking axis ([What is the surface axis on Customer Defect Trends?](04-what-is-the-surface-axis.md)); decide here if it appears as a secondary split.
2. **Required tables** — top-N [[RCA class]] (closed seven-value overlay from [What taxonomy do we record for RCA and category?](07-rca-category-taxonomy.md); ranking among labeled tickets); Unknown rates (Delivery surface, Capability, and RCA class independently); still-open count (open tickets are **not** Fix lead time points). Issue-level drill-down: keys only, or keys+[[RCA gist]]? [[Issue Category]] is on the durable record as a copied Jira field; decide here if the page charts it. Affected Customers text may appear on this live page (locked in [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md)); decide placement (column vs drill-down vs hover) and whether `hasServiceNowCase` is shown. Not a ranking chart.
3. **Durable record** — one row per Customer Defect with the decided dimensions, including the current Defect Release name (exact, or empty), the two overlay lists (empty = Unknown), the RCA class (empty = Unknown; gist required when assigned), copied Issue Category, and enough clock fields to recompute [[Fix lead time]] (`created`, first-to-Done / `resolutiondate` fallback, Done vs open). **Do not store** Affected Customers text or ServiceNow case ids on this record (live page reads them from Jira). Stored where? (spec names the contract; implementation picks the path later.) Trends registry files are the living token lists, not the per-ticket record. RCA class is not an ADD registry. Defect Release names are Jira Version names, not an ADD registry. Overlay fields are written only by [[Overlay accept]].
4. **Not on v1** — anything tempting (CSS owner mix, Teams card, comparison to In Triage, QPO links, hyphen roll-up of Delivery surface, ranking by customer identity).

The page is for a manager’s attention. The record is evidence for a later test-planning effort. They share dimensions; they are not the same artifact.

Already locked by [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md): overlays land only via [[Overlay accept]]; unlabeled rate stays visible; attention set is not a membership cut. **Affected Customers text may appear on the live manager page** (Jira-at-view-time); ServiceNow ids stripped (`hasServiceNowCase` boolean). Names and case ids are **not** on the durable record, gist, or test-planning export. Customer is **not** a ranking axis. This ticket decides placement (column vs drill-down vs hover), not whether names persist.

## Answer

The [[Manager page]] and the [[Trends record]] share dimensions; they are not the same artifact. The page is a manager’s attention surface. The record is overlay truth plus copied Jira dimensions and clocks. A later test-planning export is a sanitized projection of the record. Overlay-accept UI is **not** on this page (ticket 09: the manager is not the clerk). Unaccepted drafts are not visible on this page and are not a chart state.

**Standing manager page** (no click):

1. **Summary strip** — population N, still-open count, three unlabeled rates ([[Delivery surface]], [[Capability]], [[RCA class]]). Always full-corpus. Not a filter. Not clickable (clicking N would be a 936-key roster). Escalated / Regression / Attention set counts are not strip stats.
2. **Delivery surface ranking** and **Capability ranking** — volume-rank tokens that appear at least once. Unlabeled is a rate, not a bar. Multi-label caption required (bar totals may exceed ticket count). If a tier has more than 15 tokens, show top 15 + “N more” (“N more” expands remaining tokens on the chart, not a key list). 0 labeled → empty chart + caption “0 labeled; unlabeled 100%,” not a fake Unknown bar.
3. **Two Defect Release sections** — Calendar-shaped, then Standing. They do not share one ranked bar chart. No tabs. Each section has **three** charts on the **same** bucket order: volume, [[Fix lead time]], dedicated Regression (count + [[Regression rate]]).
4. **RCA class mix table** — all seven closed members, sorted by labeled count. Unknown is a rate beside the table, not a row. No gist column.

**Release series display** (series split locked in [Which Defect Releases and time window does the spec cover?](08-which-releases-and-time-window.md)):

- Calendar-shaped axis: chronological (parsed `YY.MM` then `.PP`, oldest → newest). Volume is bar height, not sort.
- Standing axis: volume-descending (Never first; empty last). Lead time and Regression do **not** re-sort that axis.
- Never, Urgent Research, Unscheduled, empty, Patch, Roadmap, 27-H1 stay on the standing section.

**Splits.** Independent, one visible at a time. Default: Escalated vs not (grouped bars). Regression vs not is the same chart family via a split control. Applies to both ranking charts, volume, lead time, and the RCA mix (**two count columns**, not a filter). Dedicated Regression chart takes **only** the Escalated split (Regression is the metric). Strip does not recompute. Not a 2×2. Not a complement-hiding filter.

**Dedicated Regression statistic.** Inside each Release section. Volume = count of Regression Yes. [[Regression rate]] = Yes / bucket volume (open + Done). Not Done-only, not Attention-set-only.

**Lead-time chrome.** Median + p75 as two marks on the same buckets as volume (exact mark is the prototype). Volume bars do not stack open vs Done; still-open is the strip number. A bucket with 0 Done stays as a gap labeled “n=0 Done” (axes aligned). Caption: Done only; every resolution; waiting not subtracted.

**Not a chart or split on v1:** Jira project, [[Issue Category]], customer identity, hyphen roll-up / Cross-surface.

**Click-through** (two levels):

- [[Bucket list]] — click a ranking bar, Release chart bar, or RCA mix row/column. Columns: key, Defect Release, Escalated, Regression, RCA class (or —), Delivery surface tokens, Capability tokens, Done vs open. **No** gist, names, `hasServiceNowCase`, Issue Category column, or summary.
- [[Issue detail]] — click a key. [[RCA gist]] if assigned; Affected Customers text (Jira-at-view-time, ids stripped); `hasServiceNowCase`; Issue Category; project; status/resolution; clocks and Fix lead time if Done; Jira link. Extra live Jira fields may appear here; they are **not** Trends record fields. No ServiceNow ids anywhere.

**Bucket-list membership** = the tickets that constitute the clicked mark, intersected with the split side if a grouped bar/column was clicked:

| Click | Keys |
|---|---|
| Delivery surface / Capability bar | carry that token |
| Volume bar | exact current Defect Release name |
| Lead-time bar | currently Done, that exact Defect Release name |
| Dedicated Regression bar | Regression Yes, that exact Defect Release name (and Escalated Yes if that grouped bar) |
| RCA mix row/column | that RCA class (and the split side of the column) |

**Trends record.** One denormalized row per Customer Defect (all 936). Stores: key, project, current Defect Release name (exact or empty), Escalated, Regression, copied Issue Category, Delivery surface list, Capability list, RCA class, RCA gist (only when class is set), `created`, first-to-Done timestamp (`resolutiondate` fallback), statusCategory (Done vs open). Overlay fields written only by [[Overlay accept]]. Jira-as-is fields are refreshable snapshots (cadence is implementation). **Does not store** derived Fix lead time, Affected Customers text, ServiceNow ids, `hasServiceNowCase`, or summary. Path is implementation. Trends registries stay separate living token lists.

**Implementation may:** render this page; read Affected Customers and `hasServiceNowCase` from Jira on issue detail; refresh Jira-as-is snapshot fields; export a sanitized projection of the Trends record; paginate charts (not a spec cut).

**Implementation may not:** put overlay-accept (or drafts) on the manager page; persist names, ServiceNow ids, summary, `hasServiceNowCase`, or derived Fix lead time; chart Issue Category or Jira project; mix the two Release series; 2×2 splits; always-on corpus table; hover-to-reveal names; Teams/Feishu card on v1; treat strip N as a drill-down.

Operator accepted Q1–Q14 recommended answers (all = 1) (2026-09-04).

## Comments

- Q1–Q7: operator accepted all recommended answers (2026-09-04). Standing page = summary strip (N, still-open, three unlabeled rates) + Delivery surface ranking + Capability ranking + two Defect Release sections (volume + lead time each) + RCA class mix table. Issue rows only after a click on a bar or mix-table row. Ranking charts volume-rank tokens that appear; unlabeled is a rate not a bar; multi-label caption required; top 15 + “N more” if a tier exceeds 15 tokens. Splits are independent, one visible at a time; default Escalated vs not (grouped bars); Regression vs not via split control; plus a dedicated Regression volume + rate per Defect Release on both series. Release series are two page sections; calendar-shaped chronological (oldest → newest); standing volume-descending (Never first, empty last); shared axis order for volume and lead time; no tabs. Jira project and Issue Category are not charts or splits; they appear only on issue drill-down; Issue Category stays on the [[Trends record]] as copied Jira. RCA mix is the full 7-row table sorted by labeled count; Unknown is a rate beside it, not a row; no gist column. Affected Customers text and `hasServiceNowCase` only on issue drill-down (Jira-at-view-time; ids stripped); no names column, no hover, no customer chart. Trends record is one denormalized row per Customer Defect (all 936); overlay fields only via Overlay accept; Jira-as-is fields are refreshable snapshots; no derived Fix lead time, names, ServiceNow ids, `hasServiceNowCase`, or summary on the record; test-planning export is a sanitized projection. Glossary term [[Trends record]] added.
- Q8–Q14: operator accepted all recommended answers (2026-09-04). Click-through is two levels: [[Bucket list]] (dimensions, no gist/names) then [[Issue detail]] (gist, Affected Customers text, `hasServiceNowCase`, live Jira extras). Dedicated Regression chart sits **inside** each Release section; rate = Yes / bucket volume (open+Done); remaining split is Escalated only. Split control applies to rankings, volume, lead time, and RCA mix (two columns); strip stays full-corpus. Volume does not stack open vs Done; 0-Done lead-time buckets stay as aligned gaps; median + p75 on the same order. Overlay-accept UI is not on the manager page; drafts are not a chart state. Strip stays the five locked numbers. Not on v1: Teams/Feishu card, CSS owner mix, In Triage comparison, QPO links, hyphen roll-up, customer ranking, Issue Category chart, project split, always-on roster, hover names, 2×2, mean lead time, widen-window, accept UI on this page, PII/derived clocks on the record. Glossary terms [[Manager page]], [[Bucket list]], [[Issue detail]], [[Regression rate]] added. Bucket-list membership follows the clicked mark (lead-time → Done keys; Regression → Yes keys), as the Q9 statistic-population rule applied across charts.
