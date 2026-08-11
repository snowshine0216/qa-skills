# Handoff — QPO frozen-evidence backtest Stage 1

## Scope completed

Stage 1 aligns the approved agent policy only: Phase 4a, Phase 4b, and Phase 5 refactoring use `sonnet`; review and Phase 6 remain `opus`. Generated Codex profiles mirror those declarations.

The plan-quality benchmark README is intentionally non-executable. It defines the three-case cohort (`BCVE-6124`, `BCFR-4963`, and `BCED-5432`), the `cutoff_clean` and `design_shadow` lanes, the Stage 1 stop point, and the default-off sibling-plan constraint.

## Verification evidence

- Role-routing and Codex-profile focused tests pass with the approved Terra/Sol mapping.
- Generated-profile freshness check passes.
- Repository test gate passes.
- `git diff --check` passes.

## Boundary

Do not begin Stage 2 from this handoff. In particular, do not collect live evidence, prepare frozen inputs, or execute benchmark trials without a new stage decision.
