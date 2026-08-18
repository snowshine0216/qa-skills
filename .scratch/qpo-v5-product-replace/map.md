# Production generator substitution

Label: `wayfinder:map`

## Destination

A shipped Production generator substitution: a live `qa-plan-orchestrator` run uses Dynamic-template-v5 as the default plan generator, and an operator feature flag selects the Current QPO pipeline instead. Reaching that ship requires a locked replacement-boundary and flag contract first; this map then implements them. Dynamic-template-v5 does not become the whole skill.

## Notes

- Domain: `qa-plan-orchestrator`, Dynamic-template-v5, Production generator substitution, Generator token. Use `CONTEXT.md` terms. Do not say "dynamic workflow" for v5. Do not say "legacy" for the Current QPO pipeline. Operator-facing tokens are `simplified` and `comprehensive`.
- Consult every session: `CONTEXT.md`, `skills/qa-plan-orchestrator/SKILL.md`, `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`, `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`, `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`, this map.
- This effort **includes** implementation after the spec tickets. Implement on `wayfinder/qpo-v5-product-replace`, never on `wayfinder/qpo-v5-frozen-replay`.
- Parent stays orchestrator. Code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Operator (2026-08-18) proceeds despite the Replay campaign scored no-go (BCVE-6124 Similarity-bar fail). Do not rewrite those bars as a pass. Do not cite those scores in operator flag docs. Retune matcher/draft after `simplified` is live — later effort, not a gate here.
- Destination is **not** Frozen-evidence substitute. Replacement-boundary is filed.
- Do not recapture the replay cohort. Do not mint a fake `qpo-binding.json`.
- Mutable output stays under the primary checkout `output/` tree.

## Decisions so far

- Destination grilling (this charting session, no ticket) — default generator is Dynamic-template-v5; flag selects the Current QPO pipeline; this map ships after the spec; name is Dynamic-template-v5, not "dynamic workflow".
- [What is the feature-flag contract?](issues/01-flag-contract.md) — `FQPO_GENERATOR` / `--generator` tokens `simplified` | `comprehensive`; unset = simplified; CLI > env on a fresh run; stamp `generator` on `task.json` / `run.json`; unstamped resume refused until `--generator comprehensive`; document in skill README + `SKILL.md` + `--help`.
- [How does a live evidence gather become a v5 six-family snapshot?](issues/04-live-capture-to-v5-snapshot.md) — live `runDir` is already `sourceRunDir`; no production `prepare` caller; Phase 0–1 never writes xf; `--no-design` / no Figma / wiki miss are Current QPO success and v5 snapshot failures; fail closed, no live Lock witness, no Replay adapter.
- [What production artifacts must a live v5 run still emit?](issues/05-production-artifacts.md) — recorded `verify` writes nothing; Current QPO consumers need a headered `qa_plan_final.md` under `output/qa-plan-orchestrator/` plus `latest`; request-fulfillment is a Phase 7 halt; missing execution-contract sidecar is consumer fallback.
- [What does the replacement-boundary name as v5-owned vs Current QPO-retained?](issues/02-replacement-boundary.md) — `simplified` is `0 → 0.5 → 1 → 2 → 2.5 →` v5 generate `→ 4.5 → 5b → 7`; no Phase 3/4a–4b/5a/6; no execution-contract sidecar; dashboard on production skill with wall time and every trace; qa-browser-test unchanged. Spec: `docs/superpowers/plans/evidence/qpo-v5-product-replace/replacement-boundary.md`.
- [Must a live v5 run emit an execution contract?](issues/11-execution-contract-on-v5.md) — no sidecar on `simplified`; `sidecar-absent` fallback.
- [How is BCVE-6124's Similarity-bar miss treated in production?](issues/03-bcve-similarity-miss.md) — default-on anyway; no score text in operator docs; no code exception; `go-no-go.md` stays scored no-go; retune after live, not before.
- [How does --refine bind to a v5-generated plan?](issues/06-refine-on-v5-plan.md) — same Current QPO merge verb; no v5 re-generate; stamp rule matches `--resume`; unstamped final needs `--generator comprehensive` once.
- [Where does the live generator live and write?](issues/07-generator-home-and-output.md) — live tree is `output/qa-plan-orchestrator/<KEY>/runs/<id>/`; `run.sh` wraps `benchmarks/dynamic-template-v5` without retuning BCIN-8194 pins.
- [How does the operator loop dispatch a live v5 run?](issues/08-operator-dispatch-loop.md) — same `run.sh` / `--resume` / `SPAWN_MANIFEST:`; v5 actions are ordinary manifests; no live `verify` / `compare`; `comprehensive` loop unchanged.
- [How do frozen-evidence and plan-quality bind when the default generator is v5?](issues/09-backtest-and-plan-quality.md) — frozen-evidence follows the `generator` stamp; no new campaign; golden-backtest-v1 stays Current QPO only; no fake `qpo-binding.json`.
- [What happens when a live run is missing a required v5 family?](issues/10-live-missing-family.md) — requested-only snapshot; xf not required at prepare; wiki miss allowed; no Lock witness; no auto-`comprehensive`.

## Not yet specified

- Whether the Current QPO flag has a sunset or stays a permanent product path.
- SKILL.md / README / `--help` rewrite (flag + loop; ships with implementation).
- Post-ship retune of the matcher or v5 draft (after `simplified` is live; not a gate on this map).

## Out of scope

- Recapturing Jira, Confluence, GitHub, Figma, wiki, or XF for the Replay campaign cases.
- Rewriting Replay campaign scores as a Similarity-bar pass.
- Treating Frozen-evidence substitute as this map's destination.
- Deleting the Current QPO pipeline in this effort (the flag keeps it).
- Reopening static-streamlined-v6.
- Implementing the substitute on `wayfinder/qpo-v5-frozen-replay`.
