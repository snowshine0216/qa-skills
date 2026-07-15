# PROGRESS — qa-browser-test coverage-contract v2

Mode: spec (N=1). Feature branch: `claude/worktree-from-main`. Item sub-branch: `codex/qa-browser-test-coverage-contract-v2`. Base: `main` (protected — PR only, no auto-merge).

## Item status matrix

| id  | spec | grill | plan | branch | impl | drift | ship | verify | pr-review | fix | merge |
|-----|------|-------|------|--------|------|-------|------|--------|-----------|-----|-------|
| 001 | ⏭️   | ⏭️    | ▶️   | ⬜     | ⬜   | ⬜    | ⬜   | ⬜     | ⬜        | ⬜  | ⬜(protected) |

Legend: ⬜ pending · ▶️ in progress · ✅ done · ⏭️ pre-completed/skipped (with reason) · ⛔ blocked

## Item 001 — approved-plan task ledger (implemented in order inside the impl phase)

| task | title | status |
|------|-------|--------|
| T1  | Shared grammar + structured diagnostics (`planGrammar.mjs`) | ⬜ |
| T2  | Stage-2 fixture coverage + exact bindings | ⬜ |
| T3  | Immutable coverage execution manifest (`coverage-contract/`) | ⬜ |
| T4  | v2 Markdown projection + parser compatibility | ⬜ |
| T5  | Deterministic plan gate + qualitative review | ⬜ |
| T6  | Check journal, evidence, result schema | ⬜ |
| T7  | Scheduler: artifact readiness, parity batching, expansion | ⬜ |
| T8  | Three-level progress + final reporting | ⬜ |
| T9  | Agent mirrors, SKILL.md, glossary, operator UX | ⬜ |
| T10 | End-to-end fixtures + real-plan smoke (BCIN-8337 / BCIN-8171) | ⬜ |

## Log

- 2026-07-15 — Run set up. Worktree `claude/worktree-from-main` off `origin/main`. Approved artifacts (plan, ADR 0024, CONTEXT.md v2 glossary) brought into worktree. Mode=spec, N=1, non-web→Verify, PR shape A. Beginning plan phase (Opus writing-plans).
