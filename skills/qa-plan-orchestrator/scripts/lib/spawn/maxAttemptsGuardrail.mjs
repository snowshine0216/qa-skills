// Per-phase max-attempts guardrail primitives — the error type, the ceiling
// parser, and the cached-output-resume detector runSpawnPhase's guardrail
// and repairPoisonedCacheOnError both depend on. Split out of
// spawn/runSpawnPhase.mjs (batch-8, spawn/CLI domain seam) purely to keep
// that module under the 200-line limit once the signal-catching
// repairPoisonedCacheOnError landed there; no behavior change.
import { readFile } from 'node:fs/promises'
import { resolvePhaseSpawnOutputFiles } from '../promptDrafting/phasePaths.mjs'
import { resolveNextReviewRound } from '../reviewLoop/reviewRoundPaths.mjs'
import { hasPendingRefactorRepair } from '../reviewLoop/refactorRepairPaths.mjs'

export class OrchestratorMaxAttemptsError extends Error {
  constructor(phaseId, ceiling, featureId) {
    super(
      `Phase ${phaseId} exceeded max attempts (${ceiling}). ` +
      'This usually means the resume loop has diverged. ' +
      `See output/qa-plan-orchestrator/${featureId ?? '<featureId>'}/problems_log.md and ` +
      'task.json round counters before retrying.'
    )
    this.name = 'OrchestratorMaxAttemptsError'
    this.phaseId = phaseId
    this.ceiling = ceiling
    this.featureId = featureId
  }
}

// Pure: parse the max-attempts ceiling from env. Default 5; 0 disables the guard;
// empty/invalid falls back to the default.
export function resolveMaxAttemptsCeiling(env = process.env) {
  const raw = env.FQPO_PHASE_MAX_ATTEMPTS
  const parsed = raw !== undefined && String(raw).trim() !== ''
    ? parseInt(String(raw).trim(), 10)
    : NaN
  return Number.isFinite(parsed) ? parsed : 5
}

// I/O: true when this entry is a resume that will short-circuit on already-cached
// agent output (runSingleAgent/runSourceFamilyAgents return the cached content
// without re-spawning). Such entries re-run only for post-validation and must not
// consume a guardrail attempt.
export async function isCachedOutputResume(phaseId, featureId, runDir, task = {}) {
  const round = phaseId === 'phase5a' || phaseId === 'phase5b'
    ? await resolveNextReviewRound({ phaseId, runDir, task })
    : null
  if (round && await hasPendingRefactorRepair({ phaseId, runDir, round })) return true
  const outputFiles = resolvePhaseSpawnOutputFiles(
    phaseId,
    featureId,
    runDir,
    task,
    { round }
  )
  if (outputFiles.length === 0) return false
  for (const outputFile of outputFiles) {
    let content
    try {
      content = await readFile(outputFile, 'utf8')
    } catch {
      return false
    }
    if (content.trim().length === 0) return false
  }
  return true
}
