import { join } from 'node:path'
import { createGlossaryStore } from './glossaryStore.mjs'
import { loadGlossaryCandidateMatches } from './glossaryImpactReader.mjs'
import { createJourneyJournal } from './journeyJournal.mjs'
import { createReviewBundleReader } from './reviewBundleReader.mjs'
import { createReviewDecisionService } from './reviewDecisionService.mjs'
import { normalizeInventory } from './knowledgeInventory.mjs'
import { rebuildReviewState } from './reviewStateProjection.mjs'
import { createReviewReservationStore } from './reviewReservationStore.mjs'
import { createReviewTransitionService } from './reviewTransitionService.mjs'
import { createDraftPromotion } from './draftPromotion.mjs'

const syncEventType = event => {
  if (event.type === 'run-created') return 'sync.started'
  if (event.type === 'attempt-finished') return 'sync.completed'
  if (event.type === 'attempt-failed') return 'sync.failed'
  if (event.type === 'phase-progress') return event.completed === event.total ? 'sync.phase.completed' : 'sync.phase.started'
  if (event.type === 'attempt-queued') return event.mode === 'resume' ? 'sync.resumed' : 'sync.retried'
  return `sync.${event.type}`
}
const syncJournal = journal => ({ append: event => journal.append({
  type: syncEventType(event), actor: 'sync-engine', summary: `${event.type} for ${event.run_id}`,
  run_id: event.run_id, attempt_id: event.attempt_id,
}) })

export async function createGovernanceContext({ roots, artifactReader }) {
  const journal = createJourneyJournal(join(roots.stateRoot, 'journal'))
  const candidateMatches = await loadGlossaryCandidateMatches(roots.mainRoot)
  const glossary = await createGlossaryStore({
    root: join(roots.stateRoot, 'glossary'),
    seedPath: join(roots.knowledgeRoot, 'glossary', 'company-abbreviations.json'),
    journal, candidateMatches,
  })
  const rebuild = async () => {
    await journal.preflight()
    return rebuildReviewState({ inventory: normalizeInventory(await artifactReader.inventory()), journal: await journal.read(), outputPath: join(roots.reviewStateRoot, 'current.json') })
  }
  const bundles = createReviewBundleReader({ artifactReader, glossaryStore: glossary })
  const decisions = createReviewDecisionService({ bundleReader: bundles, artifactReader, journal, rebuildProjection: rebuild })
  const reservations = createReviewReservationStore({ root: join(roots.stateRoot, 'review-reservations') })
  const transitions = createReviewTransitionService({ artifactReader, journal, projection: rebuild, reservations })
  const promotions = createDraftPromotion({ artifactReader, journal, reservations, roots })
  // The dashboard exposes review state only. Consolidation is deliberately CLI-owned.
  const processing = Object.freeze({ stateRoot: roots.stateRoot, reviewStatePath: join(roots.reviewStateRoot, 'current.json') })
  return { journal, glossary, bundles, decisions, transitions, promotions, processing, rebuildReviewState: rebuild, syncJournal: syncJournal(journal) }
}
