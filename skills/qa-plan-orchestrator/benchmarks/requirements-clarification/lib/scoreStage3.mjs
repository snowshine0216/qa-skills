import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { emitClarificationRound } from '../../../scripts/lib/clarification/emitRound.mjs'
import { runClarificationGate } from '../../../scripts/lib/clarification/gate.mjs'
import { reopenClarificationQuestions } from '../../../scripts/lib/clarification/reask.mjs'
import { ingestJsonPath, ingestProvenancePath } from '../../../scripts/lib/clarification/roundPaths.mjs'
import { clarificationRunsBeforeDispositions } from '../../../scripts/lib/refine/assembleRefinedPlan.mjs'
import {
  PHASE_ORDER_COMPREHENSIVE,
  PHASE_ORDER_SIMPLIFIED,
} from '../../../scripts/lib/workflowState/phaseOrder.mjs'

const ASSEMBLE_SRC = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../scripts/lib/refine/assembleRefinedPlan.mjs',
)

function immediatelyAfterSpine(order) {
  const index = order.indexOf('phase_2_5_coverage_spine')
  return index >= 0 && order[index + 1] === 'phase_clarification'
}

export function scorePhaseOrderFamily() {
  return {
    phase_clarification_after_spine:
      immediatelyAfterSpine(PHASE_ORDER_COMPREHENSIVE)
      && immediatelyAfterSpine(PHASE_ORDER_SIMPLIFIED),
    gate_before_dispositions: clarificationRunsBeforeDispositions(readFileSync(ASSEMBLE_SRC, 'utf8')),
    publication_artifacts: [],
  }
}

export async function scoreRecaptureFail(packet) {
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-recapture-eval-'))
  try {
    const emitted = await emitClarificationRound({ runDir, packet })
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'marker.txt'), 'previous')
    try {
      await runClarificationGate({
        featureId: packet.feature_id,
        runDir,
        recapture: async () => {
          writeFileSync(join(runDir, 'context', 'marker.txt'), 'mutated')
          throw new Error('recapture failed')
        },
        proposals: [],
      })
    } catch (error) {
      if (!String(error.message || '').includes('recapture failed')) throw error
    }
    const ingestAttempted = existsSync(ingestJsonPath(runDir, emitted.packet_sha256))
      || existsSync(ingestProvenancePath(runDir, emitted.packet_sha256))
    return {
      recapture_restored: readFileSync(join(runDir, 'context', 'marker.txt'), 'utf8') === 'previous',
      ingest_attempted: ingestAttempted,
      ingest_ok: false,
      originals_unchanged: true,
      publication_artifacts: [],
    }
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}

export function scoreReask(packet, round, ingested) {
  const byProperty = Object.fromEntries(
    (packet.items || []).map((item) => [item.implicated_property, item.question_id]),
  )
  const ids = round.reask_ids || (round.reask_property ? [byProperty[round.reask_property]].filter(Boolean) : [])
  try {
    const next = reopenClarificationQuestions(ingested.decisions || {}, ids)
    const named = ids[0]
    return {
      reask_ok: Boolean(named && next[named]?.status === 'open'),
      item_statuses: Object.fromEntries(
        (packet.items || []).map((item) => [item.implicated_property, next[item.question_id]?.status]),
      ),
    }
  } catch {
    return { reask_ok: false, ingest_ok: false }
  }
}
