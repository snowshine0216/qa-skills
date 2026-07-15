# MASTER-SPEC — parity recall residual follow-up

- **Mode:** plan (user-authored plan file; spec/grill/plan pre-completed ⏭️)
- **Run date:** 2026-07-14
- **Feature:** BCIN-8337 parity recall residual
- **Source plan:** `docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-plan.md`
- **Design:** `docs/superpowers/specs/2026-07-14-parity-recall-residual-follow-up-design.md`

## IN scope

| id | Item | Notes |
|----|------|-------|
| 001 | Parity recall residual follow-up (plan Tasks 0–11) | Single N=1 plan-mode item; internal Tasks 0–11 tracked in PROGRESS.md |

## OUT of scope

None (single-item plan).

## Load-bearing constraints (from user + plan + design)

1. **96-leaf denominator** — all 96 golden leaves eligible; no scoped recall / exclusion / filtered denominator / golden rewrite.
2. **Golden-information firewall** — golden xmind, scope audit, score bundle, judge output, and exact residual leaf paths may be read by evaluator/test-only code, **never** by capability authors, resolver/drafting prompts, or coverage repair contexts.
3. **Deterministic ⟂ judge** — deterministic coverage acceptance is independent of judge-calibration certification; a non-mechanical calibration failure blocks only judge certification.
4. **Protected concurrent dirty paths** — never `git add -A`; never modify/restore/stage the paths in WORK-LOG.md; commit only explicit delivery paths.
5. **Protected fixtures** — never edit `goldens/BCIN-8337.xmind`, calibration labels, frozen snapshots, ADR-0018 grammar, or rubric Rules 1/2/3.
6. **TDD** — red-green-refactor for every production change; pure transforms separate from I/O; modules ≤200 lines, functions ≤50 lines.
7. **No merge to `main`** without explicit operator approval (protected branch).
