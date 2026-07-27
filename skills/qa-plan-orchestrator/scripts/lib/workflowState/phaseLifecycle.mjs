import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findOpenAttempt } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { isPhasePast, getNextPhaseRound } from './phaseOrder.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

const PHASE_TO_GATE = {
  phase0: 'phase_0_runtime_setup',
  phase0_5: 'phase_0_5_ux_preflight',
  phase1: 'phase_1_evidence_gathering',
  phase2: 'phase_2_artifact_index',
  phase2_5: 'phase_2_5_coverage_spine',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4c: 'phase_4c_compress',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
  phase7: 'phase_7_finalization',
}

// Item 003 fix round 3 (finding 1): phase4c is round-tracked — omitting it pinned the
// cost-tracker attempt number for phase4c at 1 across every round.
const ROUND_TRACKED = new Set(['phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

export function resolveLifecycleAttempt({ phaseId, task = {}, openAttempt = null }) {
  if (openAttempt) return Number(openAttempt)
  if (!ROUND_TRACKED.has(phaseId)) return 1
  return getNextPhaseRound(task, phaseId)
}

export function decidePhaseLifecycle({ phaseId, task = {}, openAttempt = null }) {
  const attempt = resolveLifecycleAttempt({ phaseId, task, openAttempt })
  if (openAttempt) return { action: 'resume', attempt }

  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === phaseId
  // Use >= semantics: skip if gate has been reached OR passed
  const gateReached = gate && (isPhasePast(task.current_phase, gate) || task.current_phase === gate)
  if (gateReached && !rerunRequested) {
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
  const events = await readEvents(runDir)
  return decidePhaseLifecycle({
    phaseId,
    task,
    openAttempt: findOpenAttempt(events, phaseId),
  })
}

/**
 * The attempt a trace record must carry, and never throws.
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
  } catch {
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
