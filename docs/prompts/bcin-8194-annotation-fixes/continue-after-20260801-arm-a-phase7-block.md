# Continue BCIN-8194 after the 2026-08-01 Arm A Phase 7 block

> Repair status (2026-08-01): the code and dashboard defects in this brief are implemented and
> fully tested on `codex/bcin-8194-phase7-dashboard-repair`; independent review found no Critical
> or Important findings. Do not implement them again. Continue with
> `continue-after-20260801-phase7-dashboard-repair.md` to ship the repair and run the replacement
> Arm A.

Paste this file as the next-session brief. It is self-contained.

## Goal

Fix the newly proven Phase 7/finalization defects with TDD on a separate repair branch, merge the repair, then run a **new fresh exhaustive Arm A** through finalization and finish EYE 1.6. Do not repair or promote the blocked evidence run in place. Do not start Arm B until the replacement Arm A owns a valid final plan and execution contract.

## Read first

1. `docs/handoffs/2026-08-01-bcin-8194-arm-a-rerun.md` — authoritative phase-by-phase ledger, obstacles, dashboard findings, and exact run identity.
2. `docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md` — original live-eyeball contract.
3. `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` — historical implementation ledger and landmines.
4. `docs/handoffs/2026-07-29-bcin-8194-followups.md` and `docs/handoffs/2026-07-28-bcin-8194-backtest.md` — execution-route/manual-gate history.

## Resumability and ignored evidence

The phase ledger and this prompt are tracked, but the detailed run artifacts under `output/`
are intentionally gitignored. On the original machine they are backed up at:

`/Users/xuyin/Documents/Repository/qa-skills-run-backups/BCIN-8194/20260801-arm-a-rerun-evidence.tar.gz`

- Size: 7.6 MB
- SHA-256: `3638b2db2b0a8025891b90762ccb71d1e5ade0c2bd1cd96e1ed591b2d1f56628`
- Contents: the frozen 2026-08-01 run, supplied 12-frame Figma directory, request capture,
  and the historical manual-gate assignment JSON.

Git alone cannot recreate those ignored artifacts. Before deleting the primary worktree or
continuing on another machine, copy this archive to durable storage. Restore only into a
checkout where the listed `output/` targets are absent; never overwrite either frozen run.

## Frozen evidence run — never mutate or resume

- Run ID: `20260801T011742Z-58caaecb`
- Run key: `58caaecb-f3a0-494d-a10f-1309c319d840`
- Run directory: `output/qa-plan-orchestrator/BCIN-8194/runs/20260801T011742Z-58caaecb`
- Branch used for the audit: `codex/bcin-8194-arm-a-rerun`
- Source revision held constant throughout: `862cb14f`
- State: `overall_status=blocked`, `current_phase=phase_7_finalization`
- Last valid draft: `drafts/qa_plan_phase6_r1.md`
- No `qa_plan_final.md`, `qa_execution_contract.json`, or wiki candidate exists.

The operator explicitly approved one deviation: skip live Phase 0.5 Figma authentication and reuse the supplied 12-frame Figma evidence. Preserve that rule in the replacement Arm A; do not spend time rechecking live Figma access.

## Proven Phase 7 blockers

The dependency classifier succeeded first: 83 exact scenario-title joins; 64/64 iteration members bound once; 28 strategy objects; 41 environment prerequisites; 0 standalone files; 36 acceptance bindings. Promotion still failed.

### A. Manual/API campaigns have no legal master coordinate

`CMP-2` and `CMP-6` are manual admin REST/I-Server scenarios and have `master: null` because they carry no UI `Applies to` coordinate:

- `Admin REST round-trips Snapshot notification semantics as an external consumer`
- `Admin REST rejects unauthorized and invalid Snapshot requests without side effects`

Do not “fix” these by attaching an unrelated Library UI coordinate. Decide and implement an honest contract:

- either add/register a canonical non-UI execution coordinate and route for admin REST/I-Server work, or
- teach the execution contract to represent a manual API/engine target without pretending it is a UI surface.

Keep promotion fail-closed for truly unresolvable targets. Add a Phase 6/pre-Phase 7 validator so this cannot surface only after the expensive finalization path.

### B. Eight P0/P1 campaigns are unbound

The promotion error names `CMP-3`, `CMP-6`, `CMP-8`, `CMP-25`, `CMP-28`, `CMP-30`, `CMP-31`, and `CMP-34`. Diagnose the join/binding model, not just this JSON instance. The classifier reports its own output valid, while the execution contract still sees these campaigns as `fixture_binding="unbound"`.

Add tests proving every P0/P1 campaign resolves to one of:

- a real strategy-object fixture,
- a typed environment/manual prerequisite that the contract can bind honestly, or
- an explicit, legitimate `none_required` classification.

Do not weaken the schema's fail-closed rule.

### C. Manual gates need current human accountability

Twenty P0/P1 gated campaigns lack an owner/evidence schema. This is intentionally not agent-authorized. Before the replacement run reaches Phase 7, ask the operator to confirm or reassign the owner.

Historical evidence exists at:

`output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d/context/execution_gate_assignments_BCIN-8194.json`

It records `xuyin@microstrategy.com` for `workstation_native_editor`, `mobile`, and `manual` under explicit 2026-07-28 authorization. Reuse its evidence schemas only after the operator explicitly confirms that the owner remains accountable for the new run. Save the confirmed assignments in the new run's `context/execution_gate_assignments_BCIN-8194.json` before Phase 7.

## Dashboard/run-trace defects to fix with tests

Prioritize the Phase 7 blockers above, then cover these live findings. The complete list is in the 2026-08-01 handoff.

1. Phase 7's “steps that did not run to completion” shows the unrelated historical Phase 2.5 collapse exception instead of the current Phase 7 promotion halt.
2. Phase 7 shows `objects_to_create.json` as a missing input even after its classifier produced it and finalization read it later in the same attempt. Represent the materialized/re-read input honestly.
3. One Phase 7 promotion refusal renders as `2 recorded`; avoid cost/trace double counting.
4. Phase 5a closes on r2, but its phase output list stays pinned to missing r1 paths and reports 17 missing outputs. Show the successful round distinctly.
5. Phase 4a and Phase 4c similarly declare consumed/speculative next-round paths missing after successful recovery.
6. Phase 2.5 says four errors for two actual validation failures.
7. Phase 3 omits its ledger markdown/JSON from declared outputs.
8. Phase 2's artifact lookup omits raw patches, response artifacts, and sibling-plan artifacts and renders paths as non-clickable text.
9. Phase 5b/6 declare generic review/checkpoint paths missing even though versioned artifacts were used.
10. Persisted `return_to_phase=phase5a` remains visually unresolved on closed Phase 5b/6 cards.
11. Phase 0.5's card does not explain carried-evidence closure; the run record does.
12. `dashboard-eyeball.md` says the backtest recall fixture has 19 scored IDs, but the committed executable fixture/tests have 18. Correct the documentation only after confirming the intended baseline.

## TDD and verification

Work on a new branch/worktree, never on `main`, and never edit the frozen run. Use the plan gate because this spans more than two files and changes execution-contract invariants.

Write failing tests first at each seam. At minimum cover:

- manual non-UI master selection/validation;
- P0/P1 fixture/environment/manual binding;
- current-phase halt selection in the dashboard;
- retry-round material outputs and missing-output accounting;
- Phase 7 materialized `objects_to_create.json` input;
- error de-duplication.

Run the scoped gates from the original brief:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ \
  skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && \
npm run ratchet:qpo && npm run ratchet:trace

npx vitest run tools/run-dashboard/ lib/run-trace/
```

Then run the relevant execution-contract/finalization/classifier suites, full `npm test`, and both ratchets. Check `ps aux | grep -c "[v]itest"` before interpreting subprocess timeouts.

## Replacement Arm A acceptance

After repair/merge, create a new run ID. Do not resume `20260801T011742Z-58caaecb`.

- `FQPO_EXHAUSTIVE_DRAFT=1`
- `--as-of 2026-07-19`
- `--dry-run`
- same request file and Figma URL
- reuse the operator-supplied Figma evidence and skip the Phase 0.5 live-auth check
- live Jira, Confluence, GitHub, sibling-plan, and wiki evidence
- stop and inspect the dashboard after every phase

Acceptance requires:

- all 14 phases close;
- `qa_plan_final.md` exists and opens in the dashboard;
- `qa_execution_contract.json` validates and opens;
- the wiki hook/candidate or explicit current-article skip is visible;
- `objects_to_create.json` is present and honestly shown as consumed;
- `coverage_spine.json` shows the expected downstream consumers;
- check 1.6 passes, while checks 3.7 and 3.9 remain passing;
- every new obstacle/finding is appended to a new handoff ledger.

Only then may Arm B start with `--reuse-evidence-from <NEW-FINALIZED-ARM-A-RUN-ID>`.
