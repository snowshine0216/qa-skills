import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '.claude/skills/**', '.claude/worktrees/**', '.github/**'],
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
    testTimeout: 30000,
    hookTimeout: 30000,
    // Cap workers so bash-heavy tests don't saturate CPUs and cause spawnSync
    // kills. Vitest 4 replaced the legacy per-pool thread knob with this
    // top-level setting (#374): the old shape ran under the flaky worker-RPC
    // failure `[vitest-worker]: Timeout calling "onTaskUpdate"`.
    maxWorkers: 6,
    // `allowOnly` defaults to !isCI and this repo has no CI, so every run is a
    // "local" run: a stray `it.only` would narrow the suite to one test and still
    // exit 0. Pinned false in all three configs so a partial suite cannot pass.
    allowOnly: false,
  }
})
