# QUIZ — parity-recall-fix (comprehension gate)

Per-item comprehension quizzes generated at close-out (autodev Phase-3 contract). Each
`items/00N-quiz.md` is a self-contained **change report + intuition + comprehension questions with an
answer key**. Intended as a pre-merge comprehension gate before the operator lands the roll-up PR
(feature branch `autodev/parity-recall-fix-feature` → `main`).

| Item | Quiz | Title | Q | Merge |
|------|------|-------|---|-------|
| 001 | [items/001-quiz.md](items/001-quiz.md) | Parity capability-matrix knowledge lane | 6 | #326 / `9efb2e0f` |
| 002 | [items/002-quiz.md](items/002-quiz.md) | Mechanical spine-completeness contract | 6 | #327 / `660b0fe5` |
| 003 | [items/003-quiz.md](items/003-quiz.md) | Pipeline inversion (exhaustive draft → 4c compress → budget diagnostic) | 6 | #328 / `86f4dd99` |
| 004 | [items/004-quiz.md](items/004-quiz.md) | Deterministic oracle credit + split recall | 7 | #329 / `05016fec` |
| 005 | [items/005-quiz.md](items/005-quiz.md) | Acceptance re-run (BCIN-8337) | 6 | #330 / `de19cdac` |

**Run arc:** 001 closes Loss 1 (capability-matrix knowledge lane) → 002 turns silent coverage gaps into
mechanical validation errors → 003 inverts the pipeline to draft-exhaustively-then-compress → 004 credits
leaves deterministically so fewer fall to the fragile judge (Loss 3) → 005 proves it end-to-end on
BCIN-8337 (honest below-target: `recall.combined` 0.490 / `untrusted`, dup 0 PASS, size 69,717 B MISS).

**Suggested order:** 001 → 002 → 003 → 004 → 005 (dependency order — item 002 gates 003; item 004 is the
scorer 005 measures with). To run any item interactively as a gate, `/quiz-me` on its `items/00N-quiz.md`.
