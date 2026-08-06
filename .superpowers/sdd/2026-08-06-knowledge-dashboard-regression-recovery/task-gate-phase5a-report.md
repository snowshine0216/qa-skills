# Phase-5a audit-sidecar gate repair report

Date: 2026-08-06

## Change

Moved phase5a audit-sidecar loading and shape-check composition into the physical `postValidatePhase5a.mjs` boundary. The loaded sidecar is passed into `phase5aValidationBundle.mjs`, which no longer performs the load. The phase5a lens-audit check is also constructed at that boundary with its real `{ run, phaseId: 'phase5a' }` advisory context, preserving advisory persistence behavior while making the wiring visible in the physical phase file.

## TDD evidence

- RED: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.phase5aLensAuditAdvisory.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.auditSidecar.test.mjs` failed 3 tests across 2 files; 15 tests passed. The failures were the missing phase5a advisory source line and missing physical phase5a sidecar/shape-check call sites.
- GREEN: the same command passed 2 files and 18 tests.

## Verification

- Focused phase5a/audit suite: 6 files passed, 56 tests passed.
- `node --check` passed for both changed modules.
- `git diff --check` passed.
- Source inspection confirmed phase5a owns `loadAuditSidecar`, `buildAuditSidecarShapeCheck`, and the advisory-context lens check; the bundle contains none of those boundary-loading/wiring calls.

Only the requested phase5a modules and this report were changed; the pre-existing `fixtureSnapshotWriter.mjs` worktree edit was preserved.
