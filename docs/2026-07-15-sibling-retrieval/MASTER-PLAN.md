# MASTER-PLAN

- **Mode:** spec
- **Project type:** non-web
- **PR shape:** A (per-item PRs into the feature branch; default — user did not pass `--rollup`)
- **Feature branch:** `autodev/sibling-retrieval-feature` (synthesized off `main`; left open at close-out)
- **Item branch prefix:** `claude/sibling-retrieval-`
- **Base for feature-branch roll-up PR:** `main` (opened, NOT merged — no explicit "merge to main" opt-in this turn)

## Per-mode skill skips

| Phase | Status |
|-------|--------|
| brainstorming (spec) | ⏭️ pre-completed — user authored the spec |
| grill | ⏭️ pre-completed — user pre-grilled (spec commit 5a84d46e on main); orchestrator must NOT auto-invoke |
| writing-plans (plan) | RUNS — Opus authors `items/001-plan.md` from the refined spec |
| subagent-driven-development (impl) | RUNS |
| drift | RUNS |
| ship (`/ship`) | RUNS — PR + docs + inline review |
| verify (`/verify`) | RUNS (non-web XOR; `/qa` NOT dispatched) |
| pr-review (`/code-review`) | RUNS |
| fix | RUNS if any post-ship verdict FAILs |
| merge | Mode A `gh pr merge --squash` into feature branch |

## Post-ship verdict artifacts required before merge (item 001)

- `items/001-spec.md` (present)
- `items/001-plan.md` (present, from writing-plans)
- `items/001-drift.md` (`^Verdict: PASS`)
- `items/001-ship.md` (`PR: https://…`)
- `items/001-verify.md` (`^Verdict: PASS`)  ← non-web
- `items/001-review.md` (`^Verdict: PASS|PASS-WITH-NITS`, from `/ship` steps 8+9)
- `items/001-pr-review.md` (`^Verdict: PASS|PASS-WITH-NITS`, from `/code-review`)

Grill verdict is absence-OK in spec mode (PROGRESS shows ⏭️).

## Additional completion requirements (from the user's invocation, beyond standard autodev)

- Update `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` to accurately reflect the new lane, and visually inspect the rendered HTML.
- Execute `npm run eval:sibling-retrieval` and confirm every gate passes with the legacy baseline reported.
- Run full `npm test` + relevant Bash tests. Live Confluence smoke test only if credentials are available; the offline benchmark stays deterministic and network-independent.
