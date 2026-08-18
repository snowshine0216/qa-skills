// I/O: Phase 5b foundation gate. Skip only when the run stamp is simplified.
import { isSimplifiedGenerator } from './simplifiedSkip.mjs'
import { assertPhase5FoundationReady } from '../reviewContracts/foundationalReadinessStore.mjs'

export async function assertPhase5FoundationReadyUnlessSimplified({
  featureId, runDir, draftPath, task,
}) {
  if (isSimplifiedGenerator(task)) return null
  return assertPhase5FoundationReady({ featureId, runDir, draftPath })
}
