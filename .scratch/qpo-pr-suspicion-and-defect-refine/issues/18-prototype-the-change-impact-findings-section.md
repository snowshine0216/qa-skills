# Prototype the Change-impact findings section

Type: prototype
Status: resolved
Blocked by: 09

## Question

[How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md) locked the hybrid contract: always-present `## Change-impact findings`, eight-column table, covering `* <P#>` scenarios, derived on live Refine, same-title `supersede` for unbound-oracle.

Produce a cheap filled markdown stub (section + a few covering / OOS leaves) against **BCIN-9016** generator-visible GitHub — at least PR-1655 named-coordinate (editor vs consumption), unexercised pause fallback, unbound `executionTime` / `L LTS` oracle, and one justified `oos` (or an explicit non-example). Operator reacts to the concrete bytes. Do not implement QPO. Do not repair the live BCIN-9016 plan. Do not prototype [[Automation suggestions]] (that is [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md)).

## Answer

Operator approved the stub at [18-change-impact-findings-bcin-9016.md](../prototypes/18-change-impact-findings-bcin-9016.md) as the `## Change-impact findings` look on `simplified`. Contract remains [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md). Implementers copy this shape; do not repair the live BCIN-9016 plan; do not treat the stub as QPO output.

**Table look (Q1).** Eight-column markdown table, kebab `kind`, semicolon-separated **verbatim** titles in `covers` (the string after `* <P#> `, including `[happy-path]` / `[interruption]` tags), em-dash `—` for empty `covers` / `reason`. Wide `covers` is accepted. No `CIF-###`, no shorten-to-`P0`/`P1`, no list-under-the-table, no extra column.

**Mixed statuses (Q2).** One stub may show `covered` + `block` + `oos`. Unbound-oracle on PR-1655 stays `block` / `stand-in-oracle` while any claiming consumption leaf still says “formatted date and time.” One authoring leaf that binds `executionTime` / `L LTS` does not cover the row. Do not rewrite the golden look to all-`covered`. Same-title `supersede` (ticket 09) is how Refine strengthens those leaves; it is not this stub’s job.

**Authoring claim vehicle (Q3).** When `Applies to:` is present it includes `Library-Report/authoring` (or `/consumption`). Title and/or action still name that coordinate so a later drop of `Applies to:` does not fail `title-omits-subject`. Do not add a `Coordinates:` field.

**Justified `oos` (Q4).** PR-13466 `iServer` is the example: `status: oos`, `reason: unsupported-execution-unit`, `covers` the Out of Scope leaf that **names iServer**. The live grab-bag (“BI Web, dashboards, documents…”) is not a valid pointer. A global consumption lock is not `oos`.

**Unbound-oracle subject (Q5).** One row, subject spelled `executionTime / L LTS` (source/format tokens a claiming nested expected must bind). Do not dump the whole `regression_oracle` cell as the subject. `L LTS` is on PR-1655 `boundary`; the mint column stays `regression_oracle`.

**Filled examples in the stub.** PR-1655 `Library-Report/authoring` and `Library-Report/consumption` as two named-coordinate rows; pause unexercised-fallback as its own authoring interruption leaf; iServer OOS as above.

**Explicit non-examples (not table rows).** Filter vs selector is not collapsed-transition on PR-1655. No `warn` row on this capture (every generator-visible PR is `merged`). Empty state and [[Automation suggestions]] are not this artifact. Open-PR warn on the Phase 7 Feishu card stays [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md).

Placement stays v5 boilerplate: after Source Traceability Audit, before Journey Synthesis Table. Covering leaves stay in Coverage Draft. `qa-browser-test` executes those leaves and does not read the table.

## Comments

- 2026-08-28: claimed for frontier prototype (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Artifact: `.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/18-change-impact-findings-bcin-9016.md`. Do not implement QPO. Do not repair the live BCIN-9016 plan. Automation suggestions stay [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md).
- 2026-08-28: Round 1 stub presented. Operator **approve** of recommended Q1–Q5 (eight-column table; mixed statuses; authoring `Applies to:` + title; iServer `oos`; subject `executionTime / L LTS`). Resolved.
