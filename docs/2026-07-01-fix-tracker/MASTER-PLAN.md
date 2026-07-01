# MASTER-PLAN — fix-tracker

- **Mode:** spec
- **Project type:** non-web  (post-ship verifier = `/verify`, NOT `/qa`)
- **PR shape:** A  (per-item PRs; no `--rollup` in the invocation)
- **Feature branch:** `feat/fix-tracker-design`  (sub-branch → PR into this; then final PR → `main`)
- **Final PR base:** `main`  (protected — final PR opened but NOT merged; no opt-in given)
- **Item order:** 001 only (N=1)

## Per-mode skill skips (spec mode)

| Phase | Action |
|-------|--------|
| spec (brainstorming) | **SKIPPED** ⏭️ — user authored the spec; brainstorming would rewrite intent |
| grill (grill-with-docs) | **SKIPPED** ⏭️ — spec was already grilled against live repos/Jenkins/Jira (see spec header + ADR 0011). Orchestrator must NOT auto-invoke. |
| plan (writing-plans) | **RUNS** — Opus subagent invokes `superpowers:writing-plans` against `items/001-spec.md` |
| implement | RUNS — Sonnet `superpowers:subagent-driven-development` |
| drift | RUNS — Sonnet in-prompt diff-vs-plan |
| ship | RUNS — `/ship` (PR + docs + inline review) |
| verify | RUNS — `/verify` (non-web branch of the qa⊕verify XOR) |
| pr-review | RUNS — `/code-review` on the open PR |
| fix | RUNS if any post-ship verdict FAILs |
| merge | RUNS — pre-merge gate then squash-merge into `feat/fix-tracker-design` |

## Loop exit contract (item 001)

Merge only when all of these exist with passing verdicts:
- `items/001-spec.md` — presence (verbatim copy)
- `items/001-grill.md` — **absent by design** (⏭️ pre-completed; absence-OK in spec mode)
- `items/001-plan.md` — presence (Opus writing-plans)
- `items/001-drift.md` — `^Verdict: PASS`
- `items/001-ship.md` — first line `PR: https://…`
- `items/001-verify.md` — `^Verdict: PASS`
- `items/001-review.md` — `^Verdict: PASS|PASS-WITH-NITS` (captured inline by `/ship` steps 8+9)
- `items/001-pr-review.md` — `^Verdict: PASS|PASS-WITH-NITS` (`/code-review`)

## Model contract

- Orchestrator (this session): session default — no override.
- Plan subagent: `model="opus"`.
- Implement / drift / verify / pr-review / fix subagents: `model="sonnet"`.

## Notes

- The impl builds a brand-new `skills/fix-tracker/` (does not exist yet).
- Reuse existing adapters: wrap `skills/jenkins/scripts/jenkins.mjs --ci mstr_internal`, `skills/jira-cli`, `skills/github` — do NOT reimplement gh/jira/jenkins calls (CLAUDE.md rule).
- Node 22+ ESM, vitest, functional-core / effects-at-edges per repo CLAUDE.md.
