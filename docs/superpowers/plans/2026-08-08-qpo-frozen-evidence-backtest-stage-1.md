# QPO Frozen-Evidence Golden Backtest — Stage 1 SDD Execution Plan

**Status:** Approved on 2026-08-08 for execution in a fresh session.

**Parent plan:** `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`

**Execution boundary:** This adapter makes the approved Stage 1 text consumable by `superpowers:subagent-driven-development` and its `task-brief` script. It authorizes Task 1 only. Stop after Stage 1 is reviewed and closed; do not begin frozen-evidence implementation, evidence preparation, or benchmark execution.

## Global Constraints

- TDD is mandatory: begin each behavior change with the focused failing test named below, then make the smallest implementation pass.
- Work on `codex/golden-backtest-handoff-s1`, forked from `codex/golden-backtest-handoff`; never implement on `main`, `master`, or `m2021`.
- Do not change the global model converter mapping. Change only the three approved role declarations and their generated mirrors.
- Use `gpt-5.6-terra` with low reasoning for the mechanical implementer and `gpt-5.6-terra` with medium reasoning for task review. Use `gpt-5.6-sol` with high reasoning only for the final whole-stage review.
- Use the SDD plan workspace, ledger, task brief, report, review package, and fix loop. The controller coordinates and does not implement.
- Preserve unrelated user changes and do not start Stage 2.

## Task 1 — Model policy and documentation skeleton

**Milestone:** Phase 4a, Phase 4b, and iterative Phase 5 refactoring resolve to Terra medium; review and Phase 6 remain Sol high; generated Codex profiles and a non-executable campaign README describe the approved command surface.

**Branch:** `codex/golden-backtest-handoff-s1`

**Files touched:** `.github/agents/qa-subcategory-drafter.agent.md`, `.github/agents/qa-topcategory-drafter.agent.md`, `.github/agents/qa-refactor.agent.md`, their `.claude/agents/` mirrors, their generated `.codex/agents/*.toml`, `lib/run-trace/tests/agentRegistry.test.mjs`, `lib/tests/codexAgentDefinitions.test.mjs`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, and `docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md`.

**Interfaces:** `opus -> gpt-5.6-sol/high` and `sonnet -> gpt-5.6-terra/medium` remain owned by `lib/codex-agents/converter.mjs`; this task changes role declarations, not the global mapping.

- [ ] Change `agentRegistry.test.mjs` expectations so `qa-subcategory-drafter`, `qa-topcategory-drafter`, and `qa-refactor` require `sonnet`, while `qa-reviewer` and `qa-quality-refactor` require `opus`.
- [ ] Run `npx vitest run lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs` and confirm it fails on the three stale role declarations.
- [ ] Change the three `.github` declarations to `model: sonnet`, mirror the same bytes under `.claude`, then run `node scripts/generate-codex-agents.mjs`.
- [ ] Add a README skeleton naming only `prepare`, `verify`, `run`, `resume`, `evaluate`, and `report`, mark every command `not implemented until Stage 3`, and document the three-case cohort, two lanes, stop points, and default-off sibling constraint.
- [ ] Run the focused tests and `node scripts/generate-codex-agents.mjs --check`; both must pass.
- [ ] Run `npm test`; the repository gate must pass before committing.
- [ ] Commit only the named Stage 1 files with `git add .github/agents/qa-subcategory-drafter.agent.md .github/agents/qa-topcategory-drafter.agent.md .github/agents/qa-refactor.agent.md .claude/agents/qa-subcategory-drafter.agent.md .claude/agents/qa-topcategory-drafter.agent.md .claude/agents/qa-refactor.agent.md .codex/agents/qa-subcategory-drafter.toml .codex/agents/qa-topcategory-drafter.toml .codex/agents/qa-refactor.toml lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md && git commit -m "chore(qpo): align backtest model policy"`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Role routing | `npx vitest run lib/run-trace/tests/agentRegistry.test.mjs lib/tests/codexAgentDefinitions.test.mjs` | Exit 0; three Terra roles and two Sol roles match |
| A2 | Generated profiles | `node scripts/generate-codex-agents.mjs --check` | Exit 0 with no stale profile |
| A3 | Scope hygiene | `git diff --check` | Exit 0 |
| A4 | Repository gate | `npm test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Role matrix and command skeleton | Open the three source role files and plan-quality README | 4a/4b/refactor say `sonnet`; reviewer/quality remain `opus`; README claims no executable harness yet | `docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Terra/Sol matrix is exact and mirrored | A1, A2, E1 |
| README describes but does not overclaim the harness | E1 |

**Stop:** Close the stage with `stage-done`, merge the Stage 1 PR into `codex/golden-backtest-handoff`, refresh the parent handoff, and end the session before Stage 2.
