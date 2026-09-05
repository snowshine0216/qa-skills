# Customer Defect Trends: manager dashboard spec

Label: `wayfinder:map`

## Destination

An approved spec for a new **Customer Defect Trends** dashboard (not Customer Defect Triage on `:4319`, not the knowledge dashboard) that a manager can use over the full [[Customer Defect]] population — open and Done, every [[Defect Release]], [[Escalated]] vs not, [[Regression]] vs not — to see which [[Delivery surface]] and [[Capability]] draw the most Customer Defects, volume and [[Fix lead time]] per Defect Release, and a categorized [[RCA class]] record as evidence for later test attention. **Spec:** [spec.md](spec.md) (approved 2026-09-04). This map is empty of tickets. Implementation is the next effort (separate plan).

## Notes

- Domain: Customer Defect Trends. Use `CONTEXT.md`: Customer Defect, Escalated, Regression, Regression rate, In Triage, Defect Release, Calendar-shaped Defect Release, Standing Defect Release, Delivery surface, Capability, Issue Category, RCA class, RCA gist, Overlay accept, Trends record, Manager page, Manager-ready, Bucket list, Customer ranking, Customer breakdown, Issue detail, Trends operator, Attention set, Fix lead time. **Surface coordinate** is a QPO test-planning token — Delivery surface reuses its grammar only, not its identity or registry file.
- Consult every session: `CONTEXT.md`, `skills/customer-defect-triage/config/jira-source.json`, `docs/design/customer-defect-triage/stage-1-data-fidelity.md`, `skills/customer-defect-analysis/references/classify.md`, `skills/rca/SKILL.md`, `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`, `lib/jira/`, `skills/jira-cli/SKILL.md`.
- This map is **planning** and is empty of tickets. Spec: [spec.md](spec.md). Prototype: [prototypes/11-cheap-manager-view.html](prototypes/11-cheap-manager-view.html). Implementation is a separate plan.
- Population is **not** [[In Triage]]. Escalated and Regression are chart splits, not membership gates. Priority is unused.
- Manager attention is primary. The categorized [[RCA class]] record (plus [[RCA gist]] when labeled) is durable evidence a later test-planning effort may read. This map does not auto-inject scenarios into qa-plan-orchestrator.
- [[Regression]] is a chart split (Jira Regression field = Yes), not a membership gate and not a qa-browser-test Product defect. See [What counts as a regression Customer Defect for the dashboard?](issues/05-what-counts-as-regression.md).
- Sanitize before persistence. No customer names, ServiceNow case identifiers, or credentials in specs, prototypes, or research notes.
- Mutable implementation output (later) lives on the primary checkout, never a managed-clone `output/`. This map writes only `.scratch/customer-defect-trends/`.
- HITL tickets use `/grilling` and `/domain-modeling`. Parent stays orchestrator. No code slices on this map.

## Decisions so far

- Destination grilling (this charting session, no ticket) — spec is the destination; prototype on this map; implement is the next effort, started when the map is empty; new product, not `:4319` or the knowledge dashboard; manager attention primary; categorized RCA record for later test planning, no QPO integration; full Customer Defect population; Escalated is a split; Priority unused; regression statistic in scope.
- [What counts as a regression Customer Defect for the dashboard?](issues/05-what-counts-as-regression.md) — Jira Regression (`customfield_10040`) = Yes. Any other value is not Regression. Chart split, not a membership gate. Not CDA `changeStatus`.
- [How large is the full Customer Defect population, and which Defect Release values exist?](issues/02-population-size-and-releases.md) — 936 Customer Defects (847 Done / 89 open); Escalated Yes 112; 34 named Defect Releases plus Unscheduled 31 and empty 12; created 2025-07-21–2026-09-03. Triage open query is 27; this corpus is 34.7× that. Findings: [02-population-size-and-releases.md](research/02-population-size-and-releases.md).
- [Where does RCA and regression classification already live on disk?](issues/03-where-rca-and-regression-already-live.md) — No population-scale RCA store. CDA: 6 `causation.json` of 12 keys (1 `proven-regression`), unsanitized. `output/rca/` absent. Stage 5 closed records and `knowledge/raw/customer-defect-triage/` absent (gate fixtures only). 0 live `root_cause_identified` observation-result docs. Findings: [03-where-rca-and-regression-already-live.md](research/03-where-rca-and-regression-already-live.md).
- [What Jira fields already carry surface, regression, RCA, and timestamps on Customer Defects?](issues/01-jira-fields-for-surface-regression-rca.md) — No Surface field (components 0; labels are process tags). Regression `customfield_10040` on every issue; CDA `changeStatus` is comment text only. No RCA field; Issue Category `customfield_10043` on 580/936. Clocks: `created` always, `resolutiondate` 845/936. Findings: [01-jira-fields-for-surface-regression-rca.md](research/01-jira-fields-for-surface-regression-rca.md).
- [What is the surface axis on Customer Defect Trends?](issues/04-what-is-the-surface-axis.md) — Two-tier overlay: [[Delivery surface]] (manager-grain tokens, Surface coordinate grammar, no hyphen roll-up) and [[Capability]] (open feature tags). Multi-label both; empty → Unknown per tier; parallel trends registries + ADD; not Jira project, not Issue Category, not the QPO Surface coordinate identity.
- [What clock is fix lead time?](issues/06-what-clock-is-fix-lead-time.md) — [[Fix lead time]] = `created` → first changelog status → Done (`resolutiondate` fallback); every Done resolution; open excluded; waiting ignored; median + p75 per Defect Release. Not CSS SLA, not age, not a `Fixed` resolution.
- [What taxonomy do we record for RCA and category?](issues/07-rca-category-taxonomy.md) — [[RCA class]] is a closed single-label overlay (`missed-test` \| `no-test` \| `spec-gap` \| `environment-bound` \| `unsupported` \| `upgrade-path` \| `process-gap`); empty → Unknown; assigned rows carry an [[RCA gist]]. Not [[Issue Category]], not CDA `scopeDomain`. Issue Category is Jira-as-is on the record.
- [Which Defect Releases and time window does the spec cover?](issues/08-which-releases-and-time-window.md) — Corpus = all history; bucket = current [[Defect Release]] name (exact). Unscheduled ≠ empty. Two ranked series: [[Calendar-shaped Defect Release]] vs [[Standing Defect Release]] (Never / Urgent Research stay standing; not mixed onto `YY.MM`). Chart window = corpus.
- [Who assigns category when Jira is silent?](issues/09-who-assigns-category-and-regression.md) — Overlays persist only on [[Overlay accept]] by a [[Trends operator]]. Model may draft all three including gist; sanitizer-passed source; persist rejects PII on gist. No CDA/Stage 5/rca mechanical fill. [[Attention set]] = Escalated ∪ Regression (~184), first queue. Expected fill (raised in ticket 11) = majority of 936 per overlay. ADD on accept for Delivery surface/Capability; RCA class closed. Live page may show Affected Customers text from Jira; names and ServiceNow ids never on the durable record, gist, test-planning export, or tracked files.
- [What does the manager page show versus the durable record?](issues/10-manager-page-versus-durable-record.md) — [[Manager page]] is strip + Delivery surface / Capability ranking + two Release sections (volume, Fix lead time, Regression count + [[Regression rate]]) + 7-row RCA mix. Independent splits, one at a time (default Escalated); dedicated Regression inside each section; rate = Yes / bucket volume. Click-through is [[Bucket list]] then [[Issue detail]] (gist and names only on detail). [[Trends record]] is one row per Customer Defect; no names, ids, summary, `hasServiceNowCase`, or derived lead time. Overlay-accept UI is not on this page. Jira project and Issue Category are not charts. **Amended for v1 (plan Stage 5):** standing [[Customer ranking]] is on `/` from gitignored `live/customer-index.json`; drawer gains [[Customer breakdown]] of the clicked mark; names stay off the Trends record and export. Not a page-level customer filter.
- [What does a cheap manager view of the locked charts look like?](issues/11-cheap-manager-view.md) — This is the page. Fix lead time mark = range to p75 + median tick. Click-through = right-hand drawer. Expected overlay fill = majority of 936 per overlay (Attention set first); unlabeled remainder visible; not 100%; persist still Overlay accept. [[Manager-ready]] = unlabeled under 50% on all three (implementation milestone, not a binary ship gate). Prototype: [prototypes/11-cheap-manager-view.html](prototypes/11-cheap-manager-view.html) (intended reading).

## Not yet specified

- Output root, port, and refresh cadence (implementation, after this map).
- How much of Customer Defect Triage ingest to reuse versus a separate source policy.
- Overlay-accept operator surface (not the Manager page) — implementation, after this map.

## Out of scope

- Extending Customer Defect Triage on `:4319`.
- The knowledge dashboard (`tools/knowledge-dashboard`).
- Auto-injecting scenarios or XF patterns into qa-plan-orchestrator.
- Priority as a dimension.
- Auto-assign to Jira.
- Source projects `BCEN` and `BHDE`.
- Shipping the live dashboard on this map (next effort).
- Using qa-browser-test Product defects as the population.
- Using Customer Defect Analysis `changeStatus` (or comment mining) as the dashboard Regression bit — Jira Regression = Yes is the predicate.
- Using Jira project or Issue Category as [[Delivery surface]] or [[Capability]].
- Writing Customer Defect Trends tokens into `skills/qa-plan-orchestrator/references/surface-coordinates.md`.
- Automatic hyphen roll-up of Delivery surface tokens, or a Cross-surface bucket.
- CSS SLA, first-comment, In Triage enteredAt, or Escalated-at as [[Fix lead time]].
- Age (now minus `created`) as Fix lead time, or subtracting waiting-on-customer / waiting-on-support.
- Mean as a v1 Fix lead time series. A `Fixed` resolution as the close predicate (that name is unused).
- Using [[Issue Category]] or CDA `scopeDomain` as [[RCA class]].
- Multi-label RCA class, an open ADD registry for RCA class, or storing Unknown / CDA tokens / Jira resolution names as RCA class values.
- Created-in or closed-in train, or first-named-from-changelog, as the per-Release bucket. Fix Version as that axis.
- Trailing created-date or trailing-N membership cut. A trailing default chart window the manager widens.
- Folding Unscheduled and empty into “no train.” Folding dotted patches into parent `YY.MM`, or stripping parenthetical aliases.
- Mixing Never, Urgent Research, or other [[Standing Defect Release]] names onto the calendar-shaped ranked series. Treating Urgent Research as Unscheduled.
- Silent overlay persist, overlay write-back to Jira, or a Jira Done-gate for overlay accept.
- Mechanical fill of overlays from CDA, Stage 5, rca.md, Issue Category, or Jira project. Requiring CDA before RCA class may be assigned.
- Requiring all 936 labeled before the binary ships, or treating keys outside the [[Attention set]] as out of the dashboard. Majority labeled is the expected fill and [[Manager-ready]] bar, not 100% and not a code ship gate.
- Persisting Affected Customers text or ServiceNow case ids on the durable record, [[RCA gist]], test-planning export, or tracked files.
- Treating customer as a third overlay axis, or a page-level customer filter that recomputes every chart for one name. Standing [[Customer ranking]] from `live/customer-index.json` is in v1; names stay off the [[Trends record]].
- Overlay-accept UI or unaccepted drafts on the [[Manager page]].
- Teams/Feishu card of the Manager page on v1.
- Jira project or [[Issue Category]] as a chart or split on the Manager page.
- Always-on corpus issue table; hover-to-reveal names; names or gist on the [[Bucket list]].
- Escalated × Regression 2×2 on every chart, or treating the split control as a complement-hiding filter.
- Stacking open vs Done on volume as a second encoding beside Escalated / Regression.
- Storing summary, `hasServiceNowCase`, or derived Fix lead time on the [[Trends record]].
- Clicking population N as a 936-key roster.
