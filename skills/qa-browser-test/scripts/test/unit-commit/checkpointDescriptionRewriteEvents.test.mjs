import { it, expect } from 'vitest'
import { appendReviewRewriteRequestedEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { rewriteRequestFromEvent } from '../../lib/unit-commit/rewriteRequestEvents.mjs'
it('closed rewrite discriminator rejects unknown targets rather than interpreting them as Setup', async () => {
  await expect(appendReviewRewriteRequestedEvent('/unused', { rewriteTarget: 'everything' })).rejects.toThrow(/CHECKPOINT_REWRITE_TARGET_INVALID/)
  expect(() => rewriteRequestFromEvent({ rewrite_target: 'everything' })).toThrow(/CHECKPOINT_REWRITE_TARGET_INVALID/)
})
