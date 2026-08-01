# Continue BCIN-8194 after the Phase 7/dashboard repair

Paste this file as the next-task brief. It is self-contained.

## Goal

Ship `codex/bcin-8194-phase7-dashboard-repair`, then run one new exhaustive Arm A from
the merged revision through Phase 7 and finish dashboard EYE 1.6. Never resume or mutate the blocked
evidence run. Do not start Arm B until the replacement Arm A finalizes cleanly.

## Read first

1. `docs/handoffs/2026-08-01-bcin-8194-phase7-dashboard-repair.md` — authoritative repair ledger,
   verification, branch/worktree, and remaining human decision.
2. `docs/plans/2026-08-01-bcin-8194-phase7-dashboard-repair.md` and
   `docs/adr/0028-execution-contract-v2-non-ui-targets-and-typed-dependencies.md` — approved design.
3. `docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md` — corrected 18-ID recall baseline
   and phase-by-phase live-eyeball contract.
4. `docs/handoffs/2026-08-01-bcin-8194-arm-a-rerun.md` — frozen evidence and prior live findings.

## Repair state

- Integration branch: `codex/bcin-8194-phase7-dashboard-repair`
- Worktree: `/Users/xuyin/Documents/Repository/qa-skills-worktrees/bcin-8194-phase7-dashboard-repair`
- Base: `43a581a7`
- No PR or push exists yet.
- Full `npm test` passed: 1,386 files passed, 1 skipped; 16,794 tests passed, 12 skipped; all four
  repository gates passed.
- Required spine/governance, dashboard/run-trace, contract/finalization suites and all three ratchets
  also passed.
- Independent code review is clean: no Critical or Important findings after Stage 5 runtime
  rehydration, alias-binding, legacy halt-attribution, and trace-robustness fixes.

Use the `ship` workflow to review the integration diff, update version/changelog if that workflow
requires it, commit any shipping metadata, push, and open a PR. Do not merge a protected branch
without explicit operator instruction.

## Frozen evidence — never mutate or resume

- Run ID: `20260801T011742Z-58caaecb`
- Run directory: `output/qa-plan-orchestrator/BCIN-8194/runs/20260801T011742Z-58caaecb`
- State: blocked at Phase 7; no final plan or execution-contract sidecar.
- Backup: `/Users/xuyin/Documents/Repository/qa-skills-run-backups/BCIN-8194/20260801-arm-a-rerun-evidence.tar.gz`
- SHA-256: `3638b2db2b0a8025891b90762ccb71d1e5ade0c2bd1cd96e1ed591b2d1f56628`

The replacement must receive a new run ID and run key. Do not retrofit the repaired trace model
onto old bytes; the old run is evidence of the defects.

## Human gate before replacement Phase 7

Ask the operator to confirm or reassign the current owner/evidence schemas for
`api`, `workstation_native_editor`, `mobile`, and `manual`. Historical non-API assignments name
`xuyin@microstrategy.com`, but they were authorized for the 2026-07-28 run and must not be silently
renewed; no current API authorization may be inferred. Persist the newly confirmed assignments in
the new run's `context/execution_gate_assignments_BCIN-8194.json` before Phase 7.

This confirmation may happen before the run starts or while it is stopped before Phase 7. It is
the only remaining human accountability decision; the non-UI target and typed dependency model are
implemented.

## Replacement Arm A

After the repair is merged, mint a fresh run with:

- `FQPO_EXHAUSTIVE_DRAFT=1`
- `--as-of 2026-07-19`
- `--dry-run`
- the same canonical request file and Figma URL
- the operator-supplied 12-frame Figma evidence; skip live Phase 0.5 authentication as previously
  authorized
- live Jira, Confluence, GitHub, sibling-plan, and wiki evidence

Stop after every phase and inspect the dashboard. Once the run begins, keep the source revision
fixed: record new findings, but do not patch code mid-run.

## Acceptance

- All 14 phases close.
- `qa_plan_final.md`, `qa_execution_contract.json`, and `objects_to_create.json` exist and open.
- The execution contract uses honest route targets for non-UI API/engine campaigns and every P0/P1
  campaign is `bound` or legitimately `none_required`.
- Non-browser routes carry the operator-confirmed owner/evidence schema.
- The wiki hook/candidate or explicit current-article skip is visible.
- Dashboard findings 1–12 from the blocked-run brief do not reproduce on new trace bytes.
- `coverage_spine.json` shows the expected downstream consumers.
- EYE 1.6 passes; recall 3.7 remains 18/18; patch rendering 3.9 remains passing.
- The new run ID, every phase verdict, obstacle, and screenshot/HTTP evidence are appended to a new
  durable handoff.

Only then may Arm B start with `--reuse-evidence-from <NEW-FINALIZED-ARM-A-RUN-ID>`.

## First commands

```bash
cd /Users/xuyin/Documents/Repository/qa-skills-worktrees/bcin-8194-phase7-dashboard-repair
git status --short
git log --oneline 43a581a7..HEAD
npm run ratchet:qbt && npm run ratchet:qpo && npm run ratchet:trace
```
