# MASTER-PLAN — qa-browser-test Plan C

**Mode:** spec
**Project type:** non-web  → post-ship verifier is **`/verify`** (NOT `/qa`). This is a Node ESM CLI/skill repo.
**PR shape:** A (per-item PRs; no `--rollup` in the invocation)
**Feature branch:** `autodev/qa-browser-sessions-scheduler-feature` (synthesized off `main`; Plans A+B already on main)
**Item order:** 001 only (N=1)

## Per-mode skill skips (spec mode)

| Phase | Skill | This run |
|-------|-------|----------|
| spec | `superpowers:brainstorming` | **SKIPPED** ⏭️ — user authored the spec (R4 design + handoff). Copied verbatim-synthesis to `items/001-spec.md`. |
| grill | `grill-with-docs` | **SKIPPED** ⏭️ — design already grilled through R4 (4 adversarial rounds) + real-data verification. Orchestrator must NOT auto-invoke. |
| plan | `superpowers:writing-plans` | **RUNS** — Opus subagent (ENTRY). Reads `items/001-spec.md`. |
| impl | `superpowers:subagent-driven-development` | RUNS — Sonnet. |
| drift | in-prompt | RUNS — Sonnet. Must PASS before ship. |
| ship | `/ship` | RUNS — opens PR into feature branch; review captured inline. |
| verify | `/verify` | RUNS (non-web XOR; NOT `/qa`). |
| pr-review | `/code-review` | RUNS on the open PR. |
| fix | triage | RUNS if any post-ship verdict FAILs. |
| merge | gh pr merge --squash | RUNS — pre-merge gate. Feature branch is non-protected. |

## Workflow rules

- One PR for item 001: sub-branch `claude/qa-browser-sessions-scheduler-001` → feature branch.
- Loop exit (item 001) requires ALL THREE post-ship verdicts PASS/PASS-WITH-NITS: `verify` + `review` (inline
  from /ship) + `pr-review`.
- Grill verdict is **absence-OK** in spec mode (PROGRESS shows ⏭️).
- **Final PR** (feature → main) is opened but NOT merged into `main` (protected) — no explicit opt-in this turn.
  URL written to `final-pr.md` at close-out.
- Plan C is large (live adapter + 5 nits/2 amendments + scheduler + preflight + executor wiring). The plan author
  should decompose into atomic TDD tasks; the impl runs them via subagent-driven-development.
