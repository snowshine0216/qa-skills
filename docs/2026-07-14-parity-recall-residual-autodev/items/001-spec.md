# 001-spec (inferred from plan)

Goal: Close the BCIN-8337 parity-recall residual without narrowing the benchmark or leaking golden answers into coverage authoring — all 96 golden leaves eligible; certify recall via deterministic ≥0.70 or trusted-combined ≥0.70.

Acceptance criteria (verbatim from design §9):
  - The committed scope audit matches the pinned golden's 96 leaves exactly and marks all 96 eligible.
  - No production/drafting path reads the audit or exact golden residuals.
  - ADR 0023 and updated glossary entries define bundle v3 and three-trial all-pass calibration.
  - Three calibration trials use identical contracts; every trial reaches ≥0.90 before the judge lane is trusted, and the live recall judge receipt matches the calibrated execution identity.
  - Any in-plan calibration fix is backed by a failing test and proves a mechanical harness defect; other causes block judge certification and require a new design/ADR, but deterministic coverage continues.
  - A fresh phase-2.5 run persists `object-type-rows` and `object-type-columns` with provenance and no unsuffixed duplicate.
  - The persisted ledger proves at most two source-backed coverage rounds; round 2 sees only allowlisted deterministic telemetry + approved source context.
  - Recall is certified only when deterministic ≥0.70 or trusted combined ≥0.70; denominator is always 96.
  - Duplicate rate remains below 5%; size is diagnostic and does not justify coverage removal.
  - No golden, calibration-label, frozen-snapshot, ADR-0018 grammar, or rubric Rules 1/2/3 drift.
  - Targeted, full Vitest, and Bash gates pass from the repository root.
  - A new dated acceptance document records the result and updates TODOS.md and HANDOFF.md; a failed trust/recall gate remains an open residual.

Constraints: golden-information firewall; deterministic ⟂ judge certification; protected concurrent dirty paths (commit explicit paths only); protected fixtures (golden/labels/snapshots/rubric/ADR-0018 grammar); TDD (modules ≤200 lines, functions ≤50); no merge to `main` without operator approval.
