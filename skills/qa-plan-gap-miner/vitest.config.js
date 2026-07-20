import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    // Mirrors the root config. This skill has no parity-map tests today, but it
    // spawns the orchestrator's runPhase in subprocesses, which inherit this env.
    // npm-prefix-isolation drops npm_config_prefix, which `npm test --prefix`
    // exports and nvm refuses to load under: without it every subprocess test
    // that spawns an nvm-sourcing run.sh exits 11 instead of its real status,
    // so `npm test --prefix skills/qa-plan-gap-miner` failed while a run from
    // this directory passed. Root and qa-plan-orchestrator already load it.
    setupFiles: [
      '../../test-setup/parity-map-isolation.mjs',
      '../../test-setup/capability-fetch-isolation.mjs',
      '../../test-setup/npm-prefix-isolation.mjs',
    ],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Cap workers so bash-heavy tests don't saturate CPUs and cause spawnSync
    // kills. This skill spawns scripts/run.sh in subprocesses across ~24 test
    // files, the same saturation risk as root and qa-plan-orchestrator. Vitest 4
    // replaces the legacy `poolOptions.threads.maxThreads` knob with a top-level
    // `maxWorkers` (#374): the old shape ran under the flaky worker-RPC failure
    // `[vitest-worker]: Timeout calling "onTaskUpdate"`.
    maxWorkers: 6,
  },
})
