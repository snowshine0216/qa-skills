/**
 * Resolve latest round-specific Phase 5a review notes/delta for evaluators.
 * Prefers production round paths; falls back to legacy stable names.
 */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import {
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../../../scripts/lib/reviewLoop/reviewRoundPaths.mjs'

async function listPhase5aRounds(runDir, featureId) {
  const contextDir = join(runDir, 'context')
  const entries = await readdir(contextDir).catch(() => [])
  const prefix = `review_notes_${featureId}_phase5a_r`
  const rounds = entries
    .filter((name) => name.startsWith(prefix) && name.endsWith('.md') && !name.includes('.rejected-'))
    .map((name) => Number(name.slice(prefix.length).replace(/\.md$/, '')))
    .filter((n) => Number.isFinite(n) && n > 0)
  return [...new Set(rounds)].sort((a, b) => b - a)
}

/**
 * @returns {Promise<{ reviewNotes: string, reviewDelta: string, round: number|null }>}
 */
export async function resolveLatestPhase5aReviewArtifacts({ runDir, featureId }) {
  const rounds = await listPhase5aRounds(runDir, featureId)
  for (const round of rounds) {
    try {
      const paths = await resolveReadableReviewRoundPaths(
        { phaseId: 'phase5a', featureId, runDir, round },
        { allowLegacy: false },
      )
      return { ...paths, round }
    } catch {
      // try older round
    }
  }

  const legacy = reviewRoundPaths({ phaseId: 'phase5a', featureId, runDir, round: 1 })
  const legacyNotes = join(runDir, 'context', `review_notes_${featureId}.md`)
  const legacyDelta = join(runDir, 'context', `review_delta_${featureId}.md`)
  const [hasNotes, hasDelta] = await Promise.all([
    fileExists(legacyNotes),
    fileExists(legacyDelta),
  ])
  if (hasNotes && hasDelta) {
    return {
      ...legacy,
      reviewNotes: legacyNotes,
      reviewDelta: legacyDelta,
      round: null,
    }
  }
  return {
    ...legacy,
    reviewNotes: legacyNotes,
    reviewDelta: legacyDelta,
    round: null,
  }
}
