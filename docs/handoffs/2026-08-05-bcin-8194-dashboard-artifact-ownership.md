# Handoff — BCIN-8194 dashboard artifact ownership

## Goal

Fix the error-analysis dashboard so every BCIN-8194 artifact is shown under its real producer, relocated review artifacts stop appearing missing, and fresh receipt-requesting agent calls cannot report runtime/model provenance as complete without a valid dispatch receipt. The approved plan is `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-05-bcin-8194-dashboard-artifact-ownership.md`
- Landed: **Stage 1 — Producer ownership and historical projection** via PR [#642](https://github.com/xuyin_mstr/qa-skills/pull/642), merge commit `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.
- Landed: **Stage 2 — Forward declarations and relocation truth** via PR [#644](https://github.com/xuyin_mstr/qa-skills/pull/644), merge commit `2e4bef9bb5aa22874be74b0f5ba89def4a7b34c1`.
- Landed: **Stage 3 — Receipt-attested runtime and verification** via PR [#645](https://github.com/xuyin_mstr/qa-skills/pull/645), merge commit `cd5a0e8eb225c28c73306e46a8020139ed88b038`.
- Integration branch: direct sequential PRs to `main` by explicit operator instruction; worktree kept at `/Users/xuyin/.codex/worktrees/e338/qa-skills`.

## Branch + PR

- Branch: `codex/bcin-8194-dashboard-artifact-ownership-s3`
- Stage 1 PR: [#642](https://github.com/xuyin_mstr/qa-skills/pull/642), merged into `main` at `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.
- Stage 2 PR: [#644](https://github.com/xuyin_mstr/qa-skills/pull/644), merged into `main` at `2e4bef9bb5aa22874be74b0f5ba89def4a7b34c1`.
- Stage 3 PR: [#645](https://github.com/xuyin_mstr/qa-skills/pull/645), merged into `main` at `cd5a0e8eb225c28c73306e46a8020139ed88b038`.

## Environment & ports

- Landed dashboard: `http://127.0.0.1:4317/`, restarted from clean `main` at `117e770a266343952c0dc2936e302edb9a230e3e` (`VERSION 0.16.23.0`).
- Temporary verification servers were stopped after the landed 4317 check.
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
- [x] Stage 2 landed directly in `main` through PR #644 at merge commit `2e4bef9bb5aa22874be74b0f5ba89def4a7b34c1`.
- [x] Stage 3 focused regression — 700 tests passed across 16 files.
- [x] Stage 3 architecture gates — trace ratchet passed with 32 calls across 17 modules and zero improvable entries; QPO ratchet reported no regressions.
- [x] Stage 3 full repository gate — 17,919 Vitest tests passed with 12 skipped; 12 isolation suites passed; 151 Bats checks passed with 2 skipped; 13 cleanup checks passed.
- [x] Stage 3 independent reviews — code review PASS and adversarial receipt-bypass review PASS.
- [x] The archived-run acceptance command returned `{ "ok": true, "failures": [] }` against `output/verification/bcin-8194-dashboard-artifact-ownership/archived-run-detail.json`.
- [x] One native `qa-reviewer` Codex dispatch wrote its parent-attested receipt before output publication. The live API reports `model: gpt-5.6-sol`, `runtime: codex`, `receipt_required: true`, `model_source: dispatch_receipt`, and `receipt_status: validated`.
- [x] Historical Phase 6 attempt 3 remains `unknown_runtime` in the API and renders `dispatch receipt missing · model unknown`; no model was reconstructed from current profiles.
- [x] Stage 3 visual evidence — `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-desktop-complete.png`, `s3-mobile-complete.png`, `s3-historical-runtime-unknown.png`, and `s3-runtime-provenance.png`; final console count was zero errors and zero warnings.
- [x] Stage 3 landed directly in `main` through PR #645 at merge commit `cd5a0e8eb225c28c73306e46a8020139ed88b038`.
- [x] Live 4317 landed-revision acceptance — `source:on_disk`, completeness pass, 196 artifacts, zero undeclared, zero missing, and executable acceptance `{ "ok": true, "failures": [] }`.
- [x] Headed live interaction — opened the exact BCIN-8194 run, expanded Phase 6, and observed `dispatch receipt missing · model unknown`; evidence is `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-live-4317-runtime-unknown.png`. The only console entry was the pre-existing favicon 404.

## Remaining

- None. All three implementation stages, the durable landing record, and the live 4317 deployment check are complete.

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
- Fresh receipt intent is persisted in trace evidence as `receipt_required`. Its fold lattice is `true > null > false`, so a later mutable manifest cannot downgrade a receipt-aware dispatch. Exit verification reads this durable marker and does not reinterpret the manifest at verification time.
- Mock/temp evidence is sufficient for deterministic ownership, reducer, and verifier invariants, but not for the parent/runtime receipt handshake. The real minimal dispatch and immutable archive acceptance close those two boundaries; a full QPO rerun is intentionally unnecessary.

## Next command to run

```bash
curl -fsS http://127.0.0.1:4317/api/run/qa-plan-orchestrator/BCIN-8194/20260804T150842Z-d00df121 | jq '.detail.artifact_totals, .detail.completeness.verdict'
```
