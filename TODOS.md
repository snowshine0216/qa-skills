# TODOS

## spawn-stub / single-defects-analysis

### CI guardrail: fail on SPAWN_BRIDGE=stub in non-test contexts

**What:** Add a lint/CI check that fails if `SPAWN_BRIDGE=stub` appears in orchestrate.sh, SKILL.md, or other production-path files (excluding lib/spawn-bridge.mjs which retains it intentionally).

**Why:** After the stub cleanup PR, future developers could re-introduce stub accidentally. The CLAUDE.md rule documents intent but doesn't enforce it. A grep-based pre-commit hook or CI step would catch regressions.

**Effort:** S
**Priority:** P2
**Depends on:** ~~Stub cleanup PR merged~~ unblocked (api/copilot bridges removed in v0.3.4)

### Integration tests for claude/codex subprocess bridges

**What:** Add integration tests that run `SPAWN_BRIDGE=claude` and `SPAWN_BRIDGE=codex` against a real task.

**Why:** The subprocess paths (`spawnSync('claude', ...)` and `spawnSync('codex', ...)`) are documented as "not unit-testable" but have no test coverage at all. A regression here would only be caught in production.

**Context:** The current test suite mocks `spawnSync` for `detectBridge()` but the `runTask` function's claude/codex branches are untested. An integration test could run in CI only when the relevant CLI is available (skip otherwise via `skipIf(!process.env.CI_HAS_CLAUDE)`).

**Effort:** M
**Priority:** P2
**Depends on:** None

## orchestrator loop (multi-skill)

### Bash integration tests for orchestrator paths

**What:** Add bash integration tests covering: `phase3_generate_rcas.sh --post`, `rca-orchestrator/run.sh` SPAWN_MANIFEST detection, `qa-summary/orchestrate.sh` SPAWN_BRIDGE branch.

**Why:** The orchestrator paths in bash scripts (phase3 --post handler, SPAWN_MANIFEST detection) have no test coverage. A regression would only surface when Claude tries to use orchestrator mode. Unit testing bash requires infrastructure not currently in the project.

**Effort:** M
**Priority:** P2
**Depends on:** bash testing infrastructure (vitest equivalent for shell)

### Automate .github/skills/ sync

**What:** Add a Makefile target or script that diffs `skills/` vs `.github/skills/` and copies diverged files.

**Why:** Currently the two directories are manually kept in sync. Drift will accumulate over time.

**Effort:** S
**Priority:** P3
**Depends on:** None

## jenkins skill

### Integration test for analyze.mjs manifest spawn flow

**What:** Add an integration test that exercises `analyze.mjs` → `buildImagePairRequest` → `runFromManifest` with `TEST_SPAWN_OUTPUT_MODE=materialize` to verify the full image analysis pipeline end-to-end without real LLM calls.

**Why:** The manifest-based spawn refactor (v0.3.4) removed `callBridgeVision`. A wiring regression in the analyze → image pair → runFromManifest flow would only surface in production. A `materialize`-mode test would be fast and deterministic.

**Effort:** M
**Priority:** P2
**Depends on:** None

## setup wizard / credentials

### Validate LLM API key in doctor

**What:** Add LLM validation to `qa-skills doctor` — make a lightweight test call to the configured `LLM_BASE_URL` with the `LLM_API_KEY` and report pass/fail.

**Why:** `qa-skills setup` runs doctor at the end, but doctor doesn't validate LLM or Jenkins tokens. Users get a false "all clear" when their LLM key is wrong.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Org-specific .env.example defaults

**What:** Pre-fill `.env.example` with org-specific values (e.g. real Jira base URL, real Jenkins CI label) so `qa-skills setup` shows fewer prompts for new team members.

**Why:** The wizard skips vars that already have real-looking values. If `.env.example` ships with real org defaults, the first-run wizard becomes even lighter.

**Effort:** S
**Priority:** P3
**Depends on:** None

### Automated SIGINT cleanup test

**What:** Add a test using `expect` or `pexpect` that sends SIGINT during `read -rs` and verifies terminal echo is restored.

**Why:** The `stty echo` SIGINT trap is untested. A regression would leave the user's terminal silently broken.

**Effort:** M
**Priority:** P3
**Depends on:** bash testing infrastructure with expect/pexpect support

## Completed

### Add --feature-family CLI flag to run.sh

**What:** Add `--feature-family <key>` flag to `run.sh` and wire it into `task.feature_family` in
`runPhase0()` before `resolveKnowledgePackForTask` runs. Also add `benchmarks/qa-plan-v2/cases.json`
to auto-resolve known feature IDs without the flag.

**Why:** Knowledge pack resolution falls back to `general` (which doesn't exist) when
`task.feature_family` is null and no `cases.json` maps the feature ID. The `report-editor`
pack exists at `knowledge-packs/report-editor/` but is never selected. BCIN-7289 silently
runs in null-pack mode.

**Root cause:** `knowledgePackResolver.mjs:resolveKnowledgePackKey()` — no path to
`report-editor` without an explicit family or cases.json entry. `benchmarks/qa-plan-v2/` dir
didn't exist so `loadQaPlanCases()` returned `[]`.

**Done in:** `claude/friendly-liskov` — `run.sh`, `runPhase.mjs`, `benchmarks/qa-plan-v2/cases.json`, `SKILL.md`
**Completed:** v0.2.19 (2026-03-29)

### Add unit tests for knowledgePackResolver.mjs

**What:** Added `scripts/test/knowledgePackResolver.test.mjs` — 12 tests covering featureFamily
resolution, cases.json lookup, default_general fallback, normalization, guard condition, and real BCIN-7289 mapping.

**Done in:** `claude/friendly-liskov` — `scripts/test/knowledgePackResolver.test.mjs`
**Completed:** v0.2.19 (2026-03-29)

### Non-zero exit code when jobs are failing

**What:** Added `--fail-on-failures` flag that exits non-zero when `summary.failing > 0`.

**Done in:** `claude/exciting-rhodes` branch — `jenkins.mjs` parseArgs + jobs command handler.
