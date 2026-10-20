import { mergeConfig } from '../../../../../lib/env.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'

// T13-02 (spec (b) "Provenance and actor"): the T11-03 approved-reviewer check, moved here from review-fix.
// The envelope actor is QA Progress Reporter; `reviewer` names the owner whose reply is being saved and must
// equal the one reviewer identity the owner configured. `sourceRef` points at that reply. This proves
// policy, not identity.
export const APPROVED_REVIEWER_KEY = 'QA_PROGRESS_APPROVED_REVIEWER'

// Through bin/qa-skills the wrapper has already sourced the checkout's .env into env, so its value overrides
// an exported one; run directly, env wins over the first .env file that exists.
export const approvedReviewerOf = ({ env, localConfig }) => mergeConfig(env, localConfig())[APPROVED_REVIEWER_KEY] ?? null

const isText = value => typeof value === 'string' && value.trim() !== ''

// A sourceRef is a short single-line pointer. One that looks like a secret is a malformed request (exit 1),
// refused before anything is read or written, not an unsafe write (review N4).
const MAX_SOURCE_REF = 200
function isSafe(value) {
  try { assertSafeContent(value) } catch { return false }
  return true
}
const isSourceRef = value => isText(value) && value.length <= MAX_SOURCE_REF && !/[\u0000-\u001f\u007f]/.test(value) && isSafe(value)

export function assertOwnerAnswer({ reviewer, sourceRef }, approvedReviewer) {
  if (!isText(approvedReviewer) || reviewer !== approvedReviewer) throw new Error('HUMAN_REVIEWER_REQUIRED')
  if (!isSourceRef(sourceRef)) throw new Error('INVALID_REQUEST')
}
