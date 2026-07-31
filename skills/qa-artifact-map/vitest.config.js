import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // Mirrors the root config — and must, exactly. Root's `exclude` does not
    // exclude this skill, so these same test files are collected by BOTH the root
    // run and `npm test --prefix skills/qa-artifact-map`. A setup file present in
    // one and absent from the other means the two commands silently exercise
    // different behaviour while both report green (see
    // skills/qa-plan-gap-miner/vitest.config.js's identical comment for the
    // originating incident, #374 I5).
    // npm-prefix-isolation drops npm_config_prefix, which `npm test --prefix`
    // exports and nvm refuses to load under: without it every subprocess test
    // that spawns an nvm-sourcing run.sh exits 11 instead of its real status.
    setupFiles: [
      '../../test-setup/parity-map-isolation.mjs',
      '../../test-setup/capability-fetch-isolation.mjs',
      '../../test-setup/dispatch-credentials.mjs',
      '../../test-setup/npm-prefix-isolation.mjs',
    ],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Cap workers so bash-heavy subprocess tests (run.sh spawned repeatedly
    // across the e2e + dispatch suites) don't saturate CPUs and cause
    // spawnSync kills — same rationale as qa-plan-gap-miner/qa-plan-orchestrator.
    maxWorkers: 6,
    // `allowOnly` defaults to !isCI and this repo has no CI, so every run is a
    // "local" run: a stray `it.only` would narrow the suite to one test and still
    // exit 0. Pinned false so a partial suite cannot pass.
    allowOnly: false,
  },
})
