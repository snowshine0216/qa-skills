# Handoff — replace production QPO with Dynamic-template-v5

## Goal

Find the way to replace the production Current QPO pipeline with **Dynamic-template-v5** as the Frozen-evidence generator, without pretending the Replay Similarity bar passed on every case. Chart that as a wayfinder map. Do not start the substitution in this session.

Evidence that licensed the operator direction: [frozen replay go/no-go](../superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md) and the [comparison board](../superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/README.md). Prior replay map: [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md).

## Stage status

- Replay campaign stack (tickets 15–18) and the three-case score are closed on `wayfinder/qpo-v5-frozen-replay`.
- Scored cohort: BCVE-6124 Similarity-bar **fail** (unsupported `0.6029` vs cap `0.580`); BCFR-4963 and BCED-5432 both bars **pass**; every case Cost bar **pass**.
- Operator (2026-08-18): proceed toward Dynamic-template-v5 as the substitute anyway. Replacement-boundary is not written yet.
- Next: chart a **new** wayfinder map. Do not reopen the replay map as if it still owns product replacement. Do not say “dynamic workflow”; the name is **Dynamic-template-v5**.

## Branch + PR

- Replay wrap-up PR: https://github.com/xuyin_mstr/qa-skills/pull/735 (`wayfinder/qpo-v5-frozen-replay` → `main`). Not merged from this session.
- Product replacement gets its own branch after the wayfinder map exists. Do not implement the substitute on the replay branch.

## Environment & ports

- Comparison board: from repo root, `python3 -m http.server 8765`, then http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/
- Replay scores (durable, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Consult: `CONTEXT.md`, `skills/qa-plan-orchestrator/SKILL.md`, Dynamic-template-v5 README, wayfinder skill (`~/.agents/skills/wayfinder/SKILL.md`), local issue tracker under `.scratch/` (`docs/agents/issue-tracker.md`)

## Done (with evidence)

- [x] Operator direction recorded on the go-no-go (scored no-go, operator proceeds)
- [x] Comparison board + serve README
- [ ] Wayfinder map for product replacement — not started
- [ ] Replacement-boundary spec — not started

## Remaining (ordered)

1. Chart a wayfinder map whose destination is: production Current QPO plan generation is replaced by Dynamic-template-v5 under a locked replacement-boundary (what stays Current QPO, what v5 owns, what happens to XF audit / coverage spine / checkpoint / quality refactor).
2. First tickets likely include: name the destination in grilling; what “replace” means (generator only vs whole skill); how BCVE’s unsupported-rate miss is treated (accept, retune matcher/draft, or keep Current QPO for that family); whether Frozen-evidence remains the only intake.
3. Do not merge v5 into `qa-plan-orchestrator` production phases until that map is clear.
4. Do not recapture Jira / Confluence / GitHub / Figma / wiki / XF as part of charting.

## Deviations

- Ticket 19 said replacement-boundary graduates only on go / go-with-caveat. Operator overrode the scored no-go and asked to proceed. Record that on the new map’s Notes; do not rewrite the scored bars as a pass.

## Awaiting human confirmation

- Confirm the replacement destination is production generator substitution (not “run v5 beside QPO forever”).
- Confirm wayfinder should live under `.scratch/` like the replay map, unless the operator names another tracker.

## Gotchas & landmines

- Say **Dynamic-template-v5**, never “dynamic workflow”.
- Replay campaign scores are official only as Replay campaign scores. They are not official golden-backtest-v1 rows.
- BCVE still failed Similarity-bar. A substitute that ignores that is an explicit product decision, not a bar pass.
- Do not mint a fake `qpo-binding.json`. The reduced-generator seam is the Replay evaluate path, not production QPO.
- Durable replay output lives on the primary checkout `output/` tree, not in a worktree `output/`.

## Next command to run

```
# New session: chart the product-replacement wayfinder map.
# Read ~/.agents/skills/wayfinder/SKILL.md, CONTEXT.md, and
# docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md
# then name the destination with grilling before creating the map.
```
