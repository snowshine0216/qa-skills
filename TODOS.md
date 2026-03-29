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

### Mock LLM server for vision pipeline integration tests

**What:** Build a lightweight HTTP server that mimics Anthropic/OpenAI vision API responses for deterministic testing of the analyze pipeline end-to-end.

**Why:** The vision pipeline (`analyze-image.mjs` → `callBridgeVision`) uses dependency injection for unit tests, but there's no integration test that exercises the full `analyze.mjs` orchestrator with real HTTP calls. A mock server returning canned classifications would catch wiring bugs between modules.

**Effort:** M
**Priority:** P2
**Depends on:** None

## Completed

### Non-zero exit code when jobs are failing

**What:** Added `--fail-on-failures` flag that exits non-zero when `summary.failing > 0`.

**Done in:** `claude/exciting-rhodes` branch — `jenkins.mjs` parseArgs + jobs command handler.
