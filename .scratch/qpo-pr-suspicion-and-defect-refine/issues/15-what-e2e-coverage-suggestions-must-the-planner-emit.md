# What e2e-coverage suggestions must the planner emit?

Type: grilling
Status: resolved
Blocked by: 04, 12, 13

## Question

`qa-wdio-author` authors **Library WDIO** from `qa_plan_final.md`. It does not use `test_progress.md`. The destination wants **detailed e2e-coverage suggestions** in the Automation section, from PRs + feature scope, so that skill can create the cases.

[What did the BCIN-9016 plan and GitHub evidence actually omit?](04-what-bcin-9016-plan-and-github-evidence-omitted.md) shows consumption-only lock, combined filter-or-selector, and format-only stamp oracles — the e2e half must not repeat those collapses. [What does qa-wdio-author currently extract from the QA plan?](12-what-does-qa-wdio-author-extract-from-the-qa-plan.md) is the consume fact base. [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) names the section.

Resolve: required fields per suggested WDIO case (surface, `/edit` vs consumption, transition, oracle, fixture role, skip-with-reason for non-Library); whether rows map 1:1 to `selected_cases`; whether P0/P1 of the QE plan is the WDIO default or a separate automation priority; whether “report filter” and “selector” must be separate rows. Do not author WDIO in QPO. Do not bind Automation-environment object IDs here unless a later ticket says so.

## Answer

**Glossary term: [[E2e-coverage suggestion]]** (`CONTEXT.md`). A row of `### E2e-coverage suggestions` under [[Automation suggestions]]. Not a Coverage Draft scenario, not `EndToEnd`, not a [[Change-impact finding]], not a [[Unit-coverage suggestion]], not a `selected_cases` dump (no `id`, no `spec_path`, no bind GUIDs). QPO does not author WDIO.

**Audience.** QE carries the row in `qa_plan_final.md`. `qa-wdio-author` consumes Library rows ([How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md)). A row does **not** discharge a [[Change-impact finding]] — that stays a QE-executable scenario. CIF covering scenarios, `EndToEnd` golden journeys, and unit rows never suppress an e2e row.

**Library-authorable.** The Surface coordinate’s first `-` segment is `Library`. `/edit` is how Library authoring is opened — write `mode: authoring`, not the URL.

**Mint a Library row** — all of:

1. `change_id` is [[Generator-visible]] (`open` or `merged`; closed-unmerged has no row).
2. At least one of that change’s `surfaces` / `state_transition` / `changed_condition` / `boundary` / `regression_oracle` is a citeable non-empty cell.
3. A phraseable user action exists: non-empty `state_transition`, **or** a spine/ledger dimension value already named as a distinct user transition that this `change_id`’s `surfaces` / `changed_condition` implicates, **or** non-empty `changed_condition` (feature scope phrases that cell). Surfaces-only with `changed_condition` also `—` does **not** mint a Library row — coordinate coverage stays CIF / QE.
4. The `surface` is Library-authorable.
5. No justified CIF Out of Scope for that Library coordinate. A global consumption lock is **not** justified OOS and cannot suppress `authoring`.

Jira AC cannot mint. Agent judgment cannot mint. Coverage Draft / `EndToEnd` titles cannot mint. Missing existing WDIO cannot mint (QPO does not read `tests/wdio/`). Empty `—` does not mint.

**Split.** Distinct named user transitions stay distinct rows — not a cross-product, no OR-combine (`filter or selector` is a planner-contract miss). Split sources: GitHub `state_transition` values, plus implicated spine/ledger dimension values (the BCIN-9016 filter vs selector split that CIF did not mint from PR-1655). Design/Confluence prose counts only once it is already in the spine or a GitHub cell. `mode` splits the same way from GitHub `surfaces` and spine `platform_matrix.modes` for that surface.

**Mint a skip row.** Generator-visible `change_id` whose GitHub-named coordinate is **not** Library-authorable (BIWeb, Workstation, iOS, Android, iServer, native, or any other first segment ≠ `Library`). One row per `(change_id, surface)`. Do not explode non-Library filter vs selector. Unsupported execution unit is this skip, not silent omit. Justified Library CIF OOS **drops** the Library row (Q7) — it does not become a skip.

**Grain.** Library uniqueness is `(surface, mode, transition, oracle, sentinel)`. Matching tuples from several `change_id`s **merge**: `change_id` is semicolon-separated (stable sort). Differing `oracle` or `sentinel` stay two rows. `fixture_role`: named role wins over `—`; two disagreeing named roles → do not merge. Skip uniqueness stays `(change_id, surface)` — do not merge skip rows across changes.

**1:1 `selected_cases`.** Each Library row (`skip` is `—`) is intended one future `selected_cases` row. Skip rows are not `selected_cases`. Fail-closed if the planner invents or drops is [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md). A table of only skip rows is valid producer output.

**No priority column.** Do not copy QE P0/P1. Do not invent an automation P0/P1.

**Columns** (table only when ≥1 row of either kind; empty half stays the ticket-13 sentence `No e2e-coverage suggestions`):

| Column | Rule |
|---|---|
| `change_id` | Traceability `change_id` (semicolon-separated after a Library merge) |
| `surface` | Surface coordinate token |
| `mode` | `authoring` \| `consumption` \| `—`. Never `authoring or consumption` in one cell. |
| `transition` | One named user transition. Library: never blank. Skip: `—`. |
| `oracle` | GitHub-named source/format, not a format-only stand-in. `—` only when that `change_id`’s `regression_oracle` is `—` (and on skip rows). |
| `sentinel` | Own cell so it cannot be buried in `oracle`. `—` only when that `change_id`’s `boundary` **and** `changed_condition` are `—` (and on skip rows). |
| `fixture_role` | Named object role; never GUID, bind-map key, or Automation-environment id. `—` allowed. |
| `skip` | `—` on Library-authorable rows; non-empty reason on skip rows |
| `state` | `open` \| `merged` |

No `status`. No `covers`. No `priority`. Never `* <P#>`. No `id` / `spec_path` / `repo`.

**Skip reason.** Free text that names the Surface coordinate (or its first `-` segment) and why `qa-wdio-author` will not author it. Closed why-shapes: first segment is not `Library`; iServer / native / other non-Library product surface GitHub named. Not a bare `out of scope`. BIWeb is browser-executable for QBT and still skip here.

**Library `—` rules.** `change_id`, `surface`, `transition` never blank. `mode` is `—` only when neither GitHub `surfaces` nor spine `platform_matrix.modes` names authoring/consumption for that surface. `oracle` / `sentinel` as above. `fixture_role` may be `—`. `skip` is `—`. Skip row: `change_id`, `surface`, skip reason never blank; `mode` / `transition` / `oracle` / `sentinel` / `fixture_role` are `—`.

**Promotion.** Missing WDIO never `blocking_gap`. Open and merged Library rows both promote. Missing parent `##` or `### E2e-coverage suggestions` still `blocking_gap` ([How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md)). Malformed required cell is `blocking_gap` — planner contract, not SE, not `qa-wdio-author`. Includes: blank required cell; invented `transition` not in GitHub/`state_transition`/implicated spine values; OR-combined `filter or selector`; `authoring or consumption` in one `mode` cell; format-only `oracle` when GitHub named a source; GUID / bind key in `fixture_role`; empty `skip` on a non-Library row; non-empty `skip` on a Library row; duplicate Library uniqueness tuple; duplicate skip `(change_id, surface)`.

**Refine.** Live generate and live `--refine` derive the table from current [[Generator-visible]] [[GitHub change impact]] + spine implication ([Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)). Mint gone, or justified CIF OOS now covers that Library coordinate → **drop** those rows. Skip reason changes → replace the skip row. Do not convert an e2e row into a Coverage Draft scenario or a [[Change-impact finding]]. Frozen-bound Refine recaptures neither family, so it does not rebuild from a new search. Hand-edits are not durable.

**Not this ticket.** Consume fail-closed → [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md). Markdown prototype → [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md). Bind-map / Automation-environment object IDs stay map fog. Feishu warn stays [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md) (CIF only). Product WDIO authoring stays map Out of scope.

## Comments

- 2026-08-28: [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) resolved. This table is `### E2e-coverage suggestions` under `## Automation suggestions` (glossary [[Automation suggestions]]). Always present; empty → `No e2e-coverage suggestions`. Never `* <P#>` and never a substitute for `- EndToEnd`. Live Refine derives the table. This ticket owns columns, 1:1 vs `selected_cases`, P0/P1 vs automation priority, and filter-vs-selector grain. Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md).
- 2026-08-28: [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md) resolved. Unit half is [[Unit-coverage suggestion]] rows (SE actor / QE carrier; mint = no paired unit-test path; never `blocking_gap` on missing tests). WDIO / Playwright / e2e paths do not suppress that mint. This ticket still owns the e2e half only; `qa-wdio-author` does not consume unit rows.
- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Heading / empty-state / live Refine / never-`* <P#>` stay [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md). Bind-map / Automation-environment object IDs stay map fog unless this ticket forces them. Product WDIO authoring stays map Out of scope.
- 2026-08-28: Round 1 agreed Q1 option 1 (glossary [[E2e-coverage suggestion]]; QE carrier; `qa-wdio-author` consumes; not a `selected_cases` dump; does not discharge CIF). Q2 option 1 (GitHub cells mint; feature scope phrases, not invents; Coverage Draft / `EndToEnd` / Jira AC / missing WDIO / empty `—` / agent judgment cannot mint). Q3 option 1 (CIF covering / `EndToEnd` / unit rows never suppress). Q4 option 1 (distinct named transitions stay distinct rows; no OR-combine; not a cross-product). Round 2 probes feature-scope split sources, non-Library skip, CIF OOS vs e2e, P0/P1, and 1:1 with `selected_cases`.
- 2026-08-28: Round 2 agreed Q5 option 1 (split sources = GitHub `state_transition` plus implicated spine/ledger dimension values; not Coverage Draft / Jira AC alone / invented permutations / full cross-product). Q6 option 1 (same table, `skip` cell; non-Library GitHub-named coordinates get a skip reason). Q7 option 1 (justified CIF OOS for a Library coordinate suppresses that Library e2e row; global consumption lock cannot suppress `/edit`; unsupported execution unit is skip-with-reason). Q8 option 1 (no priority column). Q9 option 1 (Library `skip: —` rows are 1:1 with future `selected_cases`; skip rows are not). Round 3 probes columns, skip grain, `—` rules, malformed `blocking_gap`, and Refine.
- 2026-08-28: Round 3 agreed Q10 option 1 (nine columns; Library grain `(change_id, surface, mode, transition)`; `sentinel` own cell; `fixture_role` named, never GUID). Q11 option 1 (skip grain `(change_id, surface)`; other cells `—`). Q12 option 1 (closed `—` rules). Q13 option 1 (missing WDIO never `blocking_gap`; malformed required cell is). Q14 option 1 (open PRs mint the same; live Refine drops when mint gone or justified Library OOS). Round 4 probes transition-when-no-named-action, change_id merge vs two TCs, and skip-reason shape.
- 2026-08-28: Round 4 agreed Q15 option 1 (`transition` from `changed_condition` when `state_transition`/spine do not name one; surfaces-only does not mint a Library row). Q16 option 1 (merge identical Library `(surface, mode, transition, oracle, sentinel)` across `change_id`s; amends Q10 uniqueness; skip grain unchanged). Q17 option 1 (skip reason names the coordinate and why; BIWeb is skip here). Resolved.
