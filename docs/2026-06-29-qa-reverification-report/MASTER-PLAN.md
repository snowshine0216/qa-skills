# MASTER-PLAN — qa-browser-test re-verification report

**Mode:** spec
**Project type:** non-web
**PR shape:** A
**Item order:** 001 (single item, N=1)
**Feature branch:** `feature/qa-browser-reverification-report`
**Base for final PR:** `main` (protected — final PR opened, NOT auto-merged; no opt-in given)
**Sub-branch prefix:** `claude/qa-reverification-report-`

## Per-mode skill skips (spec mode)

| Phase | Skill | Status this run |
|-------|-------|-----------------|
| spec | `superpowers:brainstorming` | **SKIPPED** ⏭️ — user authored the spec (copied verbatim to `items/001-spec.md`) |
| grill | `grill-with-docs` | **SKIPPED** ⏭️ — user already grilled (source status "Approved design (grilled)", commit `190e12ea`); orchestrator must NOT auto-invoke |
| plan | `superpowers:writing-plans` | **RUNS** — Opus subagent reads `items/001-spec.md` → `items/001-plan.md` (ENTRY phase) |
| impl | `superpowers:subagent-driven-development` | RUNS (Sonnet) |
| drift | in-prompt logic | RUNS (Sonnet) |
| ship | `/ship` | RUNS — opens PR (sub-branch → feature branch), updates docs, captures inline review |
| post-ship verify | `/verify` (non-web XOR — NOT `/qa`) | RUNS (Sonnet) → `items/001-verify.md` |
| pr-review | `/code-review` | RUNS (Sonnet) → `items/001-pr-review.md` |
| review | inline from `/ship` steps 8+9 | captured → `items/001-review.md` |
| fix | triage loop | RUNS only if a post-ship verdict FAILs |
| merge | `gh pr merge --squash --delete-branch` (Mode A) | sub-branch → feature branch |

## Post-ship XOR

Project type is **non-web** → post-ship verifier is **`/verify`** (entry-point smoke with
evidence). `/qa` is NOT dispatched. Exactly one of `{verify}` produced per item.

## Loop exit contract (item 001)

Merge requires ALL of: `items/001-spec.md` (presence), `items/001-plan.md` (presence),
`items/001-drift.md` (`^Verdict: PASS`), `items/001-ship.md` (`PR: https://…`),
`items/001-verify.md` (`^Verdict: PASS`), `items/001-review.md`
(`^Verdict: PASS|PASS-WITH-NITS`), `items/001-pr-review.md`
(`^Verdict: PASS|PASS-WITH-NITS`). Grill verdict is absence-OK in spec mode (PROGRESS ⏭️).

## Protected-branch posture

Final landing target `main` is protected and the invocation contained NO explicit opt-in
("merge to main" etc.). Therefore: sub-branch merges into the **feature branch** only; the
Phase 3 final PR (`feature/qa-browser-reverification-report` → `main`) is **opened, not
merged**, and its URL is written to `final-pr.md`.

## Model assignments

- Orchestrator (this session): session default — no override.
- Plan subagent: `model=opus`.
- Impl / drift / verify / pr-review / fix subagents: `model=sonnet`.
- `qa-repro-reporter` runtime agent (the artifact being built): Sonnet (per spec).
