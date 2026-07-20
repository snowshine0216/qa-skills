// Shared helpers for strategy-knowledge subprocess tests.

// Pure: the child env for a hermetic run.sh spawn.
//
// M3 (#374): the original inline version spread caller overrides AFTER `HOME`, so
// `run(args, { HOME: x })` silently defeated the isolation the empty TEST_HOME exists to
// provide — the spawn would source the developer's real NVM installation, which is the
// seconds-per-call cost that pushed the two-call idempotency test past its own budget.
// HOME is applied LAST here, so isolation is not a default a caller can opt out of.
// npm_config_prefix is dropped for the same non-negotiable reason: vitest sets it and nvm
// refuses to load under it, so a caller re-adding it would exit every spawn 11.
export function hermeticEnv(baseEnv, testHome, overrides = {}) {
  const childEnv = { ...baseEnv, ...overrides, HOME: testHome }
  delete childEnv.npm_config_prefix
  return childEnv
}
