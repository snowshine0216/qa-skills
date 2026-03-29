# TODOS

## spawn-stub / single-defects-analysis

### Integration tests for claude/codex subprocess bridges

**What:** Add integration tests that run `SPAWN_BRIDGE=claude` and `SPAWN_BRIDGE=codex` against a real task.

**Why:** The subprocess paths (`spawnSync('claude', ...)` and `spawnSync('codex', ...)`) are documented as "not unit-testable" but have no test coverage at all. A regression here would only be caught in production.

**Context:** The current test suite mocks `spawnSync` for `detectBridge()` but the `runTask` function's claude/codex branches are untested. An integration test could run in CI only when the relevant CLI is available (skip otherwise via `skipIf(!process.env.CI_HAS_CLAUDE)`).

**Effort:** M
**Priority:** P2
**Depends on:** None

## jenkins skill

### Non-zero exit code when jobs are failing

**What:** Add `--fail-on-failures` flag that exits non-zero when `summary.failing > 0`

**Why:** Would enable CI pipeline consumption (`bash run.sh jobs --view SNOW_JOBS --fail-on-failures || alert`)

**Effort:** S
**Priority:** P3
**Depends on:** None

## Completed
