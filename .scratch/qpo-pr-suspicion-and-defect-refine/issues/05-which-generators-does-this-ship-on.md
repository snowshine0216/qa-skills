# Which generators does this ship on?

Type: grilling
Status: resolved
Blocked by: 03

## Question

[How does GitHub evidence reach qa_plan_final.md on each generator?](03-how-github-evidence-reaches-the-final-plan.md) records that Phase 1 gathering is shared and consumption is not: comprehensive has a blocking Phase 3 `change_id` gate; simplified (Dynamic-template-v5, the unset default) does not.

This map ships GitHub-suspicion analysis and Refine ingest of `defects-analysis`. On which generator?

Resolve: `simplified` only, `comprehensive` only, or both, and whether one path is a follow-up. Do not leave simplified as “later” if that is the live default. Do not silently fork two unrelated designs.

## Answer

**`simplified` only** (Dynamic-template-v5, the live default). Apply GitHub-suspicion coverage, the Automation section, and defects-analysis Refine ingest to that generator. Do not implement a Current QPO insertion point (Phase 3 / 4a / 5a / 6).

**Narrow deprecation of `comprehensive` in this map:** new runs refuse `--generator comprehensive` and `FQPO_GENERATOR=comprehensive` (usage error). That is how “skip comprehensive / it should be deprecated” stays consistent with one plan-facing contract — generator token is not a live consumer branch. This map does **not** delete the Current QPO pipeline.

**Not a comprehensive follow-up inside this map.** Leftover paths are a new ticket, not silent product: [What happens to already-stamped comprehensive runs after new ones are refused?](17-what-happens-to-already-stamped-comprehensive-runs.md) (already-stamped resume/refine, unstamped recovery that today requires `--generator comprehensive` once, golden-backtest-v1’s `--generator comprehensive` pin).

Rule of thumb: apply the enhancement to the current default mode of QPO.

`CONTEXT.md` **Production generator substitution** / **Generator token** still describe today’s selectable `comprehensive`. Do not rewrite them as past tense until refuse-new ships.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress.
- 2026-08-28: Round 1 agreed. Live default `simplified` is in the ship set; `comprehensive`-only is not an acceptable destination. One plan-facing contract: generator token is not a consumer branch; insertion points may differ. Same ship-set for GitHub-suspicion coverage, the Automation section, and defects-analysis Refine ingest.
- 2026-08-28: Round 2 — Q4 rejected options 1–3 as stated. Operator: skip `comprehensive`; it should be deprecated. Round 3 probes what “deprecated” means and whether this map owns that work.
- 2026-08-28: Round 3 agreed Q5 option 1 (narrow deprecation in this map). Rule of thumb: apply the enhancement to the current default mode of QPO. Resolved.
- 2026-08-28: [How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md) later ruled **no ingest**. The ship-set remains `simplified` for GitHub-suspicion coverage and the Automation section; DA Refine ingest is not a ship item.
- 2026-08-28: [What happens to already-stamped comprehensive runs after new ones are refused?](17-what-happens-to-already-stamped-comprehensive-runs.md) resolved leftovers. `CONTEXT.md` [[Production generator substitution]] / [[Generator token]] now describe leftover-stamp + campaign-pinned `comprehensive`, not a live new-run choice.
