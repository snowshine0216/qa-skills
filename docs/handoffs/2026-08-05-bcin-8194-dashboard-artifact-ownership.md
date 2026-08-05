# Handoff — BCIN-8194 dashboard artifact ownership

## Goal

Fix the error-analysis dashboard so every BCIN-8194 artifact is shown under its real producer, relocated review artifacts stop appearing missing, and fresh receipt-requesting agent calls cannot report runtime/model provenance as complete without a valid dispatch receipt. The approved plan is `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`
- Landed: **Stage 1 — Producer ownership and historical projection** via PR [#642](https://github.com/xuyin_mstr/qa-skills/pull/642), merge commit `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.
- In progress: **Stage 2 — Forward declarations and relocation truth**
  - Milestone: "New traces declare every requested artifact at the producing boundary, all Phase 6 internal rounds remain visible, and rejected Phase 5a outputs render as relocated instead of missing."
- Remaining after that: Stage 3 — Receipt-attested runtime and verification
- Integration branch: direct sequential PRs to `main` by explicit operator instruction; worktree kept at `/Users/xuyin/.codex/worktrees/e338/qa-skills`.

## Branch + PR

- Branch: `codex/bcin-8194-dashboard-artifact-ownership-s2`
- Stage 1 PR: [#642](https://github.com/xuyin_mstr/qa-skills/pull/642), merged into `main` at `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.
- Stage 2 PR: [#644](https://github.com/xuyin_mstr/qa-skills/pull/644), verified and ready to merge.

## Environment & ports

- Existing dashboard: `http://127.0.0.1:4317/` (left untouched during verification).
- Stage 1 verification server: `http://127.0.0.1:4318/`, using main root `/Users/xuyin/Documents/Repository/qa-skills`.
- Archived run, read only: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`.
- Dependencies were absent initially; `npm ci` installed them. The initial `npm test` setup failure was Vitest exit 127 plus a missing isolation module, not a product failure.

## Done (with evidence)

- [x] Clean baseline after dependency installation — `npm test`: 17,755 Vitest tests passed with 12 skipped; 12 isolation suites passed; 151 Bats checks passed; 13 cleanup checks passed.
- [x] Pure QPO producer contract classifies all 66 formerly undeclared archived paths and rejects traversal/unknown paths — focused contract test: 72 passed.
- [x] Historical compatibility ownership is applied only at the dashboard I/O edge and never overwrites real trace declarations or LLM references.
- [x] Real API boundary places Phase 0 input evidence and Phase 5a/6/7 outputs under their producer; explicit Phase 5a/log rounds use matching attempts and unknown material files remain undeclared.
- [x] Stage 1 first blocking suite — 358 tests passed across 8 files, including `tracePurity.test.mjs`; post-review hardening gate — 372 tests passed across classifier, metadata edge, scanner, API, and reducer files.
- [x] Full repository landing gate — 17,854 Vitest tests passed with 12 skipped; 12 isolation suites passed; 151 Bats checks passed with 2 skipped; 13 cleanup checks passed.
- [x] Archived-run API evidence — 61 producer-attributed, 5 run-system, 68 declared, 62 referenced, and 0 undeclared artifacts.
- [x] Desktop Phase 0 evidence — `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-phase0-frames.png`.
- [x] Desktop Phase 7 evidence — `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-phase7-outputs.png`.
- [x] Mobile 390×844 evidence — `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-mobile-origin-filters.png`.
- [x] Stage 1 landed directly in `main` through PR #642 at merge commit `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.
- [x] Stage 2 red gate reproduced nine boundary failures: pre-ingested/resumed producer artifacts, post-finalization suggestions, relocation restatement, and recreation.
- [x] Stage 2 final focused gate — 421 tests passed across nine files; timeout/ratchet follow-up — 23 tests passed.
- [x] Both architecture ratchets passed: 32 trace calls across 17 modules with zero stale entries, and no QPO ratchet regressions.
- [x] Full repository gate — 17,890 Vitest tests passed with 12 skipped; 12 isolation suites passed; 151 Bats checks passed with 2 skipped; 13 cleanup checks passed.
- [x] Independent pre-landing reviews — code review PASS, silent-failure review PASS, adversarial review PASS.
- [x] Live archived API — `source:on_disk`, completeness pass, 196 artifacts, zero undeclared, zero missing, six Phase 5a sources relocated, Phase 6 audits r1/r2/r3 present, requested Phase 7 companions owned, and 12 Figma frames attached to Phase 0.
- [x] Final Stage 2 browser evidence — `output/playwright/bcin-8194-dashboard-artifact-ownership/s2-final-phase5a-relocations.png`, `s2-final-phase7-outputs.png`, and `s2-final-mobile-relocation.png`; console reported zero errors and warnings.

## Remaining (ordered)

- [ ] Complete pre-landing review, full repository gate, and merge Stage 2 directly into `main`.
- [ ] Branch from the Stage 2 merge and execute Stage 3 runtime receipt enforcement and the minimal real Codex dispatch.

## Deviations

- Each stage merges directly to `main` instead of using a long-lived integration branch, by explicit operator instruction.
- Stage 1 added focused UI-origin tests and `tools/run-dashboard/static/views/artifact-*.mjs` changes not enumerated in the initial file list because the required historical label must be visible, not only present in API JSON.
- Stage 2 uses one producer-contract terminal reconciliation module instead of expanding every producer resolver. This is stricter for conditional outputs: only physical, producer-owned paths are declared, while the existing recursive snapshot capture remains unchanged.
- Verification uses temp-run tests plus the immutable real archive. A full QPO rerun adds no ownership evidence and risks changing the source dataset; only Stage 3's receipt provenance requires a minimal real dispatch.
- Browser CLI reports its installed skill metadata is older than the executable. Commands still ran successfully; no skill installation or global tooling mutation was performed.

## Awaiting human confirmation

- none; the operator pre-authorized continuous execution and direct stage merges. Desktop and mobile evidence were inspected during the stage gate.

## Gotchas & landmines

- Do not edit the archived BCIN-8194 run or append inferred rows to its trace. Stage 1 is an explicitly labelled read-time projection.
- `context/risk_traceability_*.json` ownership comes from its persisted `phase` field. Invalid JSON remains unexplained.
- The final Stage 2 browser session reported no console errors or warnings.
- Stage 2 preserves `.rejected-*` lineage; the archived dashboard now shows all six Phase 5a source paths as `relocated/rejected` with exact destinations.
- Historical projection is limited to finalized runs carrying an exact valid four-part `version_at_start` at or before `0.16.20.0`; active, unstamped, malformed-version, and `0.16.21.0+` runs must rely on trace declarations.

## Next command to run

```bash
git status --short && git diff --check
```
