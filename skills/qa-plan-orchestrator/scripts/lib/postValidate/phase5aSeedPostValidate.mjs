// Phase 5a post-validation seed evidence checks: notes byte SHA equality and
// second-pass hydration before semantic validators.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { archiveReviewRoundMaterials } from '../reviewLoop/archiveReviewRound.mjs'
import { validatePhase5aHydration } from '../reviewLoop/phase5aHydrationValidator.mjs'
import { resolvePhase5aSeedPaths } from '../reviewLoop/reviewRoundPaths.mjs'
import { readPhase5aRoundState } from '../reviewLoop/phase5aRoundState.mjs'

function typedError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  throw error
}

export async function assertPhase5aSeedEvidenceIntact({
  featureId, runDir, round, reviewNotesContent,
}) {
  const seedPaths = resolvePhase5aSeedPaths({ runDir, round })
  const manifest = JSON.parse(await readFile(seedPaths.manifest, 'utf8'))
  const roundState = await readPhase5aRoundState({ runDir, round })
  const notesSha = createHash('sha256').update(reviewNotesContent, 'utf8').digest('hex')
  if (!roundState?.hydrated_review_notes_sha256) {
    typedError('PHASE5A_REVIEW_EVIDENCE_CHANGED', 'missing pre-refactor review-notes SHA')
  }
  if (notesSha !== roundState.hydrated_review_notes_sha256) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
    })
    typedError(
      'PHASE5A_REVIEW_EVIDENCE_CHANGED',
      'review notes bytes differ from pre-refactor SHA',
    )
  }
  const hydration = validatePhase5aHydration({ notes: reviewNotesContent, manifest })
  if (!hydration.ok) {
    await archiveReviewRoundMaterials({
      phaseId: 'phase5a', featureId, runDir, round, includePhase5aSeeds: true,
    })
    typedError('PHASE5A_HYDRATION_INVALID', hydration.failures.join('; '))
  }
}

export function phase5aFailedOutputFiles({ runDir, round, roundPaths, seedEnabled }) {
  const seedPaths = seedEnabled
    ? Object.values(resolvePhase5aSeedPaths({ runDir, round }))
    : []
  return [...Object.values(roundPaths), ...seedPaths]
}
