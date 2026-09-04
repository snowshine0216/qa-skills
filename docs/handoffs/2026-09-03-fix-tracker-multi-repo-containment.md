# Handoff

## Goal

Track every retained and previously observed containing build/image for configured server,
web-dossier, report-editor, and MojoJS PR routes. MojoJS terminates at a verified Web Dossier WAR
and x86 image, not at the intermediate MojoJS build.

## Stage status

- Plan: `docs/plans/2026-09-03-fix-tracker-multi-repo-containment.md`
- Completed: **Stage 1 — Route contract and frozen evidence**
- Completed: **Stage 2 — Generic propagation and containment engine**
- Completed: **Stage 3 — CLI, board, documentation, and live acceptance**
- Integration branch: `codex/fix-tracker-multi-repo-containment`

## Branch + PR

- Branch: `codex/fix-tracker-multi-repo-containment`
- PR: none; no commit, push, or PR was requested.

## Environment & ports

- Viewer: `FIX_TRACKER_PORT=8877 bash skills/fix-tracker/scripts/run.sh serve`
- Production state: `output/fix-tracker/`
- JFrog access: `JFROG_TOKEN`, loaded through `lib/env.mjs`

## Done (with evidence)

- [x] Declarative `m2021`/`m2609` routes for server, Web Dossier, and report-editor; MojoJS `m2021`
  artifact chain — evidence: route/fixture/propagation/containment tests in the 241-test final gate.
- [x] All retained containing builds/images plus persisted historical observations, evidence,
  retention gaps, and stable Built timestamps — evidence: production sweep at
  `2026-09-03T10:00:52.748Z` and `output/fix-tracker/snapshot.json`.
- [x] Six unique requested PRs registered idempotently; #1706/#1707 retained as regressions —
  evidence: `output/fix-tracker/registry.json` has eight total entries and six requested unique keys.
- [x] Live acceptance for all eight PR cases — evidence: seven passed in the final full run; #1706
  passed in a targeted rerun after freezing the moving Jenkins candidate window; MojoJS #10126
  passed again after strict configured manifest-key handling.
- [x] Dashboard generic target/history/retention rendering — evidence:
  `output/playwright/fix-tracker/desktop-target-history.png` and
  `output/playwright/fix-tracker/mobile-target-history.png`, both opened and inspected.
- [x] Independent code review — no remaining Critical or Important findings; verdict `ready`.

## Remaining (ordered)

- [ ] Optional: commit/push/open a PR when requested; use the `ship` skill.
- [ ] Separately resolve the two out-of-scope repository gate failures if desired:
  customer-defect-triage `RELOCATED_ARTIFACT_TREE_INVALID`, and strategy-object-inventory's
  user-modified 279-versus-273 expected count.

## Deviations

- Stage branches/PRs were not created; the approved work was implemented directly on the isolated
  integration branch with stage-specific implementer agents.
- Live Jenkins data changed during the first final run, causing #1706's oracle to see one new image
  after the resolver snapshot. The harness now freezes one production-backed candidate set per case
  while independently evaluating containment, eliminating that false race.
- The repository-wide `npm test` gate is not fully green due the two unrelated failures listed
  above. All fix-tracker, timeout-policy, isolation, Bats, cleanup, live, browser, and review gates
  relevant to this change passed.

## Awaiting human confirmation

- none

## Gotchas & landmines

- “All builds” means currently retained Jenkins builds plus builds previously observed by the
  tracker. Builds discarded before first observation cannot be reconstructed.
- Do not compare a container image tag to its embedded WAR/server version; read the configured
  `artifacts_info.json` entry at the container checkout.
- Explicit custom manifest keys fail closed. Missing configured keys produce diagnostics and never
  fall back to similarly named canonical dependencies.
- Preserve the user's unrelated dirty inventory, knowledge, and strategy-test files.

## Next command to run

```bash
git status --short
```
