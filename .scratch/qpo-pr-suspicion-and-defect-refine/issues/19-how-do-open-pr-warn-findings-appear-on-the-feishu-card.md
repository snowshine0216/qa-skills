# How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?

Type: grilling
Status: resolved
Blocked by: 09

## Question

[How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md) types open+unmet [[Change-impact finding]]s as table `status: warn` (promotion proceeds). Merged+unmet is `block` on the plan, not this card.

How must those **warn** rows appear on the Phase 7 Feishu card so the operator cannot treat a successful promotion as “GitHub was quiet”?

Resolve: omit vs count vs list `change_id` / `kind` / `subject`; whether `covered` + `state: open` is mentioned; whether `block` (which already fails promotion) also lands on the card. Do not invent a second promotion gate. Do not bury warn in the plan body instead of the card. Automation-section Feishu copy is not this ticket.

## Answer

Phase 7 completion card on `simplified`. Open+unmet [[Change-impact finding]]s (`status: warn`) are a **dedicated ⚠️ nag** on the existing complete card so the operator cannot treat promotion as quiet GitHub. Not a second `##` heading, not a second promotion gate, not a halt-card sibling. Green header `QA Plan Complete — {key}` and lead `✅ All 7 phases done` stay. Automation-section Feishu copy is not this ticket.

**Who appears.** Every promoted-table row with `status: warn`. Silent: `covered` + `state: open`; `block`; `oos`. `block` is `blocking_gap` — Phase 7 never promotes, so this success card never fires. Do not invent a failure Feishu card here.

**Payload.** One packed ⚠️ `div` (pending-review pattern, not one `div` per row). Heading plus markdown bullets, **every** warn atom, table order (`change_id`, `kind`, `subject`). No `reason` / `covers` / `mint` / `state`. No `+K more` remainder. `{n}` is the warn-atom count; do not inflect.

```
⚠️ **Change-impact findings**: {n} unmet on open PRs. See ## Change-impact findings.

- PR-9999 · named-coordinate-drop · Library-Report/authoring
- PR-9999 · unexercised-fallback · pause mode still returns before that branch
```

Kind is table kebab. Subject is verbatim. Do not put `status: warn` in the heading. Do not add “promotion succeeded.”

**Empty.** Zero warn rows → **omit** the ⚠️ element (same as pending-review when absent). No `0 unmet` sentence. Stamped-`comprehensive` leftovers have no CIF insertion ([What happens to already-stamped comprehensive runs after new ones are refused?](17-what-happens-to-already-stamped-comprehensive-runs.md)) → omit.

**Placement.** After Coverage, **warn first**, then pending-review (if any), then the scenario-count footer.

**Source of truth.** Parse the promoted `qa_plan_final.md` `## Change-impact findings` table. Do not re-mint from `github_traceability_*`. Do not add a sidecar. Missing heading or unparseable table after promote → **fail the Feishu send** (`notification_pending`); do **not** omit the nag and still send a green complete card. Failed send does not un-promote.

**Channels.** Feishu is the default. When `NOTIFY_TEAMS=true`, the optional Teams card gets the **same** warn list (one dedicated warning block, same atoms, same empty-omit). `--refine` does **not** notify (no new channel in this ticket). Warn-set drift on a successful Refine is map fog.

**Not this ticket.** `## Change-impact findings` look → [Prototype the Change-impact findings section](18-prototype-the-change-impact-findings-section.md). Automation Feishu copy stays out. Volume rail stays map fog.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md) already types open+unmet as table `status: warn` (promotion proceeds) and merged+unmet as `block` (`blocking_gap`). [Prototype the Automation suggestions section](20-prototype-the-automation-suggestions-section.md) stays the other unblocked ticket. Automation-section Feishu copy is not this ticket.
- 2026-08-28: Round 1 agreed Q1 option 1 (dedicated ⚠️ block lists each `status: warn` atom as `change_id · kind · subject`). Q2 option 1 (green header `QA Plan Complete — {key}` and `✅ All 7 phases done` stay; nag is the enforcement; no second gate). Q3 option 1 (`covered` + `state: open` silent on the card). Q4 option 1 (`block` never on this card; no halt-card sibling). Round 2 probes extra list fields, empty-state, placement vs pending-review, packing/truncation, `--refine` re-send, and Teams parity.
- 2026-08-28: Round 2 agreed Q5 option 1 (`change_id · kind · subject` only; no `reason` / `covers` / `mint`). Q6 option 1 (zero warn → omit the ⚠️ element). Q7 option 1 (after Coverage: warn, then pending-review, then footer note). Q8 option 1 (one packed ⚠️ `div`; every warn atom; table order; no `+K more`). Q9 option 1 (Phase 7 only; `--refine` does not notify). Q10 option 1 (same warn list on Teams when `NOTIFY_TEAMS=true`). Round 3 probes ⚠️ copy, source of truth / fail-closed parse, and whether Refine re-notify stays map fog.
- 2026-08-28: Round 3 agreed Q11 option 1 (heading `Change-impact findings: {n} unmet on open PRs. See ## Change-impact findings.` plus kebab-kind bullets). Q12 option 1 (parse promoted table; unparseable → fail Feishu send, never omit-and-send). Q13 option 1 (Refine re-notify is map fog, not this ticket). Resolved.
