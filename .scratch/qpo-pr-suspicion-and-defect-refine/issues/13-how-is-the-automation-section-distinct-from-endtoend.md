# How is the Automation section distinct from EndToEnd?

Type: grilling
Status: resolved
Blocked by: 05, 12

## Question

QPO already has a canonical `EndToEnd` layer ([e2e-coverage-rules.md](../../../skills/qa-plan-orchestrator/references/e2e-coverage-rules.md)): golden journeys `[happy-path]` / `[interruption]` / `[error-recovery]`, ≤3 per feature surface, executed by `qa-browser-test`. The destination now also requires a **dedicated Automation section** with unit-coverage suggestions and e2e-coverage suggestions for `qa-wdio-author`.

[What does qa-wdio-author currently extract from the QA plan?](12-what-does-qa-wdio-author-extract-from-the-qa-plan.md) is the consume fact base.

Resolve:

1. One markdown section vs two (unit vs e2e) vs a sidecar JSON next to `qa_plan_final.md`.
2. That this section is **not** the `EndToEnd` canonical layer and **not** the suspicion-findings appearance in [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md).
3. The glossary heading so `CONTEXT.md` can take it.
4. Whether missing the section blocks Phase 7 promotion.

Do not let WDIO e2e suggestions replace QE EndToEnd journeys. Do not let unit suggestions become product-code patches.

## Answer

**Glossary term: [[Automation suggestions]]** (`CONTEXT.md`). Heading `## Automation suggestions`. Not `EndToEnd`, not [[Change-impact findings]], not the [[Automation plan]] (`qa-wdio-author`’s `work/automation_plan.md`). Do not say “Automation section” as a second name.

**Vehicle.** One `##` markdown section in `qa_plan_final.md` on `simplified` (Dynamic-template-v5). Not two `##` headings, not a sidecar JSON next to the plan, not a hybrid, not a Coverage Draft layer, not a member of `REQUIRED_LAYERS` / `CANONICAL_TOP_LAYERS`. QPO authors it. `qa-wdio-author` consumes the e2e half ([How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md)). Unit rows are QE/SE reminders; QPO never writes product unit tests or WDIO.

**Distinct from EndToEnd.** `- EndToEnd` stays the Coverage Draft golden-journey layer (`[happy-path]` / `[interruption]` / `[error-recovery]`, ≤3 per feature surface), executed by `qa-browser-test`. This section never lives under `- EndToEnd`, never uses `* <P#>` grammar (`parseQaPlan` would execute those leaves), and does not substitute for a missing `- EndToEnd` layer.

**Distinct from Change-impact findings.** Second vehicle. Not the CIF table, not CIF `covers` pointers, not a Coverage Draft layer. CIF covering scenarios stay QE-executable; suggestion rows are not those scenarios.

**Placement.** After Journey Synthesis Table (last `##` in the boilerplate). CIF stays adjacent to Journey Synthesis:

Coverage Draft → Coverage Lens Dispositions → Source Traceability Audit → `## Change-impact findings` → Journey Synthesis Table → **`## Automation suggestions`**.

**Interior.** Always both `###`, unit first, each a table (not scenario bullets, not nested free-text lists):

- `### Unit-coverage suggestions` — columns [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md)
- `### E2e-coverage suggestions` — columns [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md)

**Empty state.** Parent `##` always present. Both `###` always present. Zero rows in a half → that `###` plus `No unit-coverage suggestions` / `No e2e-coverage suggestions` (no table, no dash row). Both empty → both sentences. Missing parent `##` or a missing `###` is a `blocking_gap` (`planContract` on `simplified`; Phase 6 skipped). Empty does not substitute for missing `- EndToEnd`.

**Refine.** Live generate and live `--refine` regenerate both tables from current [[Generator-visible]] [[GitHub change impact]] + feature scope ([Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)). Hand-edits to the tables are not durable. Frozen-bound Refine recaptures neither family, so it does not rebuild from a new search. No DA ingest ([How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md)). Scenario-title `add | merge-into | supersede | no-change` does not apply here (`qa-browser-test` does not read this section).

**Not this ticket.** Unit columns → [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md). E2e columns → [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Consume fail-closed → [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md). Markdown prototype → [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md). Feishu card is not this ticket ([How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md) is CIF warn only). Volume rail stays map fog.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. [What does qa-wdio-author currently extract from the QA plan?](12-what-does-qa-wdio-author-extract-from-the-qa-plan.md) is the consume fact base. [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md) already locked `## Change-impact findings` as not this section. Glossary heading waits on the vehicle. Unit/e2e row fields stay [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md) and [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md).
- 2026-08-28: Round 1 agreed Q1 option 1 (one `##` markdown section in `qa_plan_final.md`, two sub-parts unit vs e2e; not sidecar, not two `##`, not hybrid). Q2 option 1 (`- EndToEnd` stays QE golden journeys; payload never under `- EndToEnd`, never `REQUIRED_LAYERS` / `CANONICAL_TOP_LAYERS`, never `* <P#>` grammar; unit rows are suggestions not product-code patches). Q3 option 1 (second vehicle, not the CIF table / `covers` pointers / Coverage Draft layer). Q4 option 1 (must-carry; missing payload is `blocking_gap`; empty allowed; does not substitute for missing `- EndToEnd`). Round 2 probes heading/glossary, placement among other `##`s, interior shape, empty state, and whether live Refine derives the section.
- 2026-08-28: Round 2 agreed Q5–Q9 option 1 (`## Automation suggestions` / glossary [[Automation suggestions]]; after Journey Synthesis Table; two always-present `###` tables unit then e2e; empty-state sentences per half; live Refine derives both tables). Resolved.
