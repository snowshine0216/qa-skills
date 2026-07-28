// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/pipeline/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--objects-to-create <path>] [--scenario-timeout <min>] [--scenario-filter <ids>]
//
// Envs flow via `QA_BROWSER_ENVS_JSON` (written by envParserCli.mjs); this script does
// not accept `--env-url` or `--user` directly (removed in the multi-env refactor).
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { basename } from 'node:path'
import {
  loadState, defaultTask, defaultRun,
  updateStageStatus,
  beginStage, finishStage,
} from '../run-context/workflowState.mjs'
import { isDebugMode } from '../run-context/debugLog.mjs'
import { objectContainerDir } from '../unit-commit/unitContainer.mjs'
import { runProfileCollection } from '../environment/profileCollectionStage.mjs'
import { main } from './stageDispatch.mjs'
import { runReview } from '../review/reviewStage.mjs'
// Re-exported (not just imported) because runReview used to be declared directly in
// this file with its own `export` keyword — reviewExhaustionCleanup.test.mjs and
// review/reviewExhaustion.test.mjs both resolve it off runStage.mjs's own module
// namespace, and Slice 3 (see docs/2026-07-27-qa-browser-test-runstage-decomposition/)
// relocated the declaration without changing either call site.
export { runReview }

import { realpathSync } from 'node:fs'

// Resolve symlinks so the main guard works when invoked via a symlinked path.
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()

if (import.meta.url === `file://${_realArgv1}`) {
  // Handle 'run-stage profile_collection' subcommand for subprocess testing
  if (process.argv[2] === 'run-stage' && process.argv[3] === 'profile_collection') {
    const argv = process.argv.slice(4)
    const runDirIdx = argv.indexOf('--run-dir')
    const registryIdx = argv.indexOf('--registry')
    const runDir = runDirIdx !== -1 ? argv[runDirIdx + 1] : null
    const registryPath = registryIdx !== -1 ? argv[registryIdx + 1] : null
    if (!runDir) { console.error('--run-dir required'); process.exit(1) }
    ;(async () => {
      try {
        const state = await loadState(runDir, { runId: 'smoke', qaPlanPath: '', envs: null })
        await runProfileCollection(state, {
          runDir,
          registryPath,
          cliDefault: null,
          flagOverrides: {},
          runtimeProfiles: {},
          supportingOverrides: {},
        })
      } catch (err) {
        if (err?.type === 'SpawnSignal') {
          console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
          process.exit(0)
        }
        console.error(err.message)
        process.exit(1)
      }
    })()
  } else {
    main().catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
  }
}
