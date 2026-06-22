# MASTER-PLAN — strategy-object-inventory

**Mode:** spec
**Project type:** non-web
**PR shape:** A (per-item PR; no `--rollup` opt-in this turn)
**Feature branch:** `autodev/strategy-object-inventory-feature` (synthesized off `main`; `main` is protected → never auto-merged)
**Base for final PR:** `main` (protected — final PR opened, left for the user to merge; no explicit opt-in given)
**Sub-branch:** `claude/strategy-object-inventory-001`

## Project-type rationale

`Project type: non-web`. qa-skills is a CLI/skills/library repo — no `dev`/`start`/`serve` web script, no React/Vue/Next. The new skill *uses* playwright-cli browser automation as a means, but the project's post-ship verifier is **`/verify`** (entry-point smoke), not `/qa`. XOR: `001-verify`, never `001-qa`.

## Per-mode skill skips (spec mode)

| Phase | Skill | This run |
|-------|-------|----------|
| spec (brainstorming) | `superpowers:brainstorming` | ⏭️ SKIPPED — user authored the spec (verbatim copy in `items/001-spec.md`) |
| grill | `grill-with-docs` | ⏭️ PRE-COMPLETED — user-grilled; orchestrator must NOT auto-invoke in spec mode |
| plan | `superpowers:writing-plans` | ✅ RUNS (Opus) — **ENTRY phase** |
| impl | `superpowers:subagent-driven-development` | ✅ RUNS (Sonnet) |
| drift | in-prompt logic | ✅ RUNS (Sonnet) |
| ship | `/ship` (primary), `gh pr create` last resort | ✅ RUNS |
| post-ship verify | `/verify` (non-web XOR branch) | ✅ RUNS (Sonnet) |
| review | inline from `/ship` steps 8+9 | ✅ captured inline |
| pr-review | `/code-review` on open PR | ✅ RUNS (Sonnet) |
| fix | triage subagent | runs only if a post-ship verdict FAILs |
| merge | pre-merge gate → `gh pr merge --squash` (Mode A) | ✅ RUNS (into feature branch, NOT main) |

## Model contract (per autodev SKILL.md)

| Role | Model |
|------|-------|
| Orchestrator (this session) | session default — no override |
| plan subagent | `opus` |
| impl / drift / verify / pr-review / fix subagents | `sonnet` |

(spec + grill subagents not dispatched in spec mode.)

## Item order

001 only (N=1, degenerate decomposition).

## Locked spec-review constraints (confirmed with user at intake)

- Store path: `environments/<env-id>/inventory.json` (NOT `skills/strategy-object-inventory/data/`).
- Default scan surface: BI Web `mstrWeb` (NOT Library) — adapter surface-agnostic.

## Loop exit contract

Item 001 merges only when ALL THREE post-ship verdicts are PASS / PASS-WITH-NITS:
1. `items/001-verify.md` → `^Verdict: PASS`
2. `items/001-review.md` → `^Verdict: PASS|PASS-WITH-NITS` (inline from `/ship`)
3. `items/001-pr-review.md` → `^Verdict: PASS|PASS-WITH-NITS` (`/code-review`)

Plus `items/001-drift.md` → `^Verdict: PASS` and `items/001-ship.md` first line `PR: https://…`. Grill verdict is absence-OK in spec mode (PROGRESS shows ⏭️).
