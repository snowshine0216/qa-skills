import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findOpenAttempt } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { isPhasePast, getNextPhaseRound } from './phaseOrder.mjs'
// One table, both directions. S6's completeness gate needs gate -> phase, this
// module needs phase -> gate, and a second hand-written copy of either would
// drift into a silently unjoinable expectation.
import { PHASE_TO_GATE } from './phasePipeline.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { resolveNextReviewRound } from '../reviewLoop/reviewRoundPaths.mjs'
import { isLegacyReviewSelfLoop, isReviewPhase } from '../reviewLoop/reviewTransition.mjs'
import { LegacyBackedgeMigrationError, migrateLegacyReviewBackedgeFromRunDir } from '../reviewLoop/legacyBackedgeMigration.mjs'

// Item 003 fix round 3 (finding 1): phase4c is round-tracked — omitting it pinned the
// cost-tracker attempt number for phase4c at 1 across every round.
const ROUND_TRACKED = new Set(['phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

export function resolveLifecycleAttempt({ phaseId, task = {}, openAttempt = null, round = null }) {
  if (openAttempt) return Number(openAttempt)
  if (!ROUND_TRACKED.has(phaseId)) return 1
  if (round) return Number(round)
  return getNextPhaseRound(task, phaseId)
}

export function decidePhaseLifecycle({ phaseId, task = {}, openAttempt = null, round = null }) {
  const attempt = resolveLifecycleAttempt({ phaseId, task, openAttempt, round })
  if (openAttempt) return { action: 'resume', attempt }

  const gate = PHASE_TO_GATE[phaseId]
  const transition = task.review_transition
  const typedRerunRequested = transition?.nextPhase === phaseId &&
    ['self_loop', 'revalidate_current'].includes(transition?.action)
  const legacyTarget = String(task.return_to_phase || '').trim().toLowerCase()
  const legacyRerunRequested = isReviewPhase(phaseId)
    ? isLegacyReviewSelfLoop({ phaseId, currentPhase: task.current_phase, phaseGate: gate, returnToPhase: legacyTarget })
    : legacyTarget === phaseId
  const hasTypedReviewTransition = isReviewPhase(phaseId) && transition != null
  const rerunRequested = typedRerunRequested || (!hasTypedReviewTransition && legacyRerunRequested)
  const blockedRetryRequested = task.overall_status === 'blocked' &&
    task.terminal?.status === 'blocked' &&
    String(task.terminal?.phase_id || '').trim().toLowerCase() === phaseId
  // Use >= semantics: skip if gate has been reached OR passed
  const gateReached = gate && (isPhasePast(task.current_phase, gate) || task.current_phase === gate)
  if (gateReached && !rerunRequested && !blockedRetryRequested) {
    return { action: 'skip', attempt }
  }

  return { action: 'open', attempt }
}

async function readJsonFile(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

async function readEvents(runDir) {
  let raw = ''
  try { raw = await readFile(join(runDir, 'cost_events.jsonl'), 'utf8') } catch { return [] }
  return raw.trim().split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export async function decidePhaseLifecycleFromRunDir({ runDir, phaseId }) {
  const task = await readJsonFile(join(runDir, 'task.json'), {})
  const run = await readJsonFile(join(runDir, 'run.json'), {})
  const migration = phaseId === 'phase5a'
    ? await migrateLegacyReviewBackedgeFromRunDir({
      featureId: task.feature_id,
      runDir,
      state: { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run },
    })
    : { applied: false }
  const effectiveTask = migration.applied ? migration.state.task : task
  const events = await readEvents(runDir)
  const round = phaseId === 'phase5a' || phaseId === 'phase5b'
    ? await resolveNextReviewRound({ phaseId, runDir, task: effectiveTask })
    : null
  return decidePhaseLifecycle({
    phaseId,
    task: effectiveTask,
    openAttempt: findOpenAttempt(events, phaseId),
    round,
  })
}

/**
 * The attempt a trace record must carry. Typed legacy-migration integrity
 * failures propagate; other read failures fall back to 1.
 *
 * dispatchPhase is handed no round. run.sh resolves one through this module and
 * writes the cost-tracker OPEN hook BEFORE invoking node, so by the time a phase
 * runs, findOpenAttempt above sees exactly the round bash used — the derivation
 * is shared, not duplicated. Inventing a counter here instead would let a trace
 * stage key and a cost_events.jsonl stage key disagree, and the S6 completeness
 * gate cross-checks one against the other.
 */
export async function resolveTraceAttempt(runDir, phaseId) {
  try {
    const { attempt } = await decidePhaseLifecycleFromRunDir({ runDir, phaseId })
    const value = Number(attempt)
    return Number.isFinite(value) && value > 0 ? value : 1
  } catch (error) {
    if (error instanceof LegacyBackedgeMigrationError) throw error
    return 1
  }
}

async function main(argv = process.argv.slice(2)) {
  const [runDir, phaseId] = argv
  if (!runDir || !phaseId) {
    console.error('Usage: phaseLifecycle.mjs <run-dir> <phase-id>')
    process.exit(1)
  }
  const decision = await decidePhaseLifecycleFromRunDir({ runDir, phaseId })
  process.stdout.write(JSON.stringify(decision))
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
