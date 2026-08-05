# Handoff — BCIN-8194 dashboard artifact ownership

## Goal

Fix the error-analysis dashboard so every BCIN-8194 artifact is shown under its real producer, relocated review artifacts stop appearing missing, and fresh receipt-requesting agent calls cannot report runtime/model provenance as complete without a valid dispatch receipt. The approved plan is `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`
- In closure: **Stage 1 — Producer ownership and historical projection** on `codex/bcin-8194-dashboard-artifact-ownership-s1`; PR not opened yet.
- Next: **Stage 2 — Forward declarations and relocation truth**
  - Milestone: "New traces declare every requested artifact at the producing boundary, all Phase 6 internal rounds remain visible, and rejected Phase 5a outputs render as relocated instead of missing."
- Remaining after that: Stage 3 — Receipt-attested runtime and verification
- Integration branch: direct sequential PRs to `main` by explicit operator instruction; worktree kept at `/Users/xuyin/.codex/worktrees/e338/qa-skills`.

## Branch + PR

- Branch: `codex/bcin-8194-dashboard-artifact-ownership-s1`
- PR: none yet; Stage 1 is verified and ready to commit.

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

## Remaining (ordered)

- [ ] Commit, push, open, review, and merge the Stage 1 PR directly into `main`.
- [ ] Branch Stage 2 from the merged `origin/main` and implement forward declarations plus relocation truth using TDD.
- [ ] Merge Stage 2 directly into `main`, then branch and execute Stage 3 runtime receipt enforcement and full real-run verification.

## Deviations

- Each stage merges directly to `main` instead of using a long-lived integration branch, by explicit operator instruction.
- Stage 1 added focused UI-origin tests and `tools/run-dashboard/static/views/artifact-*.mjs` changes not enumerated in the initial file list because the required historical label must be visible, not only present in API JSON.
- Browser CLI reports its installed skill metadata is older than the executable. Commands still ran successfully; no skill installation or global tooling mutation was performed.

## Awaiting human confirmation

- none; the operator pre-authorized continuous execution and direct stage merges. Desktop and mobile evidence were inspected during the stage gate.

## Gotchas & landmines

- Do not edit the archived BCIN-8194 run or append inferred rows to its trace. Stage 1 is an explicitly labelled read-time projection.
- `context/risk_traceability_*.json` ownership comes from its persisted `phase` field. Invalid JSON remains unexplained.
- The browser console has one unrelated error: `/favicon.ico` returns 404.
- Stage 2 must preserve `.rejected-*` lineage; the current archived dashboard still shows six Phase 5a source paths as `missing_required`, which is the next-stage target.
- Historical projection is limited to finalized runs carrying an exact valid four-part `version_at_start` at or before `0.16.20.0`; active, unstamped, malformed-version, and `0.16.21.0+` runs must rely on trace declarations.

## Next command to run

```bash
git diff --check && git status --short
```
