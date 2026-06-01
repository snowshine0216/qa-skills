# MASTER-PLAN — matrix-schema-consume

**Mode:** spec
**Project type:** non-web   <!-- vitest + bash test harness; no web framework → post-ship verifier = /verify (NOT /qa) -->
**PR shape:** A   <!-- per-item PR; N=1 so the single sub-branch PR is effectively the feature PR -->
**Base (target):** main   <!-- PROTECTED — final PR opened, NEVER auto-merged (no opt-in in invocation) -->
**Feature branch:** autodev/matrix-schema-consume-feature   <!-- synthesized off main -->
**Item branch prefix:** claude/matrix-schema-consume-
**Item order:** 001 (single item)

## Per-mode skill skips (spec mode)

| Phase | Skill | This run |
|-------|-------|----------|
| spec (brainstorming) | `superpowers:brainstorming` | ⏭️ SKIPPED — user authored the spec |
| grill | `grill-with-docs` | ⏭️ PRE-COMPLETED — user-grilled; orchestrator MUST NOT auto-invoke |
| plan | `superpowers:writing-plans` | ✅ RUNS — Opus subagent (ENTRY phase) |
| implement | `superpowers:subagent-driven-development` | RUNS |
| drift | in-prompt (no skill) | RUNS — must PASS before ship |
| ship | `/ship` (primary), `gh pr create` (last resort) | RUNS — opens PR + docs + inline review |
| verify | `/verify` (non-web XOR branch) | RUNS — NOT /qa |
| pr-review | `/code-review` | RUNS on open PR |
| fix | Sonnet triage | RUNS if any post-ship verdict FAILs |
| merge | pre-merge gate + `gh pr merge` | Sub-branch → feature branch only |

## Quality gate (loop exit contract)

Loop exits only when ALL THREE post-ship verdicts satisfy:
1. **verify**: `Verdict: PASS`
2. **review** (inline from /ship): `PASS | PASS-WITH-NITS`
3. **pr-review** (/code-review): `PASS | PASS-WITH-NITS`

## Protected-branch rule

`main` is protected and no merge opt-in was given this turn. Sub-branch 001 merges
into the feature branch (`autodev/matrix-schema-consume-feature`). At close-out,
Phase 3 opens the feature→main PR and writes its URL to `final-pr.md` — **left open
for the user to review and merge.**

## Model assignment

- Orchestrator: session default (no override)
- Plan: opus
- Implement / drift / verify / pr-review / fix: sonnet
