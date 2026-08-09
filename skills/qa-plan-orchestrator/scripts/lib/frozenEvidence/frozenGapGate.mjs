import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const supportedPhases = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

function gapPath(runDir, phaseId) {
  return join(runDir, 'context', `frozen_evidence_gap_${phaseId}.json`)
}

async function readGap(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

// This gate deliberately performs no validation work itself. It blocks at the
// post-validation boundary before phase validators can make any live skill call.
export async function assertFrozenPostValidationGate({ runDir, phaseId, runtime, liveValidator } = {}) {
  void liveValidator
  if (!runtime || !supportedPhases.has(phaseId)) return { frozen: false }
  const gap = await readGap(gapPath(runDir, phaseId))
  if (gap) {
    const topics = Array.isArray(gap.requested_topics) ? gap.requested_topics.join(', ') : 'unspecified topic'
    throw new Error(`FROZEN_EVIDENCE_GAP: ${phaseId}: ${topics}`)
  }
  return { frozen: true }
}

export function frozenEvidenceGapPath(runDir, phaseId) {
  return gapPath(runDir, phaseId)
}
