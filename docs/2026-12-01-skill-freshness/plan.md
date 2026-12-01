# Plan: Skill freshness and knowledge contribution

Source: `docs/2026-12-01-skill-freshness/SPEC.md`. Branch: `feat/skill-freshness`.
Each task: RED test → GREEN → refactor → commit. Order is dependency order.

| # | Task | Acceptance | Verification |
|---|---|---|---|
| 1 | Commit-based `bin/qa-skills-update-check` (ls-remote vs HEAD, ahead-safe, cache only when up to date, `UPDATE_CHECK_FAILED`) | AC 1–3 | `npx vitest run bin/qa-skills-update-check.test.mjs` with a temp upstream git repo |
| 2 | `bin/qa-skills-knowledge-check` | AC 5 | new `bin/qa-skills-knowledge-check.test.mjs` (temp repo, dirty/clean/ignored-only) |
| 3 | `bin/qa-skills-hook` + the three runtime configs + `setup` merge into user-level Claude settings; `qa-skills snooze` | AC 1, 5 in each format | unit tests per format; manual session start in Claude Code, Codex and Copilot, with evidence saved under `tasks/evidence/skill-freshness/` |
| 4 | `MIN_VERSION` file + `lib/freshness/minVersionGate.sh` sourced by all 19 `run.sh` | AC 4 | `bash tests/min-version-gate.sh`; a test that fails if any `skills/*/scripts/run.sh` does not source the gate |
| 5 | `strategy-knowledge contribute` + `config/knowledge-contribute.json` + pre-pull prompt in `qa-skills update` | AC 6 | vitest with a temp repo + fake `gh`; `--dry-run` against the real repo |
| 6 | Remove `skills/qa-skills-upgrade/` and the preamble lines; update the inject script and the linked-skill test | AC 7 | `grep` check + full `npm test` |
| 7 | Docs: ADR for "commit-based prompt, explicit MIN_VERSION", README/CHANGELOG, release note telling the owner when to raise `MIN_VERSION` | — | review |

Checkpoint after Task 3: hooks are confirmed working in all three runtimes before Task 6 removes the old path.

## Status (2026-12-01)

All seven tasks done on `feat/skill-freshness`; review findings fixed in `219f15c09`.

| Check | Result |
|---|---|
| vitest (full) | 24073 passed, 2 failed → budget fix `f65276d53` (targeted rerun green); `lib/credential-store/tests/storeIo.test.mjs` "envPathOf honours QA_SKILLS_MAIN_ROOT" also fails on `main` (`/tmp` vs `/private/tmp`), not this branch |
| bats | 108/108 |
| cleanup-strays | 13/13 |
| bash: min-version-gate, banner, upgrade-flow, link | 18/18, 6/6, 6/6, 18/18 |
| Live sessions | Claude Code and Codex receive the notice (`tasks/evidence/skill-freshness/`); Copilot not verified live (CLI not installed) |
