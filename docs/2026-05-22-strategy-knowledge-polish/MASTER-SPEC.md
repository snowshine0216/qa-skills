# MASTER-SPEC — strategy-knowledge post-Stage-A polish

**Mode:** plan (single fully-fleshed-out plan provided by user).
**Project type:** non-web (Node skill, no UI → `/verify`, not `/qa`).
**Source plan:** `docs/superpowers/plans/2026-05-22-strategy-knowledge-post-stage-a-polish.md`
**Source spec:** `docs/superpowers/specs/2026-05-22-strategy-knowledge-post-stage-a-polish-design.md`

## Items

| ID  | Status | Title                                                                              | Notes                                                              |
| --- | ------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 001 | IN     | Land 4-commit polish stack on PR #211: argparse hardening + count breakdown + ADR | Targets `autodev/xf-augmentation-feature` (PR #211) — no new PR.   |

## Out of scope (per plan §1, §3)

- Backporting exit-code 1→2 unification to released versions (none exist; PR #211 is unreleased — the unification IS in-PR scope).
- Adopting `node:util.parseArgs` (Considered + rejected in Q1 of the grilling pass — see ADR-0005).
- Refactoring QPO Phase 4.5 or Phase 5b code paths.
- `qa-plan-gap-miner` argparse (distinct from strategy-knowledge — out of scope).
- Other untracked / modified files in working tree (CLAUDE.md mods, eks-env changes, etc.) — those belong to separate workstreams.
