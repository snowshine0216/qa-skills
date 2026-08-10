import { join } from 'node:path'
import { readFeedback } from './feedbackStore.mjs'
import { createGlossaryStore } from './glossaryStore.mjs'
import { loadGlossaryCandidateMatches } from './glossaryImpactReader.mjs'
import { createJourneyJournal } from './journeyJournal.mjs'
import { createReviewBundleReader } from './reviewBundleReader.mjs'
import { createReviewDecisionService } from './reviewDecisionService.mjs'
import { readInventoryPreview } from './inventoryPreview.mjs'
import { normalizeInventory } from './knowledgeInventory.mjs'
import { rebuildReviewState } from './reviewStateProjection.mjs'
import { createReviewReservationStore } from './reviewReservationStore.mjs'
import { createReviewTransitionService } from './reviewTransitionService.mjs'
import { createDraftPromotion } from './draftPromotion.mjs'
import { createReviewCenterReader } from './reviewCenterReader.mjs'
import { projectInventory } from './projectedInventory.mjs'
import { readReviewStateSnapshot } from './reviewStateSnapshot.mjs'
import { deriveReviewState } from './reviewLifecycle.mjs'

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
    const preview = await readInventoryPreview({
      artifactReader, artifactId: artifact.artifact_id, operation: 'Governance inventory preview',
    })
    return [artifact.artifact_id, preview.digest]
  }))
  const byArtifactId = new Map(digests)
  return inventory.map(artifact => ({ ...artifact, digest: byArtifactId.get(artifact.artifact_id) }))
}
const attachGovernanceProjection = async ({ artifact, review, promotions }) => {
  const projected_status = review.status
  const promotion_eligibility = await promotions.promotionEligibility(artifact.artifact_id, {
    expected_digest: artifact.digest, expected_version: artifact.version, expected_status: projected_status,
  })
  return Object.freeze({
    artifact,
    review: Object.freeze({
      ...review, projected_status, expected_version: artifact.version,
      current: true, promotion_eligibility,
    }),
  })
}

const createProjectedInventory = ({ artifactReader, reviewStatePath, rebuild, journal, attach }) => async () => {
  const artifacts = await inventoryWithDigests(artifactReader)
  const stored = await readReviewStateSnapshot(reviewStatePath).catch(async error => {
    if (error.code !== 'REVIEW_STATE_PROJECTION_MISSING') throw error
    const rebuilt = await rebuild(artifacts)
    return Object.freeze({ schema_version: 1, records: rebuilt.projection })
  })
  const projected = projectInventory(artifacts, stored.records)
  const events = await journal.read()
  return Object.freeze(await Promise.all(projected.map(async (artifact, index) => {
    const review = deriveReviewState({ artifact: artifacts[index], events })
    const state = await attach({ artifact, review: { ...review, status: artifact.status } })
    return Object.freeze({ ...artifact, review: state.review })
  })))
}

export async function createGovernanceContext({ roots, artifactReader, hooks = {} }) {
  const journal = createJourneyJournal(join(roots.stateRoot, 'journal'))
  const reviewStatePath = join(roots.stateRoot, 'review-state', 'current.json')
  const candidateMatches = await loadGlossaryCandidateMatches(roots.mainRoot)
  const glossary = await createGlossaryStore({
    root: join(roots.stateRoot, 'glossary'),
    seedPath: join(roots.knowledgeRoot, 'glossary', 'company-abbreviations.json'),
    journal, candidateMatches,
  })
  const rebuild = async knownInventory => {
    await journal.preflight()
    const inventory = knownInventory ?? await inventoryWithDigests(artifactReader)
    return journal.withExclusiveAccess(async () => {
      const events = await journal.read()
      await hooks.afterRebuildJournalRead?.(events)
      return rebuildReviewState({ inventory: normalizeInventory(inventory), journal: events, outputPath: reviewStatePath })
    })
  }
  const bundles = createReviewBundleReader({ artifactReader, glossaryStore: glossary })
  const decisionService = createReviewDecisionService({ bundleReader: bundles, artifactReader, journal, rebuildProjection: rebuild })
  const reservations = createReviewReservationStore({ root: join(roots.stateRoot, 'review-reservations') })
  const transitionService = createReviewTransitionService({ artifactReader, journal, projection: rebuild, reservations })
  const promotions = createDraftPromotion({ artifactReader, journal, reservations, roots, projection: rebuild })
  const attach = state => attachGovernanceProjection({ ...state, promotions })
  const decisions = Object.freeze({ ...decisionService, artifactState: async artifactId => attach(await decisionService.artifactState(artifactId)) })
  const transitions = Object.freeze({ ...transitionService, artifactState: async artifactId => attach(await transitionService.artifactState(artifactId)) })
  const reviewRoots = Object.freeze({ ...roots, reviewStateRoot: join(roots.stateRoot, 'review-state') })
  const projectedInventory = createProjectedInventory({ artifactReader, reviewStatePath, rebuild, journal, attach })
  const reviewCenter = async () => {
    const [artifacts, events, feedback] = await Promise.all([
      projectedInventory(), journal.read(), readFeedback(join(roots.stateRoot, 'feedback')),
    ])
    return createReviewCenterReader({ artifacts, feedback, journal: events, roots: reviewRoots })
  }
  // The dashboard exposes review state only. Consolidation is deliberately CLI-owned.
  const processing = Object.freeze({ stateRoot: roots.stateRoot, reviewStatePath })
  return { journal, glossary, bundles, decisions, transitions, promotions, reservations, processing, projectedInventory, reviewCenter, rebuildReviewState: rebuild, syncJournal: syncJournal(journal) }
}
