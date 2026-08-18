# Handoff — Production generator substitution

## Goal

Ship Production generator substitution: a live `qa-plan-orchestrator` run uses Dynamic-template-v5 as the default plan generator, with an operator feature flag that selects the Current QPO pipeline instead.

Canonical map: [Production generator substitution](../../.scratch/qpo-v5-product-replace/map.md).
Implementation plan: [2026-08-18-qpo-v5-product-replace](../superpowers/plans/2026-08-18-qpo-v5-product-replace.md).

## Stage status

- Replay campaign stack is closed on `wayfinder/qpo-v5-frozen-replay` (PR https://github.com/xuyin_mstr/qa-skills/pull/735, not merged from the charting session).
- Product-replacement map charted on `wayfinder/qpo-v5-product-replace`. All spec tickets 01–11 resolved.
- Implementation plan filed. **Stage 1 is implemented and verified** on `wayfinder/qpo-v5-product-replace-s1` (`fc21ef08`). Eyeball E1 captured. Ready for `/stage-done` (human confirm E1, then merge into the integration branch).

## Branch + PR

- Integration branch: `wayfinder/qpo-v5-product-replace` (from replay HEAD `60819acb`).
- Stage 1 branch: `wayfinder/qpo-v5-product-replace-s1`.
- PR: none yet.
- Do not implement on `wayfinder/qpo-v5-frozen-replay`.

## Environment & ports

- Comparison board (replay evidence): from repo root, `python3 -m http.server 8765`, then http://127.0.0.1:8765/docs/superpowers/plans/evidence/qpo-v5-frozen-replay/comparison/
- Replay scores (durable, not in git): `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Consult: `CONTEXT.md`, replacement-boundary spec, implementation plan, `skills/qa-plan-orchestrator/SKILL.md`, Dynamic-template-v5 README, v5 final-report, go-no-go, `.scratch/qpo-v5-product-replace/`

## Done (with evidence)

- [x] Destination named (grilling 2026-08-18): Dynamic-template-v5 default; Current QPO via flag; this map includes ship after spec; not "dynamic workflow"
- [x] Glossary: **Production generator substitution** in `CONTEXT.md`
- [x] Map + tickets 01–11 under `.scratch/qpo-v5-product-replace/`
- [x] Replacement-boundary spec — `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`
- [x] Implementation plan — `docs/superpowers/plans/2026-08-18-qpo-v5-product-replace.md`
- [x] Stage 1 — Flag contract and generator stamp (`fc21ef08`; 44 tests green; E1 at `docs/superpowers/plans/evidence/qpo-v5-product-replace/s1-flag-docs.md`)
- [ ] Stage 2 — Generator-selected sequence
- [ ] Stage 3 — Live snapshot and v5 wrap
- [ ] Stage 4 — 5b, sidecar, and Phase 7 consume
- [ ] Stage 5 — Frozen-evidence, dashboard, operator loop docs

## Remaining (ordered)

1. `/stage-done` for Stage 1 (confirm E1, PR/merge `wayfinder/qpo-v5-product-replace-s1` into `wayfinder/qpo-v5-product-replace`).
2. Stage 2 sequence branch.
3. Stage 3 wrap recorded v5 into the production `runDir`.
4. Stage 4 consume (5b / no sidecar / Phase 7).
5. Stage 5 frozen-evidence + dashboard + operator-loop docs.
6. Post-ship matcher/draft retune is a later effort.

## Deviations

- Ticket 19 on the replay map said replacement-boundary graduates only on go / go-with-caveat. Operator overrode the scored no-go and asked to proceed. Recorded on this map's Notes; Replay campaign bars are unchanged.
- Destination is Production generator substitution, not Frozen-evidence substitute.
- Stage 1 intermediate: both tokens still execute the fourteen-stage loop until Stage 2 branches.

## Awaiting human confirmation

- Stage 1 E1: operator flag prose in `--help` / README / SKILL Arguments uses tokens only and cites no Replay scores. Evidence: `docs/superpowers/plans/evidence/qpo-v5-product-replace/s1-flag-docs.md`.

## Gotchas & landmines

- Say **Dynamic-template-v5**, never “dynamic workflow”. Say **Current QPO pipeline**, never “legacy workflow”. Operator tokens are `simplified` / `comprehensive`.
- Do not copy `--as-of` env wipe for `FQPO_GENERATOR`. Omit on resume must leave inherited env alone.
- Do not add `generator` to `defaultTask` / `defaultRun`.
- Stamp check must run at the `run.sh` front door (Phase 0 is skipped on `--resume`).
- First entry = `current_phase` null (includes a just-bound frozen run). Unstamped in-flight = `current_phase` set and no stamp.
- Unstamped refuse needs **CLI** `--generator comprehensive`, not env-only.
- Refine is a second parser; `--generator` must be accepted there.
- Flag docs: tokens only, no Replay/BCVE score text.
- Do not mint a fake `qpo-binding.json`. Do not skip 3–6 by jumping `current_phase`.
- Durable output lives on the primary checkout `output/` tree.

## Next command to run

```
# Confirm Stage 1 E1, then:
#   /stage-done
# After merge, start Stage 2 on wayfinder/qpo-v5-product-replace-s2
```
