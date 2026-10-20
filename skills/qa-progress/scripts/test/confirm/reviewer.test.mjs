import { expect, test } from 'vitest'
import { APPROVED_REVIEWER_KEY, approvedReviewerOf, assertOwnerAnswer } from '../../lib/confirm/reviewer.mjs'

// T13-02: the approved-reviewer check moves from review-fix to confirm, with the same error. The envelope
// actor is QA Progress Reporter; `reviewer` names the owner and must equal the one the owner configured.
// `sourceRef` (the chat message of the owner's reply) is required. This proves policy, not identity.
const REVIEWER = 'synthetic-reviewer'
const SOURCE_REF = 'chat:synthetic-reporter/message-1'
const answer = fields => ({ reviewer: REVIEWER, sourceRef: SOURCE_REF, ...fields })
const config = ({ env, local = {} }) => ({ env: env === undefined ? {} : { [APPROVED_REVIEWER_KEY]: env }, localConfig: () => local })

test('T13-02 the approved reviewer is read from env first, then the local config; blank or absent is none', () => {
  expect(APPROVED_REVIEWER_KEY).toBe('QA_PROGRESS_APPROVED_REVIEWER')
  expect(approvedReviewerOf(config({ env: REVIEWER, local: { [APPROVED_REVIEWER_KEY]: 'another-reviewer' } }))).toBe(REVIEWER)
  expect(approvedReviewerOf(config({ local: { [APPROVED_REVIEWER_KEY]: REVIEWER } }))).toBe(REVIEWER)
  expect(approvedReviewerOf(config({ env: '', local: { [APPROVED_REVIEWER_KEY]: REVIEWER } }))).toBe(REVIEWER)
  expect(approvedReviewerOf(config({}))).toBeNull()
})

test('T13-02 a reviewer other than the configured one, or none configured, is HUMAN_REVIEWER_REQUIRED', () => {
  for (const [reviewer, approved] of [[REVIEWER, null], [REVIEWER, ''], ['  ', '  '], ['another-reviewer', REVIEWER],
    ['Synthetic-Reviewer', REVIEWER], [`${REVIEWER} `, REVIEWER], [undefined, REVIEWER]]) {
    expect(() => assertOwnerAnswer(answer({ reviewer }), approved), `${reviewer} vs ${approved}`).toThrow('HUMAN_REVIEWER_REQUIRED')
  }
  expect(() => assertOwnerAnswer(answer({}), REVIEWER)).not.toThrow()
})

test('T13-02 sourceRef is required: missing, blank or not text is INVALID_REQUEST', () => {
  for (const sourceRef of [undefined, null, '', '   ', 42]) {
    expect(() => assertOwnerAnswer(answer({ sourceRef }), REVIEWER), String(sourceRef)).toThrow('INVALID_REQUEST')
  }
})
