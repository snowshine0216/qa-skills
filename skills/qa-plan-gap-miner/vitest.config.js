import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // Mirrors the root config — and must, exactly. Root's `exclude` does not
    // exclude this skill, so these same test files are collected by BOTH the root
    // run and `npm test --prefix skills/qa-plan-gap-miner`. A setup file present in
    // one and absent from the other means the two commands silently exercise
    // different behaviour while both report green.
    // dispatch-credentials was the one genuine divergence (#374 I5): it primes the
    // placeholder browser credentials that stand in for run.sh's env exports, and
    // this skill spawns the orchestrator's runPhase in subprocesses that inherit
    // exactly that env. It only fills vars that are unset, so a test needing real
    // values still sets its own.
    // npm-prefix-isolation drops npm_config_prefix, which `npm test --prefix`
    // exports and nvm refuses to load under: without it every subprocess test
    // that spawns an nvm-sourcing run.sh exits 11 instead of its real status,
    // so `npm test --prefix skills/qa-plan-gap-miner` failed while a run from
    // this directory passed. Root and qa-plan-orchestrator already load it.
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
    // kills. This skill spawns scripts/run.sh in subprocesses across ~24 test
    // files, the same saturation risk as root and qa-plan-orchestrator. Vitest 4
    // replaced the legacy per-pool thread knob with this top-level setting
    // (#374): the old shape ran under the flaky worker-RPC failure
    // `[vitest-worker]: Timeout calling "onTaskUpdate"`.
    maxWorkers: 6,
    // `allowOnly` defaults to !isCI and this repo has no CI, so every run is a
    // "local" run: a stray `it.only` would narrow the suite to one test and still
    // exit 0. Pinned false in all three configs so a partial suite cannot pass.
    allowOnly: false,
  },
})
