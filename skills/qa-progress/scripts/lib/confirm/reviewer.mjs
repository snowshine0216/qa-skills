import { mergeConfig } from '../../../../../lib/env.mjs'

// T13-02 (spec (b) "Provenance and actor"): the T11-03 approved-reviewer check, moved here from review-fix.
// The envelope actor is QA Progress Reporter; `reviewer` names the owner whose reply is being saved and must
// equal the one reviewer identity the owner configured. `sourceRef` points at that reply. This proves
// policy, not identity.
export const APPROVED_REVIEWER_KEY = 'QA_PROGRESS_APPROVED_REVIEWER'

// Through bin/qa-skills the wrapper has already sourced the checkout's .env into env, so its value overrides
// an exported one; run directly, env wins over the first .env file that exists.
export const approvedReviewerOf = ({ env, localConfig }) => mergeConfig(env, localConfig())[APPROVED_REVIEWER_KEY] ?? null

const isText = value => typeof value === 'string' && value.trim() !== ''

export function assertOwnerAnswer({ reviewer, sourceRef }, approvedReviewer) {
  if (!isText(approvedReviewer) || reviewer !== approvedReviewer) throw new Error('HUMAN_REVIEWER_REQUIRED')
  if (!isText(sourceRef)) throw new Error('INVALID_REQUEST')
}
