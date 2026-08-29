# How does suspicion appear in qa_plan_final.md?

Type: grilling
Status: resolved
Blocked by: 05, 08

## Question

[What counts as a suspicion the planner must surface?](08-what-counts-as-a-suspicion-the-planner-must-surface.md) names the kinds as [[Change-impact finding]]s. [Which generators does this ship on?](05-which-generators-does-this-ship-on.md) names the pipeline (`simplified` / Dynamic-template-v5). That generator does **not** require an `Applies to:` line; do not assume Current QPO scenario-matrix grammar.

How must those findings appear in the promoted `qa_plan_final.md` so QE cannot miss them, and so later Refine can add/merge/supersede them?

Resolve: a dedicated section vs inline scenario fields vs risk-table rows vs header metadata; the claim vehicle for named-coordinate drop (not `Applies to:`); how an open-PR **warn** is typed (not a buried sentence); whether combined transitions are forbidden by validator; whether timestamp/meaning oracles have a required shape. Keep `qa-browser-test` executing the plan, not owning a new oracle engine.

This ticket does **not** own the Automation section (unit vs e2e suggestions for `qa-wdio-author`). That is [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md), [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md), and [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md).

## Answer

Hybrid on `simplified` (Dynamic-template-v5). The promoted `qa_plan_final.md` carries a dedicated **`## Change-impact findings`** index **and** `* <P#>` covering scenarios (action + nested expected). Index-only is invalid (ticket 08 requires executable coverage; `parseQaPlan` would not run a table). Header metadata, Source Traceability / `RISK-###`, and Coverage Draft layer-as-index are not the vehicle. `qa-browser-test` keeps executing those scenario leaves; it does not grow an oracle engine and does not read the table.

**Section.** `## Change-impact findings` after Source Traceability Audit, before Journey Synthesis Table. Always present. Zero mints → heading plus `No Change-impact findings minted` (no table, no dash row). Missing section is a `blocking_gap`. Heading is the plural of [[Change-impact finding]]; do not mint a second name. Not `EndToEnd`, not a Coverage Draft layer, not the later Automation section.

**Row grain.** One row per `(change_id, kind, subject)`. No `CIF-###` / `RISK-###` namespace.

**Subject.** Mint remains the non-empty `github_traceability_*` cell (ticket 08).
- `named-coordinate-drop`: spine `token/mode` copied from this run’s `platform_matrix` when the cell names that surface and/or mode. Inventing a token not on the menu is a `blocking_gap`. Not on the menu → verbatim fragment, or `oos` via [[Unsupported execution unit]].
- `collapsed-transition` / `unbound-oracle` / `unexercised-fallback`: verbatim named fragment from that kind’s mint cell.

**Claim vehicle (named-coordinate drop).** Table pointer + executable naming. `Applies to:` is **not** required (no Phase 6). When present, it must include the subject `token/mode`. When absent, title and/or action must name that coordinate distinctly. No `Coordinates:` / `Surfaces:` field. Coverage-brief `Risk.surfaces` (`Library`) is too coarse.

**Pointers (`covers`).** Verbatim scenario title after `* <P#> ` (same string as Journey Synthesis). Any Coverage Draft layer. Several findings may share a title.
- named-coordinate-drop: one or more titles that together make the subject executable.
- collapsed-transition: exactly one title.
- unexercised-fallback: exactly one title, **its own** negative/sentinel scenario (not a happy-path clause).
- unbound-oracle: **every** live title that claims that changed condition; empty set = unmet (`add`). `covered` only if each listed title binds the `regression_oracle` tokens.
- `oos`: the Out of Scope / Assumptions leaf.

**Validator.**
- Combined minted `state_transition`s still OR-combined in one title **or** one action (“A or B”) → `or-combined` (`block` if merged, `warn` if open). Empty `—` does not mint. Filter vs selector is **not** collapsed-transition on BCIN-9016 PR-1655.
- Unbound oracle: claiming scenario’s nested expected must carry the GitHub-named source/format/sentinel tokens. A format-only stand-in is `stand-in-oracle`. No new `Oracle:` field.

**Status (not a buried sentence).** `covered` | `warn` | `block` | `oos`. `warn` = unmet + open (promotion proceeds). `block` = unmet + merged (`blocking_gap`). `covered` = pointer satisfies the kind; `state` still shows `open` when the PR is open. `oos` = justified named-coordinate Out of Scope only.

**Justified OOS (named-coordinate drop only).** Table row `status: oos` + Coverage Draft Out of Scope leaf that names **that** coordinate and one allowed reason: `not-this-feature`, `unsupported-execution-unit`, `operator-override` (names the coordinate and why). Global consumption lock is not a pointer target. Other kinds cannot `oos`.

**Columns** (table only when ≥1 atom):

| Column | Rule |
|---|---|
| `change_id` | Traceability `change_id` |
| `kind` | `named-coordinate-drop` \| `collapsed-transition` \| `unbound-oracle` \| `unexercised-fallback` |
| `subject` | See Subject above |
| `mint` | `surfaces` \| `state_transition` \| `regression_oracle` \| `changed_condition` \| `boundary` |
| `state` | `open` \| `merged` |
| `status` | `covered` \| `warn` \| `block` \| `oos` |
| `covers` | Semicolon-separated titles, or `—` if unmet with no pointer |
| `reason` | `—` when `covered`; else `missing-cover` \| `pointer-unresolved` \| `or-combined` \| `stand-in-oracle` \| `applies-to-omits-subject` \| `title-omits-subject` \| `fallback-buried` (warn/block); `not-this-feature` \| `unsupported-execution-unit` \| `operator-override` (`oos`) |

No hunk/quote column. No sidecar-only index.

**Refine.** Table is **derived** from current [[Generator-visible]] [[GitHub change impact]] on initial draft and every live Refine ([Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)). Not a hand-edited durable object. Frozen-bound Refine recaptures neither, so it does not rebuild from a new search. `add | merge-into | supersede | no-change` still target covering scenarios / OOS leaves (verbatim title). New unmet mint → scenario `add` (or named-coordinate `oos`). Mint gone → drop the table row; do **not** auto-delete scenarios. Unresolved pointers after apply are `warn` / `block`. **Same-title `supersede`:** replace the scenario body and keep the title (unbound-oracle strengthen-in-place). Duplicate-title apply is allowed when `disposition` is `supersede` and `target_title` equals `scenario_title`. Defects-analysis ingest is **none** ([How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md)).

**Not this ticket.** Automation section → [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Feishu card → [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md). Concrete markdown → [Prototype the Change-impact findings section](18-prototype-the-change-impact-findings-section.md). Volume rail stays map fog.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Automation heading stays [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Feishu warn and volume rail stay map fog. Missing product-test rows stay [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md).
- 2026-08-28: Round 1 agreed Q1 option 1 (hybrid: dedicated `##` Change-impact findings table + `* <P#>` covering scenarios; index-only is invalid). Q2 option 1 (claim vehicle = table pointer + executable naming; `Applies to:` honored when present, never required; no new `Coordinates:` field). Q3 option 1 (validator forbids OR-combined minted `state_transition`s). Q4 option 1 (semantic bind of `regression_oracle` tokens on the existing nested expected bullet; no new `Oracle:` field; no QBT oracle engine). Round 2 probes heading/empty state, row identity, warn typing, justified OOS appearance, and whether Refine derives the table or treats rows as first-class dispositions.
- 2026-08-28: Round 2 agreed Q5 option 1 (`## Change-impact findings` after Source Traceability Audit, always present, empty state, missing section is `blocking_gap`). Q6 option 1 (one row per `(change_id, kind, subject)` atom; no `CIF-###`). Q7 option 1 (status `covered` | `warn` | `block` | `oos`; open+unmet is `warn`; merged+unmet is `block`; open+met is `covered` with `state: open`). Q8 option 1 (OOS = table row + Out of Scope leaf that names that coordinate; other kinds cannot `oos`). Q9 option 1 (table derived from generator-visible GitHub; Refine dispositions target covering scenarios/OOS leaves; drop row when mint gone, do not auto-delete scenarios). Round 3 probes how `<subject>` is spelled, pointer cardinality per kind, and in-place Refine for strengthen-in-place.
- 2026-08-28: Round 3 agreed Q10 option 1 (named-coordinate-drop subject is spine `token/mode` on the menu, else verbatim fragment / Unsupported execution unit OOS; other kinds use verbatim mint-cell fragments). Q11 option 1 (pointer = verbatim titles after `* <P#> `, kind cardinality; unbound-oracle lists every claiming title; any Coverage Draft layer). Q12 option 1 (same-title `supersede` replaces the body and keeps the title for strengthen-in-place). Round 4 probes the table column set, then this ticket can close.
- 2026-08-28: Round 4 agreed Q13 option 1 (eight-column table: `change_id`, `kind`, `subject`, `mint`, `state`, `status`, `covers`, `reason`; empty state is the Q5 sentence, not a dash row). Resolved. Prototype and Feishu-card appearance graduated to [Prototype the Change-impact findings section](18-prototype-the-change-impact-findings-section.md) and [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md).
- 2026-08-28: [How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md) resolved **no ingest**. Findings table stays GitHub-derived only.
