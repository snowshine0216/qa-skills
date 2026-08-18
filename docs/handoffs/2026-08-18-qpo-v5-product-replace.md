# Handoff — Production generator substitution

## Goal

Ship Production generator substitution: a live `qa-plan-orchestrator` run uses Dynamic-template-v5 as the default plan generator, with an operator feature flag that selects the Current QPO pipeline instead. Chart the way first; implement on this map after the spec tickets.

Canonical map: [Production generator substitution](../../.scratch/qpo-v5-product-replace/map.md).
Prior replay (closed, not this map): [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md) and [go-no-go](../superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md).

## Stage status

- Replay campaign stack is closed on `wayfinder/qpo-v5-frozen-replay` (PR https://github.com/xuyin_mstr/qa-skills/pull/735, not merged from the charting session).
- Product-replacement map charted on `wayfinder/qpo-v5-product-replace`. All spec tickets 01–11 resolved. Way is clear to implement.

## Branch + PR

- Branch: `wayfinder/qpo-v5-product-replace` (created from replay HEAD `60819acb`).
- PR: none yet.
- Do not implement on `wayfinder/qpo-v5-frozen-replay`.

## Environment & ports

- Comparison board (replay evidence): from repo root, `python3 -m http.server 8765`, then http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/
- Replay scores (durable, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Consult: `CONTEXT.md`, replacement-boundary spec, `skills/qa-plan-orchestrator/SKILL.md`, Dynamic-template-v5 README, v5 final-report, go-no-go, wayfinder skill, `.scratch/qpo-v5-product-replace/`

## Done (with evidence)

- [x] Destination named (grilling 2026-08-18): Dynamic-template-v5 default; Current QPO via flag; this map includes ship after spec; not "dynamic workflow"
- [x] Glossary: **Production generator substitution** in `CONTEXT.md`
- [x] Map + tickets 01–09 under `.scratch/qpo-v5-product-replace/`
- [x] Research 04 live snapshot path — `.scratch/qpo-v5-product-replace/research/04-live-capture-to-v5-snapshot.md`
- [x] Research 05 production artifacts — `.scratch/qpo-v5-product-replace/research/05-production-artifacts.md`
- [x] Graduated tickets 10 (live missing family) and 11 (execution contract on v5)
- [x] Flag contract — [What is the feature-flag contract?](../../.scratch/qpo-v5-product-replace/issues/01-flag-contract.md); glossary **Generator token**
- [x] Replacement-boundary spec — `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`
- [x] Execution-contract ticket 11 — no sidecar on `simplified`
- [x] BCVE Similarity-bar miss — default-on; no score text in operator docs; retune after live; go-no-go unchanged
- [x] `--refine` — same merge verb; no v5 re-generate; stamp matches `--resume`
- [x] Generator home — production `output/qa-plan-orchestrator/` tree; wrap recorded harness
- [x] Operator loop — same `run.sh` / `--resume`; no live verify/compare
- [x] Frozen-evidence / plan-quality — stamp honors generator; no new campaign
- [x] Live missing family — requested-only snapshot; xf not required at prepare
- [ ] Implementation — not started

## Remaining (ordered)

1. Implement Production generator substitution on `wayfinder/qpo-v5-product-replace`. Parent stays orchestrator; code goes to an `implementer`. Follow the replacement-boundary + tickets 01–11. Flag docs: tokens only, no Replay/BCVE score text. Post-ship matcher/draft retune is a later effort.

## Deviations

- Ticket 19 on the replay map said replacement-boundary graduates only on go / go-with-caveat. Operator overrode the scored no-go and asked to proceed. Recorded on this map's Notes; Replay campaign bars are unchanged.
- Destination is Production generator substitution, not Frozen-evidence substitute.

## Awaiting human confirmation

- none. Spec map complete. Say when to start implementation.

## Gotchas & landmines

- Say **Dynamic-template-v5**, never “dynamic workflow”. Say **Current QPO pipeline**, never “legacy workflow”. Operator tokens are `simplified` / `comprehensive`.
- Replay campaign scores are official only as Replay campaign scores. BCVE still failed Similarity-bar. Do not put those numbers in operator flag docs.
- Do not mint a fake `qpo-binding.json`.
- Live `simplified` snapshot is requested-only (ticket 10). Recorded BCIN-8194 harness still requires six. Do not mint a live Lock witness.
- Durable output lives on the primary checkout `output/` tree.

## Next command to run

```
# Spec map is clear. Next: implement Production generator substitution.
# Read .scratch/qpo-v5-product-replace/map.md and
# docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md
```
