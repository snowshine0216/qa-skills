# What is the surface axis on Customer Defect Trends?

Type: grilling
Status: resolved
Blocked by: 01

## Question

The destination says a manager should see **which surface has the most Customer Defects**. What is that axis?

Candidate grains (mix or pick one):

- Coarse product surface: Library, Workstation, BI Web, iOS, Android, Intelligence Server / other.
- Jira component (if research shows it is already that).
- Repo **Surface coordinate** (`Library-Report`, `Workstation-Dashboard-…`) — likely too fine for a manager roll-up.
- Feature / capability (advanced sort, dossier filter, …) rather than delivery surface.
- Two levels: coarse surface plus a category from [What taxonomy do we record for RCA and category?](07-rca-category-taxonomy.md).

An issue that spans surfaces, or has no surface, must have an explicit bucket (Unknown, Cross-surface, …). Escalated vs not and regression vs not are splits **on** this axis, not replacements for it.

Jira census ([What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?](01-jira-fields-for-surface-regression-rca.md)): **no Surface field**. Components unused (0). Labels are process/owner tags, not a surface vocabulary. Platform / Product Pillar empty. Summaries have no closed prefix. Project key is the only complete product-area split already on the ticket. Any Library / Workstation / iOS / … axis is an overlay, not Jira-as-is. Ticket is unblocked.

## Answer

The ranking axis is a **two-tier overlay**, not a Jira field. Jira project is complete but too vague. Issue Category (Functionality, Performance, …) is a *why* class and is not this axis — one Customer Defect can be Performance **on** a Delivery surface **for** a Capability. Escalated and Regression stay splits **on** both tiers.

**Tier 1 — [[Delivery surface]].** Overlay tokens with Surface coordinate *grammar* (PascalCase, hyphen-joined, open-ended depth, no slash, no spaces; `BIWeb` not `BI-Web`) at **manager grain**: `Library-Report`, `Library-Dashboard`, `Workstation-Dashboard-Editor`, `Workstation-Dashboard-Metric-Editor`. Not the QPO [[Surface coordinate]] identity: no `authoring|consumption` mode, not the per-run `platform_matrix`, not `skills/qa-plan-orchestrator/references/surface-coordinates.md`. Later test-planning may join when strings coincide.

Grain: store the manager-grain token. Use a finer token only when the defect is specific to that variant (then ADD it). Charts bar each stored token as-is. **No hyphen roll-up.**

**Tier 2 — [[Capability]].** Overlay tags for the product feature (export, advanced sort, prompt, …). Prefer a capability-matrix slug when one fits; do **not** require that article to exist. New tags are kebab-case slugs, exact-string match, no fuzzy synonyms.

**No complete enum.** Spec the grammar, a non-exhaustive starter, and ADD-to-registry when a ticket needs a token that is not there. There is no a-priori document covering every surface or capability (the QPO seed is 14 tokens and does not include the Workstation editor/metric-editor split).

**Parallel trends registries** (Delivery surface and Capability), same grammar as above, own starters + ADD. Do not write trends tokens into the QPO Surface-coordinate registry.

**Multi-label both tiers.** Ranking counts a Customer Defect in every token it carries (bar totals may exceed ticket count; the page must say so). No Cross-surface bucket — spanning *is* multiple tokens. Each tier has its own empty → **Unknown**. The two Unknowns are independent. Default for all 936 is unlabeled. Ranking is among labeled tickets; unlabeled rate is always visible.

**Not this axis:** Jira project (CTC area: Framework / Modeling Editors / Dashboards / Visualizations / Integrations), Jira components (unused), Issue Category, summary prefixes, CDA `scopeDomain`. Whether project appears as a *secondary* split is [What does the manager page show versus the durable record?](10-manager-page-versus-durable-record.md). Who writes the overlay is [Who assigns category when Jira is silent?](09-who-assigns-category-and-regression.md) — that ticket now covers Delivery surface and Capability as well as RCA class. Regression stays Jira-as-is.

**Illustrative Delivery surface starter** (not closed): `Library-Report`, `Library-Dashboard`, `Library-Document`, `BIWeb-Report`, `Workstation-Report`, `Workstation-Dashboard`, `Workstation-Dashboard-Editor`, `Workstation-Dashboard-Metric-Editor`, `iOS-Dashboard`, `Android-Dashboard`. Capability starter is empty except “prefer a known capability-matrix slug when one fits.”

Operator accepted Q2=1, Q3=1, Q4=1 (2026-09-04).

## Comments

- Q1 (operator): Jira project is the easy complete split but too vague as “surface.” Want a two-tier overlay: (1) coordinate-shaped delivery grain such as Library-Report, Library-Dashboard, Workstation-Dashboard-Editor, Workstation-Dashboard-Metric-Editor; (2) feature/capability. No a-priori document covers every surface/capability. Functionality / Performance / Issue Category is the wrong grain — issues span those.
- Q2–Q4: operator accepted the recommended approach (manager-grain tokens, no hyphen roll-up; multi-label both tiers, no Cross-surface bucket; parallel trends registries, do not mutate the QPO Surface-coordinate file).
