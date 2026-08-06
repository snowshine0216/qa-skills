/**
 * Blind grading projection for Phase 5a review notes.
 * Strips only well-formed `QPO_PHASE5A_EVAL_META` HTML comments; rejects
 * malformed residual markers; never invents opaque ids (caller supplies).
 */

export const PHASE5A_EVAL_META_PREFIX = 'QPO_PHASE5A_EVAL_META'

const WELL_FORMED_META = new RegExp(
  `<!--\\s*${PHASE5A_EVAL_META_PREFIX}\\b[^>]*-->`,
  'g',
)

const ANY_META_MARKER = new RegExp(PHASE5A_EVAL_META_PREFIX)

/**
 * @param {{ notes: string, opaqueCaseId: string }} args
 * @returns {{ opaqueCaseId: string, projectedNotes: string, projectionSha256?: never }}
 */
export function buildPhase5aGradingProjection({ notes, opaqueCaseId }) {
  if (typeof opaqueCaseId !== 'string' || opaqueCaseId.trim() === '') {
    throw new Error('GRADING_OPAQUE_ID_REQUIRED: opaqueCaseId must be a non-empty string')
  }
  if (typeof notes !== 'string') {
    throw new Error('GRADING_NOTES_REQUIRED: notes must be a string')
  }

  const stripped = notes.replace(WELL_FORMED_META, '')
  if (ANY_META_MARKER.test(stripped)) {
    throw new Error(
      `GRADING_META_MALFORMED: residual ${PHASE5A_EVAL_META_PREFIX} marker after stripping well-formed comments`,
    )
  }

  return {
    opaqueCaseId,
    projectedNotes: stripped,
  }
}
