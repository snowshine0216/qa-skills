import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: [
      '**/node_modules/**',
      '.agents/skills/**',
      '.claude/skills/**',
      '.claude/worktrees/**',
      '.worktrees/**',
      '.github/**',
      'output/**',
      // The signed legacy adapter binds the retired ~/.qa-skills gate root and
      // is kept only for historical review. Relocated StageTrust coverage under
      // scripts/test/stageTrust/ is its active successor.
      'skills/customer-defect-triage/scripts/test/stage-promotion.test.mjs',
      // Executed only by Playwright's runner. Vitest importing this file makes
      // Playwright reject test.use() before either runner can collect a test.
      '**/*.browser.test.mjs',
      'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
      'skills/customer-defect-triage/scripts/test/browser/T4-stateful.spec.mjs',
      'skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs',
      'skills/customer-defect-trends/scripts/test/browser/release-switch-race.spec.mjs',
      '**/scripts/test/browser/recovery/*.spec.mjs',
      // WDIO spec/PO fixtures for TEST_SPAWN_OUTPUT_MODE=materialize; not vitest tests.
      'skills/qa-wdio-author/scripts/test/author/fixtures/materialize/**',
      // SNAPSHOT checkout stubs for analyze (WDIO *.spec.js, not vitest).
      'skills/qa-wdio-author/scripts/test/analyze/fixtures/**',
    ],
    // Points every suite's parity map at a temp shard dir unless it sets one
    // itself — the committed shards are never a test's write target. Also
    // defaults the capability-fetch lane OFF (Task 4: it is ON by default in
    // production) for every suite that inherits process.env, unless it opts
    // back in itself — see capability-fetch-isolation.mjs. dispatch-credentials
    // primes the credential env the dispatch lane expects.
    // npm-prefix-isolation drops npm_config_prefix, which `npm test --prefix`
    // exports and nvm refuses to load under — without it, every subprocess test
    // that spawns an nvm-sourcing run.sh exits 11 under that invocation only.
    setupFiles: [
      './test-setup/parity-map-isolation.mjs',
      './test-setup/capability-fetch-isolation.mjs',
      './test-setup/dispatch-credentials.mjs',
      './test-setup/npm-prefix-isolation.mjs',
    ],
    // 35000 = one standard spawn (MAX_ATTEMPTS x 15000) plus the 5000ms of setup
    // headroom lib/spawnBudget/rule.mjs requires. At 30000 a test making a single
    // bounded spawn sat EXACTLY at its budget with nothing left for its own
    // fixture writes — 150 tests were in that state, and two of them failed at
    // 30006ms under 6x load. lib/tests/spawn-timeout-budget.test.mjs pins this
    // number against DEFAULT_TEST_TIMEOUT_MS so the two cannot drift.
    testTimeout: 35000,
    hookTimeout: 30000,
    // The aggregate default suite includes 19 knowledge-dashboard and 8
    // Filesystem-heavy dashboard validation retains a 35s timeout even at two
    // workers. The aggregate root suite must run serially; skill-local runs
    // retain their own six-worker caps.
    maxWorkers: 1,
    // `allowOnly` defaults to !isCI and this repo has no CI, so every run is a
    // "local" run: a stray `it.only` would narrow the suite to one test and still
    // exit 0. Pinned false in all three configs so a partial suite cannot pass.
    allowOnly: false,
  }
})
