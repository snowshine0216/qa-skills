# How does qa-wdio-author consume the Automation section?

Type: grilling
Status: resolved
Blocked by: 12, 15

## Question

QPO authors the Automation section. `qa-wdio-author` must use the e2e half to create cases. Today the planner infers TCs from the whole `qa_plan_final.md`; mechanical parsers only special-case privilege-hide.

[What does qa-wdio-author currently extract from the QA plan?](12-what-does-qa-wdio-author-extract-from-the-qa-plan.md) is the fact base. [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md) names the payload.

Resolve the consume contract: required heading / table / sidecar; fail-closed if the section is missing vs fall back to today’s whole-plan inference; whether `qa-wdio-planner` may invent cases not listed; how skips and non-Library rows flow into `automation_plan.md`. Change `qa-wdio-author` only enough to honor that contract. Do not rewrite its halt taxonomy, bind-map, or CI-green rules in this ticket.

## Answer

**Consume payload.** `qa-wdio-author` load-bears `## Automation suggestions` / `### E2e-coverage suggestions` on `--qa-plan` `qa_plan_final.md`. Not a sidecar next to the plan ([How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md)). Not `EndToEnd`, not [[Change-impact findings]], not `### Unit-coverage suggestions`, not Coverage Draft. Privilege-hide detector stays independent and does **not** add a `selected_cases` row.

**Trust the table.** Consume does not open `github_traceability_*`, `github_raw_diff_*`, the coverage ledger, or CIF. Mint and malformed-cell `blocking_gap` stay QPO `planContract`. A parseable table is authored 1:1.

**Mechanical extract** (run-internal, under the `qa-wdio-author` run `context/`; not a QPO sidecar). Written after `--qa-plan` is stamped and **before** `qa-wdio-planner` spawns. Planner case source is this extract, not the whole plan. `promoteDraft` 1:1-checks the draft against it. Plan-stage Skips render from it.

**Parse** (else `inputs-unconfirmed`, no planner spawn). Parent `## Automation suggestions` present. `### E2e-coverage suggestions` present. Missing unit `###` does **not** halt consume. Under the e2e `###`: blank lines plus **either** the exact sentence `No e2e-coverage suggestions` **or** one pipe table — not both, no dash row, no other non-blank prose.

Table headers (exact, case-sensitive; cells by name): `change_id`, `surface`, `mode`, `transition`, `oracle`, `sentinel`, `fixture_role`, `skip`, `state`. Extra or missing headers → unparseable. Library row: `skip` is `—`; `change_id`, `surface`, `transition` non-empty. Skip row: `skip` non-empty; `change_id`, `surface` non-empty. Duplicate Library uniqueness `(surface, mode, transition, oracle, sentinel)` or duplicate skip `(change_id, surface)` → unparseable.

**Zero Library-authorable rows** (empty-state sentence, or only skip rows): `inputs-unconfirmed`. Do not author. Do not relax `selected_cases` non-empty. No `work/automation_plan.md`. Halt says 0 Library-authorable [[E2e-coverage suggestion]]s and that skip reasons live on `qa_plan_final.md` `### E2e-coverage suggestions`. Do not inline every skip bullet into `halt_inputs.md`. Leftover `comprehensive` / pre-ship plans are not a silent fallback — regenerate or live `--refine` on `simplified` first ([What happens to already-stamped comprehensive runs after new ones are refused?](17-what-happens-to-already-stamped-comprehensive-runs.md) owns leftover QPO resume, not a consume dual-path).

**Library 1:1.** Each Library `skip: —` row becomes exactly one `selected_cases` row, **table order**. Planner may not invent or drop. Operator request (`spec_path` / `tc` / prose) may name WDIO identity but must not change the set. Already-automated WDIO stays a row (`mode` `refactor` vs `create` is planner). Open and merged both author. Shared `spec_path` across rows is allowed. Skip rows are never `selected_cases`.

**Frozen fields.** Extract composes, planner copies byte-equal (cells trimmed, then interpolated):

- `purpose` = `{surface} [{mode}]: {transition}. Oracle: {oracle}. Sentinel: {sentinel}.` — including `—` cells. No `change_id`, `state`, `skip`, or `fixture_role`. One space after `]`, after `Oracle:`, after `Sentinel:`.
- `objects` = `[]` when `fixture_role` is `—`; otherwise a one-element array of that named role. No GUIDs. Planner must not add, drop, or rename.

Planner mints `id` / `spec_path` / the rest of `wdio-author-contract/v1` from the WDIO checkout. `binding_requirements` stays planner (empty when checkout constants already identify the target). Bind halt / `--bind-map` / CI-green unchanged. Automation-environment object IDs stay a bind halt, not a QPO cell.

Disagreement after draft (count, order, `purpose`, or `objects`) → `analysis-unconfirmed` (existing bounded retry). No new `HALT_REASON`.

**Planner / implementer reads.** Case source is extract (analyze) then contract (author). Coverage Draft, `EndToEnd`, CIF, and the unit table are not case sources. Implementer may still read Pre-Requisites / Common Setup; `evaluateAuthorCompletion` still gates declared paths.

**Skips on the [[Automation plan]].** Only when inputs passed (≥1 Library row). One bullet per skip row, table order: `` `{change_id}` `{surface}`: {reason} ``. Not a contract JSON array. Not part of `PLAN_DIGEST` (`--approve-plan` still attests the contract digest; skip prose is a derived projection, overwritten on render).

**Not this ticket.** Markdown look → [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md). Halt taxonomy, bind-map schema, CI-green rules: unchanged. Product WDIO bodies stay map Out of scope.

## Comments

- 2026-08-28: [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) resolved producer shape: `## Automation suggestions` / `### E2e-coverage suggestions` (glossary [[Automation suggestions]]); must-carry; empty-state sentence when zero rows; derived on live Refine. This ticket still waits on [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md) for the e2e payload. Do not consume `EndToEnd` or [[Change-impact findings]] as the e2e half. Do not confuse this heading with the [[Automation plan]].
- 2026-08-28: [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md) resolved. `qa-wdio-author` does **not** consume `### Unit-coverage suggestions` ([[Unit-coverage suggestion]] is SE actor / QE carrier). This ticket is the e2e half only.
- 2026-08-28: [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md) resolved. Payload is [[E2e-coverage suggestion]] rows (nine columns; Library `skip: —` intended 1:1 with `selected_cases`; skip rows are not `selected_cases`; no `id` / `spec_path` / GUIDs on the producer table). This ticket owns fail-closed consume, whether `qa-wdio-planner` may invent or drop listed Library rows, and how skip rows flow into the [[Automation plan]]. All-skip table is valid producer output — empty `selected_cases` vs halt is this ticket.
- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Vehicle is `## Automation suggestions` / `### E2e-coverage suggestions` in `qa_plan_final.md` — no sidecar ([How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md)). Do not consume `EndToEnd`, [[Change-impact findings]], or `### Unit-coverage suggestions`. Do not rewrite halt taxonomy, bind-map, or CI-green. Privilege-hide detector stays. Operator-request subset/superset and mechanical-vs-planner *how* wait on this round.
- 2026-08-28: Round 1 agreed Q1 option 1 (missing/unparseable parent `##` or `### E2e-coverage suggestions` fail-closes; no whole-plan fallback; leftover comprehensive is not a silent fallback). Q2 option 1 (Library `skip: —` is strict 1:1 with `selected_cases`; no invent, no drop). Q3 option 1 (skip rows project into [[Automation plan]] Skips; not `selected_cases`; no new contract JSON array in this ticket). Q4 option 1 (zero Library-authorable rows halt; do not author; do not relax `selected_cases` non-empty). Round 2 probes halt site, operator-request vs 1:1, how 1:1 is machine-checked, skip-bullet grain, and already-automated listed rows.
- 2026-08-28: Round 2 agreed Q5 option 1 (missing/unparseable/zero Library → `inputs-unconfirmed` before planner spawn; 1:1 disagreement → `analysis-unconfirmed`). Q6 option 1 (operator request cannot drop or add Library rows). Q7 option 1 (mechanical extract freezes `purpose` + `objects`; planner fills `id` / `spec_path`). Q8 option 1 (one Skips bullet per skip row). Q9 option 1 (already-automated listed row stays `selected_cases`; refactor vs create is planner). Round 3 probes all-skip vs Automation-plan existence, purpose template, objects freeze vs `binding_requirements`, privilege-hide detector, and whether skip bullets are digest-attested.
- 2026-08-28: Round 3 agreed Q10 option 1 (zero Library: no Automation plan; halt points at the QA plan). Q11 option 1 (purpose = surface/mode/transition/oracle/sentinel; byte-equal). Q12 option 1 (`objects` exact from `fixture_role`; `binding_requirements` still planner). Q13 option 1 (privilege-hide detector stays independent; no extra case). Q14 option 1 (`PLAN_DIGEST` stays contract JSON; skip bullets not attested). Round 4 probes trust-the-table vs re-validate GitHub, remaining QA-plan reads, missing unit `###` on consume, and the closed purpose grammar.
- 2026-08-28: Round 4 agreed Q15 option 1 (trust parseable table; no GitHub/spine re-validate). Q16 option 1 (planner/implementer case source is extract + contract, not Coverage Draft / `EndToEnd` / CIF / unit). Q17 option 1 (missing unit `###` does not halt consume). Q18 option 1 (closed purpose `{surface} [{mode}]: {transition}. Oracle: {oracle}. Sentinel: {sentinel}.`). Frontier empty; awaiting shared-understanding confirm before resolve.
- 2026-08-28: Shared-understanding confirm: resolve as recommended. Resolved.
