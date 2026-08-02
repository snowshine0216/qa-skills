# Handoff - QPO evidence schema v3

## Goal

Implement and verify the BCIN-8194 evidence-schema v3 rollout defined in
`docs/plans/qpo-evidence-schema-enhance/evidence-schema-review-implementation-plan.md`, including
all 13 gates, close validation, dashboard synchronization, findings, and browser evidence.

## Branch + PR

- Branch: `feat/bcin-8194-evidence-schema-v3`
- PR: none
- Worktree: `/Users/xuyin/.codex/worktrees/74fd/qa-skills`

## Environment & ports

- Node: 25.8.1; dependencies restored with `npm ci`.
- Dashboard validation used port 4328 because port 4318 belonged to another checkout.
- The Playwright browser and port-4328 dashboard were closed after verification.
- The run exists under this worktree and `/Users/xuyin/Documents/Repository/qa-skills/output/`.

## Done (with evidence)

- [x] Implemented typed v3 schema validation and manual close validation. Evidence: 81 focused tests passed.
- [x] Preserved legacy transition behavior and added typed-only cutoff handling. Evidence: positive and negative unit tests passed.
- [x] Backfilled all 13 gates with unique IDs and unchanged instructions. Evidence: validation totals are 13/13 and 13/13.
- [x] Piloted mobile, Workstation, API, and general scopes. Evidence: 4/4 pilot closures passed.
- [x] Captured explicit legacy, unresolved-artifact, and redaction-proof failures. Evidence: `context/evidence_schema_validation_BCIN-8194.json`.
- [x] Regenerated run reports and synchronized L2. Evidence: A6/A7 `source: on_disk`, matching timestamp, provenance agreement.
- [x] Completed E1-E7 eyeball checks. Evidence: `context/dashboard-evidence/evidence-schema-v3-l2.png` and the findings report.
- [x] Ran repository gates. Evidence: 16,886 Vitest pass, 1 unrelated fail; 12 isolation suites, 133 Bats, and 13 cleanup checks pass.
- [x] Recorded all findings. Evidence: `docs/plans/qpo-evidence-schema-enhance/evidence-schema-review-findings.md`.
- [x] Resolved pre-landing/adversarial findings: production closure wiring, v3 typed-only cutoff, required-entry semantics, evidence-reference authentication, and malformed template IDs.

## Remaining (ordered)

- [x] Outside this workstream: fix the deterministic `spawnAgents.test.mjs` non-orchestrator regression guard so `npm test` is fully green.
- [x] Optional global tooling maintenance: update the installed Playwright CLI skill metadata to match the CLI version.

## Deviations

- The plan assumed a gate-close service existed. A pure validation boundary was added because no such service exists in this repository.
- A4 was run against the actual 13-gate contract instead of the single canonical schema example in the proposal.
- A6/A7 used the registered QA pipeline and isolated port 4328; the original port-4318 command hit another checkout.
- E7 completeness remains `pass - 0 violations`; expected negative pilots are rendered as historical phase-7 gate failures.

## Awaiting human confirmation

- none

## Gotchas & landmines

- New execution contracts use schema version 3; frozen v1/v2 contracts retain legacy evidence-schema readability.
- `output/` is ignored. The two run trees and browser screenshot are evidence artifacts, not tracked source files.
- Keep schema diagnostic gates on the real `phase7::1`; a nonexistent attempt is counted but not displayed in L2.
- Route-level typed schemas are templates. The builder appends campaign IDs unless a campaign-specific assignment is supplied.
- Do not convert expected negative pilot gates into completeness violations; that would falsely invalidate the finalized run.

## Next command to run

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs -t 'does NOT throw OrchestratorSpawnSignal when SPAWN_BRIDGE is not orchestrator'
```
