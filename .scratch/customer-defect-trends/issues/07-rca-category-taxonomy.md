# What taxonomy do we record for RCA and category?

Type: grilling
Status: resolved
Blocked by: 01, 03

## Question

The destination records categorized RCA so a manager sees *why* Customer Defects cluster, and so a later test-planning effort has evidence.

What is the closed vocabulary?

Candidate starting points (reuse, don’t invent if research already has a populated one):

- Customer Defect Analysis `scopeDomain`: `product-code` | `upgrade-migration` | `environment-config` | `unsupported-capability` | `unresolved`.
- Root-cause class (missed regression test, no test, env-only, requirements gap, …).
- Jira Issue Category `customfield_10043` (Functionality, Performance, Stability, …) as the *why* class — populated 580/936.
- Two fields: scopeDomain **and** a root-cause or Issue Category class.

**Not this ticket:** dossier / report / prompt / export as “where/what.” That is the two-tier overlay locked in [What is the surface axis on Customer Defect Trends?](04-what-is-the-surface-axis.md): [[Delivery surface]] + [[Capability]]. This ticket is *why* only. A Customer Defect can be Performance on `Library-Dashboard` for export.

Decide:

1. The enum (or two enums) and forbidden synonyms.
2. One category per Customer Defect, or multi-label.
3. What “uncategorized” means and whether it is visible on the manager page.
4. Whether the durable record stores a short RCA gist plus the enum, or the enum only.

Do not design the authoring workflow here — that is [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md). Regression is Jira-as-is ([What counts as a regression Customer Defect for the dashboard?](05-what-counts-as-regression.md)).

On-disk census ([Where does RCA and regression classification already live on disk?](03-where-rca-and-regression-already-live.md)): CDA `scopeDomain` exists on 6 of 12 keys (not 936). Stage 5 `lessons.rootCause` and wiki closed-defect articles are not a live inventory. There is no population-scale categorized RCA to reuse as-is.

Jira census ([What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?](01-jira-fields-for-surface-regression-rca.md)): **no RCA / Root Cause field**. **Issue Category** `customfield_10043` is a 16-value defect-class select, populated on **580/936** (Performance, Security, Stability, Functionality, …). **Finding Source** `customfield_10052` is origin-of-finding (928/936), not root cause. Latest Status is free-text ADF, not a schema. Ticket is unblocked.

## Answer

The *why* taxonomy is a new overlay, **[[RCA class]]**, not Jira [[Issue Category]] and not CDA `scopeDomain`. Issue Category stays a Jira field copied onto the durable record as-is (ticket 09 does not assign it; whether the manager page charts it is [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md)). Regression stays Jira-as-is.

**Shape.** Closed single-label enum (kebab-case, exact-string match). A new member is a spec change, not ADD-to-registry. One RCA class per Customer Defect. Empty overlay = **Unknown** (not a stored member). Ranking is among labeled tickets; unlabeled rate is always visible, independently of Delivery surface and Capability Unknowns. Default for all 936 is unlabeled until [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md).

**Members** (governing test-attention reason — why it reached the customer):

| Value | Meaning | Test attention |
|---|---|---|
| `missed-test` | Coverage existed for this behavior; this case was not in it (wrong shape, missing permutation, stale oracle). | Extend or fix an existing test. |
| `no-test` | This behavior had no coverage. | Add a test. |
| `spec-gap` | Expected behavior was unspecified, contradictory, or undocumented; a correct test could not have been written from the contract. | Spec first, then tests. |
| `environment-bound` | Failure depends on customer-only configuration, data, capacity, warehouse, or deployment; an in-house product test would not have caught it. | Not a product-test add. |
| `unsupported` | Authoritative contract says the requested behavior is not supported. | No product test. |
| `upgrade-path` | Failure is in upgrade, metadata update, or migration, not the steady-state feature. | Test the upgrade/migration path. |
| `process-gap` | Review, monitoring, triage, or handoff — adding a product test is the wrong response. | Process, not a test. |

When two could apply, pick one in this order: `unsupported` → `environment-bound` → `upgrade-path` → `spec-gap` → `missed-test` → `no-test` → `process-gap`. The gist may mention a secondary reason.

`unsupported` / `environment-bound` / `upgrade-path` overlap *jobs* with CDA `scopeDomain` but are **not** those tokens, carry no locator proof bar, and do not copy `product-code` (that bucket is exploded into `missed-test` / `no-test` / `spec-gap` / `process-gap`).

**[[RCA gist]].** Required whenever an RCA class is assigned; absent when Unknown. Sanitized 1–2 sentences: no customer names, no ServiceNow ids, no comment paste. The gist is the evidence later test-planning reads; the enum is what ranks. Whether the manager page *shows* the gist is ticket 10.

**Forbidden as RCA class values:** Issue Category names (Functionality, Performance, …); CDA tokens (`product-code`, `upgrade-migration`, `environment-config`, `unsupported-capability`, `unresolved`, `proven-regression`, `suspected-regression`, `no-regression-evidence`, `changeStatus`, `causalStatus`); Jira resolution names; Delivery surface / Capability tokens; the string `Unknown`.

Operator accepted Q1=3, Q2=1, Q3=1, Q4=1, Q5=1, Q6=1, Q7=1, Q8=1 (2026-09-04).

## Comments

- Q1–Q2: operator accepted the recommended answers (2026-09-04). Taxonomy is a **new closed RCA class overlay** (escape / test-attention), not Issue Category and not CDA `scopeDomain`. Issue Category stays a Jira field copied onto the durable record; ticket 09 does not assign it; ticket 10 decides whether the page charts it. Durable record stores the enum **plus** a short sanitized gist.
- Q3–Q7: operator accepted the recommended answers (2026-09-04). Glossary name **RCA class**. One class per Customer Defect. Empty overlay = Unknown; unlabeled rate always visible; no `unresolved` member. Closed enum (new member = spec change). Gist required when a class is assigned, absent when Unknown.
- Q8: operator accepted the recommended answer (2026-09-04). Seven members plus precedence and forbidden list.
