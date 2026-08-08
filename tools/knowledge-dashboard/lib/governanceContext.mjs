import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readFeedback } from './feedbackStore.mjs'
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
import { createReviewCenterReader } from './reviewCenterReader.mjs'
import { projectInventory } from './projectedInventory.mjs'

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
const inventoryWithDigests = async artifactReader => {
  const inventory = await artifactReader.inventory()
  const digests = await Promise.all(inventory.map(async artifact => {
    try { return [artifact.artifact_id, (await artifactReader.inventoryPreview(artifact.artifact_id)).digest] } catch { return [artifact.artifact_id, null] }
  }))
  const byArtifactId = new Map(digests)
  return inventory.map(artifact => ({ ...artifact, digest: byArtifactId.get(artifact.artifact_id) }))
}
const readProjection = reviewStatePath => readFile(reviewStatePath, 'utf8').then(JSON.parse)
  .catch(error => error.code === 'ENOENT' ? { records: [] } : Promise.reject(error))

export async function createGovernanceContext({ roots, artifactReader }) {
  const journal = createJourneyJournal(join(roots.stateRoot, 'journal'))
  const reviewStatePath = join(roots.stateRoot, 'review-state', 'current.json')
  const candidateMatches = await loadGlossaryCandidateMatches(roots.mainRoot)
  const glossary = await createGlossaryStore({
    root: join(roots.stateRoot, 'glossary'),
    seedPath: join(roots.knowledgeRoot, 'glossary', 'company-abbreviations.json'),
    journal, candidateMatches,
  })
  const rebuild = async () => {
    await journal.preflight()
    return rebuildReviewState({ inventory: normalizeInventory(await inventoryWithDigests(artifactReader)), journal: await journal.read(), outputPath: reviewStatePath })
  }
  const bundles = createReviewBundleReader({ artifactReader, glossaryStore: glossary })
  const decisions = createReviewDecisionService({ bundleReader: bundles, artifactReader, journal, rebuildProjection: rebuild })
  const reservations = createReviewReservationStore({ root: join(roots.stateRoot, 'review-reservations') })
  const transitions = createReviewTransitionService({ artifactReader, journal, projection: rebuild, reservations })
  const promotions = createDraftPromotion({ artifactReader, journal, reservations, roots, projection: rebuild })
  const reviewRoots = Object.freeze({ ...roots, reviewStateRoot: join(roots.stateRoot, 'review-state') })
  const projectedInventory = async () => {
    const [artifacts, stored] = await Promise.all([inventoryWithDigests(artifactReader), readProjection(reviewStatePath)])
    return projectInventory(artifacts, stored.records)
  }
  const reviewCenter = async () => {
    const [artifacts, events, feedback, stored] = await Promise.all([
      projectedInventory(), journal.read(), readFeedback(join(roots.stateRoot, 'feedback')), readProjection(reviewStatePath),
    ])
    return createReviewCenterReader({ artifacts, reviewState: stored.records, feedback, journal: events, roots: reviewRoots })
  }
  // The dashboard exposes review state only. Consolidation is deliberately CLI-owned.
  const processing = Object.freeze({ stateRoot: roots.stateRoot, reviewStatePath })
  return { journal, glossary, bundles, decisions, transitions, promotions, reservations, processing, projectedInventory, reviewCenter, rebuildReviewState: rebuild, syncJournal: syncJournal(journal) }
}
