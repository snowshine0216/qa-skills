// Phase 5a seeded-round I/O: presence recovery, hydration gate, notes SHA persist.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolvePhasePaths } from '../promptDrafting/phasePaths.mjs'
import { gatherPhase5aSeedBundle } from './phase5aReviewSeedInputs.mjs'
import {
  formatPhase5aSeedManifest,
  renderPhase5aSeed,
} from './phase5aReviewSeed.mjs'
import { validatePhase5aHydration } from './phase5aHydrationValidator.mjs'
import { decidePhase5aSeedRecovery } from './phase5aSeedRecovery.mjs'
import { writePhase5aRoundState } from './phase5aRoundState.mjs'
import {
  archivePhase5aSeedMaterials,
  archiveReviewRoundMaterials,
} from './archiveReviewRound.mjs'
import { resolvePhase5aSeedPaths } from './reviewRoundPaths.mjs'

const sha256Text = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')

async function hasContent(path) {
  try {
    return (await readFile(path, 'utf8')).trim().length > 0
  } catch {
    return false
  }
}

async function readOrNull(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

function typedError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  return error
}

async function loadExpectedSeedPair({ featureId, runDir, priorDraftPath }) {
  const { model, manifest } = await gatherPhase5aSeedBundle({
    featureId, runDir, priorDraftPath,
  })
  return {
    markdown: renderPhase5aSeed(model),
    manifest: formatPhase5aSeedManifest(manifest),
  }
}

async function assessSeedPairPresence(seedPaths, expectedPair) {
  const [md, mf] = await Promise.all([
    readOrNull(seedPaths.markdown),
    readOrNull(seedPaths.manifest),
  ])
  if (md === null && mf === null) return 'absent'
  if (md === null || mf === null) return 'partial'
  if (md !== expectedPair.markdown || mf !== expectedPair.manifest) return 'digest_invalid'
  return 'complete_valid'
}

async function assessReviewTriadStatus(paths) {
  const flags = await Promise.all([
    hasContent(paths.reviewOutput),
    hasContent(paths.reviewNotes),
    hasContent(paths.reviewDelta),
  ])
  const present = flags.filter(Boolean).length
  if (present === 0) return 'absent'
  if (present === 3) return 'complete'
  return 'partial'
}

async function assessHydrationStatus({ paths, seedPaths }) {
  const notes = await readOrNull(paths.reviewNotes)
  const manifestText = await readOrNull(seedPaths.manifest)
  if (!notes || !manifestText) return 'n/a'
  let manifest
  try {
    manifest = JSON.parse(manifestText)
  } catch {
    return 'invalid'
  }
  return validatePhase5aHydration({ notes, manifest }).ok ? 'valid' : 'invalid'
}

async function throwIfHydrationInvalid({
  featureId, runDir, round, paths, seedPaths, seedPairStatus, reviewTriadStatus, hydrationStatus,
}) {
  if (seedPairStatus !== 'complete_valid' || reviewTriadStatus !== 'complete') return
  if (hydrationStatus !== 'invalid') return
  await archiveReviewRoundMaterials({
    phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
  })
  throw typedError(
    'PHASE5A_HYDRATION_INVALID',
    `hydrated review notes failed schema checks for round ${round}`,
  )
}

/**
 * Archive occupied partials per the recovery matrix (presence-based).
 * Complete-but-invalid hydration archives and throws PHASE5A_HYDRATION_INVALID.
 */
export async function preparePhase5aSeededRound({ featureId, runDir, round, paths, task }) {
  const seedPaths = resolvePhase5aSeedPaths({ runDir, round })
  const phasePaths = resolvePhasePaths('phase5a', featureId, runDir, task)
  const expectedPair = await loadExpectedSeedPair({
    featureId, runDir, priorDraftPath: phasePaths.inputDraftPath,
  })
  const seedPairStatus = await assessSeedPairPresence(seedPaths, expectedPair)
  const reviewTriadStatus = await assessReviewTriadStatus(paths)
  const hydrationStatus = reviewTriadStatus === 'complete' && seedPairStatus === 'complete_valid'
    ? await assessHydrationStatus({ paths, seedPaths })
    : 'n/a'
  await throwIfHydrationInvalid({
    featureId, runDir, round, paths, seedPaths, seedPairStatus, reviewTriadStatus, hydrationStatus,
  })
  const decision = decidePhase5aSeedRecovery({
    seedPairStatus, reviewTriadStatus, hydrationStatus,
  })
  if (decision.archiveSeeds) await archivePhase5aSeedMaterials({ runDir, round })
  if (decision.archiveReview) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: false,
    })
  }
  return {
    skipReviewer: decision.action === 'skip_reviewer_continue_refactor',
    seedPaths,
  }
}

export async function gatePhase5aHydrationBeforeRefactor({
  featureId, runDir, round, paths, seedPaths, manifest,
}) {
  const notes = await readOrNull(paths.reviewNotes)
  const delta = await readOrNull(paths.reviewDelta)
  const summary = await readOrNull(paths.reviewOutput)
  const present = [summary, notes, delta].filter((v) => v && String(v).trim()).length
  if (present > 0 && present < 3) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
    })
    throw typedError('PHASE5A_PARTIAL_REVIEW_OUTPUT', `review triad incomplete for round ${round}`)
  }
  if (!notes || !delta) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
    })
    throw typedError('PHASE5A_PARTIAL_REVIEW_OUTPUT', 'review notes/delta missing after reviewer')
  }
  const result = validatePhase5aHydration({ notes, manifest })
  if (!result.ok) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
    })
    throw typedError('PHASE5A_HYDRATION_INVALID', result.failures.join('; '))
  }
  const hydratedReviewNotesSha256 = sha256Text(notes)
  await writePhase5aRoundState({
    runDir, round, seedDigest: manifest.seed_digest, hydratedReviewNotesSha256,
  })
  return { hydratedReviewNotesSha256, seedPaths }
}

export { sha256Text as sha256Phase5aNotes }
