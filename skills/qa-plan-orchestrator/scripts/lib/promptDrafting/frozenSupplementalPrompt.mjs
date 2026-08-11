import { readFrozenRuntime } from '../frozenEvidence/runtime.mjs'
import { resolveFrozenProviderInventory } from '../frozenEvidence/phaseAdapters.mjs'

const FROZEN_SUPPLEMENTAL_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

export async function buildFrozenSupplementalResearchBlock(
  phaseId,
  runDir,
  readRuntime = readFrozenRuntime,
) {
  if (!FROZEN_SUPPLEMENTAL_PHASES.has(phaseId)) return ''
  const runtime = await readRuntime({ runDir })
  if (!runtime) return ''
  const inventory = resolveFrozenProviderInventory({
    runDir,
    runtime,
    family: 'supplemental_research',
  })
  const sources = inventory?.targetPaths || []
  return `\n\nFrozen evidence mode: do not invoke any live research skill. Read only these prepared supplemental artifacts: ${sources.join(', ') || '(none prepared)'}. If evidence for a needed topic is absent, write ${runDir}/context/frozen_evidence_gap_${phaseId}.json with {"code":"FROZEN_EVIDENCE_GAP","phase":"${phaseId}","requested_topics":["<topic>"]} and stop.\n`
}
