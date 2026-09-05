# Who assigns category when Jira is silent?

Type: grilling
Status: resolved
Blocked by: 07

## Question

[[Regression]] is Jira-as-is ([What counts as a regression Customer Defect for the dashboard?](05-what-counts-as-regression.md)): field Yes or not, no overlay.

This ticket is **every overlay** Jira does not already store, once the vocabularies exist:

1. [[Delivery surface]] and [[Capability]] — locked in [What is the surface axis on Customer Defect Trends?](04-what-is-the-surface-axis.md). No Jira field. Default Unknown. Multi-label. ADD-to-registry when a new token is needed.
2. [[RCA class]] — locked in [What taxonomy do we record for RCA and category?](07-rca-category-taxonomy.md). Closed single-label enum. Empty = Unknown. Assigned rows require an [[RCA gist]]. Not Issue Category (Jira-as-is copy; this ticket does not assign it) and not CDA `scopeDomain`.

Who writes those overlays for tickets that do not already have them? The policy may differ per overlay, or be one policy for all three.

Options:

- Leave unlabeled (Unknown / Uncategorized). No backfill. Charts rank the labeled remainder and always show the unlabeled rate.
- One-time human review of a bounded set (e.g. last N trains, or Escalated / Regression only); the rest stay Unknown.
- Model extraction from sanitized comments, human-accepted, never silent overwrite of Jira, never treated as a Jira field.
- Reuse Customer Defect Analysis ledgers where they exist; leave the rest unlabeled.

This map does not run that workflow. The spec must still say what the **implementation** effort is allowed to do, because it changes whether the dashboard is “Jira truth” or “our overlay.” Do not fill Delivery surface from Jira project or Issue Category.

## Answer

The dashboard is **Jira truth plus our overlay**. [[Regression]] and [[Issue Category]] stay Jira-as-is (this ticket does not assign them). [[Delivery surface]], [[Capability]], and [[RCA class]] (with [[RCA gist]] when a class is set) are overlays on the trends durable record. They are never Jira fields and never written back to Jira.

**Who.** Only a [[Trends operator]] may perform an [[Overlay accept]]. Same kind of person as Customer Defect Triage; not a Jira role, not a Jira assignee change. The manager reads the page; unlabeled rate is the prompt. The manager is not the clerk.

**Persist floor.** An overlay accept is required before Delivery surface, Capability, or RCA class/gist land on the durable record. A model draft is not an accept. Implementation may not persist unattended. Leaving all 936 unlabeled forever is not the product.

**Drafts.** Model may draft all three overlays, including the gist. The human accepts the bundle (or a subset — overlays are independent). Draft source is a sanitizer-passed bundle: summary, description, comments. Sanitizer strips customer names, ServiceNow `INC`/`SN` ids, and credentials *before* the model sees them. Existing triage `redactText` is credentials-only and is **not** sufficient. Persist **rejects** a gist that still matches those patterns, even after overlay accept. CDA / Stage 5 / rca text may be extra sanitized context when it exists; it does not fill the overlay (no mapping table, no “CDA must have run” gate). Unaccepted drafts are working state, not the durable overlay.

**When.** Eligible = every [[Customer Defect]]. [[Attention set]] = Escalated Yes ∪ [[Regression]] Yes (live approximate-count 2026-09-04: Escalated 112, Regression 87, intersection 15, union **184**; a later Yes joins). The operator overlay-accepts the attention set **first**, then continues until a **majority of the 936** have each overlay independently (unlabeled rate under 50% for Delivery surface, Capability, and RCA class). Remainder stays unlabeled and visible. Not 100%. Not a membership cut of the 936. Not a code ship gate. Not a Jira Done-gate. [[Manager-ready]] (implementation milestone, raised in [What does a cheap manager view of the locked charts look like?](11-cheap-manager-view.md)) is unlabeled under 50% on all three; the binary may render before that.

**ADD.** The same overlay accept that writes a new Delivery surface or Capability token ADDs it to the matching trends registry (ticket 04 grammar). RCA class stays closed — a new member is a spec change.

**Revision.** Latest overlay accept wins. A model cannot persist over an accepted row without a new overlay accept. Jira field edits do not mutate overlays. Partial re-accept is allowed. A row may have Delivery surface accepted and RCA class still Unknown; accepting RCA class still requires a gist in that same overlay accept.

**Affected Customers (Q11).** Not an overlay. Live manager page may show the Jira Affected Customers textarea (`customfield_10355`; 936 ADF docs, 0 mentions, 618 ServiceNow links on `microstrategy.service-now.com`). Read from Jira at view time (or a live cache), **not** stored on the durable record. ServiceNow links/ids stripped even on the page — `hasServiceNowCase` boolean only (`cf[10454]` nonempty 784/936, or a ServiceNow link present). Durable record, gist, test-planning export, and every tracked spec/prototype have **no names and no case ids**. Not a ranking axis. Chart-vs-column on the page is [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md).

**Implementation may:** draft the three overlays; present an unlabeled queue (attention set first, then the rest until manager-ready); persist overlay fields only on overlay accept; ADD Delivery surface / Capability on that accept; show Affected Customers text on the live page from Jira; derive `hasServiceNowCase` on the live page; keep unaccepted drafts as working state; accept any eligible key; re-accept; ship the binary before manager-ready.

**Implementation may not:** silent persist; write overlays to Jira; mechanically fill from CDA / Stage 5 / rca / Issue Category / Jira project; persist customer names or ServiceNow ids on the durable record, gist, tracked files, or test-planning export; rank by customer identity; require overlays to close a ticket; require all 936 labeled before ship; assign Issue Category or Regression.

Operator accepted Q1=1, Q2=1, Q3=1, Q4=1, Q5=2 (override), Q6=1, Q7–Q10=1, Q11=2 (2026-09-04).

## Comments

- Q1–Q2: operator accepted the recommended answers (2026-09-04). Persist floor: a human must accept every overlay write (Delivery surface, Capability, RCA class + gist) before it lands on the durable record. Implementation may draft later; it may not persist unattended. Leaving all 936 unlabeled forever is not the product. No mechanical fill from CDA `scopeDomain`/`changeStatus`, Stage 5 `lessons.rootCause`, rca.md, or Issue Category. A human may read those artifacts while assigning. No mapping table. No “CDA must have run” gate. Overlay never writes back to Jira.
- Q3–Q6: operator accepted Q3=1, Q4=1, Q5=2 (override; recommended was 1), Q6=1 (2026-09-04). When: bounded historical slice **and** ongoing path; not a Jira Done-gate. Who: **trends operator** (same kind of person as Customer Defect Triage; manager consumes, does not clerk). Draft bar: model may draft Delivery surface, Capability, **and** RCA class + gist; human accepts the bundle. ADD: the same accept that writes a new Delivery surface or Capability token ADDs it to the matching trends registry; RCA class stays closed.
- Q7–Q10: operator accepted the recommended answers (all = 1) (2026-09-04). Attention set = Escalated Yes ∪ Regression Yes (live ~184; later Yes joins). Eligible = every Customer Defect; the rest are not a required backlog; not a membership cut; not a ship gate. Draft source: sanitizer-passed summary + description + comments (customer names, ServiceNow `INC`/`SN` ids, credentials stripped before the model); persist rejects a gist that still matches; CDA/Stage 5/rca may be extra sanitized context, not a fill; unaccepted drafts are working state. Latest overlay accept wins; no silent overwrite; Jira edits do not mutate overlays; partial re-accept allowed. Overlays independent: RCA class still requires a gist in the accept that sets it.
- Q11: operator accepted option 2 (2026-09-04). Affected Customers text may appear on the **live manager page** only (Jira-at-view-time). No names or ServiceNow ids on the durable record, gist, test-planning export, or tracked files. `hasServiceNowCase` boolean on the page; not a ranking axis; not an overlay.
- Ticket 11 (2026-09-04): operator raised the expected backlog. Attention set remains first; expected fill is majority of 936 per overlay (unlabeled under 50%). Manager-ready is that bar as an implementation milestone, not a binary ship gate. Not 100%. Persist floor unchanged.
