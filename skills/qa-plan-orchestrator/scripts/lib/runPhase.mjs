#!/usr/bin/env node
import { resolveDefaultRunDir } from './workflowState/runStateIO.mjs'
import { OrchestratorSpawnSignal } from './spawnAgents.mjs'
import { dispatchPhase } from './cli/phaseDispatch.mjs'
import { closeOpenPhaseCost } from './cost/closeOpenPhaseCost.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'

// runPhase.mjs is the operator-facing CLI entrypoint (run.sh:170 and the
// ratchet's CENTRAL_ENTRYPOINTS both hardcode this path — the file itself
// must stay). Through batches 1-8 it also doubled as the pre-decomposition
// monolith's re-export facade: every name a consumer might still import from
// here was re-exported from wherever it had actually landed. Batch 9 removed
// that facade block — every former consumer now imports each name from its
// own physical home directly (see the batch-9 report for the full sweep).
// What remains below is genuinely all runPhaseCli needs: resolve the run
// dir, dispatch the phase, close an open cost attempt after success (direct
// recovery skips run.sh's close), and translate a couple of well-known throws
// into exit codes.
//
// runPhaseCli's dispatch table (the phase-id -> handler if/else chain, the
// phase7 wiki-injection follow-up, handleWikiInjectionResult, and runPhase2)
// moved to cli/phaseDispatch.mjs (batch-8, spawn/CLI domain seam) — see that
// file's header comment for why runPhaseCli itself, and its outer catch
// (the OTHER `instanceof OrchestratorSpawnSignal` check), stay resident
// here instead of moving too. Throws from dispatchPhase (including a fresh
// OrchestratorSpawnSignal) propagate straight through this try, unmodified.
export async function runPhaseCli(argv = process.argv.slice(2)) {
  const [phaseId, featureId, maybeRunDir, maybeFlag] = argv
  const dryRun = maybeFlag === '--dry-run' || maybeRunDir === '--dry-run'
  const runDir = (!maybeRunDir || maybeRunDir === '--dry-run')
    ? (featureId ? resolveDefaultRunDir(featureId) : '')
    : maybeRunDir

  if (!phaseId || !featureId) {
    console.error('Usage: runPhase.mjs <phase-id> <feature-id> [run-dir] [--dry-run]')
    process.exit(1)
  }

  if (process.env.EVAL_FIXTURES_DIR) {
    process.stderr.write(`[EVAL MODE] Running ${phaseId} against fixtures from ${process.env.EVAL_FIXTURES_DIR}\n`)
  }

  try {
    await dispatchPhase(phaseId, featureId, runDir, dryRun)
    await closeOpenPhaseCost({ runDir, phaseId })
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${error.manifestPath}\n`)
      process.exit(0)
    }
    console.error(error.message)
    process.exit(Number.isFinite(error.code) ? error.code : 1)
  }
}

if (isMainModule(import.meta.url)) {
  runPhaseCli()
}
