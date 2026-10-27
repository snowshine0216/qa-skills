import { defineConfig } from 'vitest/config'

// Must stay equivalent to the root vitest.config.js. The two supported
// invocations — `npm test --prefix "$REPO_ROOT/skills/qa-plan-orchestrator"`
// from the repository root, and plain `npm test` from this directory — have to
// exercise the same QPO behaviour, so anything that changes what a suite SEES
// (setup files, timeouts, worker caps) belongs in both files.
//
// The Vitest MAJOR is aligned with the root package deliberately: this package DOES
// install its own node_modules (including its own vitest), so a standalone run resolves
// THIS package's installed binary, not the root's. Declaring a different major here made
// the manifest describe a version that never actually ran, which is why the parity test
// reads each sub-package's own installed vitest version when present, rather than
// assuming the root's (drift-remediation plan §3.3; issue #374).
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // parity-map-isolation: without this, a run started from this directory
    // resolves the parity map to the COMMITTED shards and phase-2.5 subprocess
    // tests write real shards over operator decisions. Guarded by
    // parityMapIsolation.test.mjs.
    // capability-fetch-isolation: mirrors the same guard for Task 4's
    // default-on capability-fetch lane (subprocess/process.env inheritance).
    // dispatch-credentials: primes the credential env the dispatch lane
    // expects, so a standalone run does not diverge from the root run.
    // npm-prefix-isolation: drops npm_config_prefix, which `npm test --prefix`
    // exports and nvm refuses to load under — without it, every subprocess test
    // that spawns an nvm-sourcing run.sh exits 11 under that invocation only.
    setupFiles: [
      '../../test-setup/qbt-environment-isolation.mjs',
      '../../test-setup/parity-map-isolation.mjs',
      '../../test-setup/capability-fetch-isolation.mjs',
      '../../test-setup/dispatch-credentials.mjs',
      '../../test-setup/npm-prefix-isolation.mjs',
    ],
    // 35000 = one standard spawn (MAX_ATTEMPTS x 15000) plus the 5000ms of setup
    // headroom lib/spawnBudget/rule.mjs requires. At 30000 a test making a single
    // bounded spawn sat EXACTLY at its budget with nothing left for its own
    // fixture writes — 150 tests were in that state, and two of them failed at
    // 30006ms under 6x load. lib/tests/spawn-timeout-budget.test.mjs pins this
    // number against DEFAULT_TEST_TIMEOUT_MS so the two cannot drift.
    testTimeout: 35000,
    hookTimeout: 30000,
    // Cap workers so bash-heavy tests don't saturate CPUs and cause spawnSync
    // kills (a saturated run reports spawnSync status === null, which reads as
    // a spurious assertion failure). Mirrors the root config. Vitest 4 replaced
    // the legacy per-pool thread knob with this top-level setting (#374).
    maxWorkers: 6,
    // `allowOnly` defaults to !isCI and this repo has no CI, so every run is a
    // "local" run: a stray `it.only` would narrow the suite to one test and still
    // exit 0. Pinned false in all three configs so a partial suite cannot pass.
    allowOnly: false,
  },
})
