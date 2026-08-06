# Stage 3 verification — Phase 5a workflow, resume safety, and semantic handoff

Plan: `docs/superpowers/plans/2026-08-06-error-analysis-dashboard-phase5a-seeding.md`  
Design: `docs/superpowers/specs/2026-08-06-error-analysis-dashboard-phase5a-seeding-design.md`  
Branch: `codex/error-analysis-phase5a-seeding-s3`  
Base: `e39afca484d7f71a8122a0ddd124b4ac0db62761`  
Driving feature: BCIN-8194 (synthetic fixtures only)

## Automated checks (blocking)

| # | Check | Command | Result | Log |
|---|---|---|---|---|
| S3-A1 | Prompt/prepass ordering and sticky flag | `npx vitest run …/phaseAgentBuilders.test.mjs …/cliMatrix.runPhase.test.mjs` | **PASS** — 2 files, 16 tests | `.superpowers/sdd/s3-a1.log` |
| S3-A2 | Review/refactor recovery matrix | `npx vitest run …/runReviewRefactorRound.test.mjs` | **PASS** — 1 file, 17 tests | `.superpowers/sdd/s3-a2.log` |
| S3-A3 | Hydration and semantic separation | `npx vitest run …/postValidatePhase5a.test.mjs` | **PASS** — 1 file, 15 tests | `.superpowers/sdd/s3-a3.log` |
| S3-A4 | Phase 5a regression suite | `npx vitest run …/postValidate/ …/reviewLoop/` | **PASS** — 26 files, 194 tests | `.superpowers/sdd/s3-a4.log` |

All four checks exit 0. QPO ratchet gate also passes after module splits.

## Eyeball evidence (S3-E1) — synthetic seeded round ownership sequence

Observed ownership and sequence from Stage 3 unit/integration fixtures:

1. **Prepasses** — `buildPhase5aReviewDescription` writes `context/collapse_evidence_advisories.md` (and duplicate overflow when present) before seed hashing.
2. **Immutable seed** — `ensureSeedAfterPrepasses` creates `seeds/phase5a_review_rN.{md,json}` outside `context/`; reviewer prompt names markdown path, manifest path, and `seed_digest`, and instructs hydrate-without-editing-seed.
3. **Reviewer** — agent-owned notes/delta under `context/review_{notes,delta}_*_phase5a_rN.md`.
4. **Hydration gate** — `preparePhase5aSeededRound` / `gatePhase5aHydrationBeforeRefactor` validate before refactor; invalid hydration archives seed+review and throws `PHASE5A_HYDRATION_INVALID` (no refactor dispatch).
5. **Refactor** — receives immutable notes/delta paths; pre-refactor notes SHA persisted to `seeds/phase5a_review_rN.state.json`.
6. **Byte check** — `assertPhase5aSeedEvidenceIntact` requires exact notes SHA equality (`PHASE5A_REVIEW_EVIDENCE_CHANGED` on drift) before semantic validators.
7. **Semantic validators** — unchanged; a complete but false `clarified` row still fails coverage-preservation.

| Claim | Observation |
|---|---|
| Seed sees final prepass artifacts | S3-A1 seed test asserts collapse advisory exists before/with seed; manifest carries `context_artifacts` hash |
| Invalid hydration spends no refactor call | S3-A2 invalid-hydration test archives notes+seed and never emits qa-refactor spawn |
| Resume never overwrites partial evidence | S3-A2 partial-triad test relocates occupied outputs before redispatch |
| Refactor cannot alter reviewer evidence | S3-A3 byte-drift test fails closed with `PHASE5A_REVIEW_EVIDENCE_CHANGED` |
| Semantic gates remain authoritative | S3-A3 false-clarified regression still fails coverage-preservation |

## Coverage map

| Milestone claim | Proven by | Status |
|---|---|---|
| Seed sees all final prepass artifacts | S3-A1, S3-E1 | ✅ |
| Invalid hydration spends no refactor call | S3-A2, S3-A3, S3-E1 | ✅ |
| Resume never overwrites partial evidence | S3-A2 | ✅ |
| Refactor cannot alter reviewer evidence | S3-A3 | ✅ |
| Existing semantic gates remain authoritative | S3-A3, S3-A4 | ✅ |
