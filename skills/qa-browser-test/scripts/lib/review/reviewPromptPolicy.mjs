export const REVIEW_PROMPT_TOO_LARGE = 'REVIEW_PROMPT_TOO_LARGE'
// Header reviewer-prompt ceiling: the header is already summarized.
export const HARD_REVIEW_PROMPT_CEILING_BYTES = 64 * 1024
// Local (shard) reviewer-prompt ceiling: the shard markdown is the review target
// and cannot be summarized the way the header is.
export const HARD_LOCAL_REVIEW_PROMPT_CEILING_BYTES = 256 * 1024

class ReviewPromptError extends Error {
  constructor(code, message, context = {}) {
    super(`${code}: ${message}`)
    Object.assign(this, context, { name: 'ReviewPromptError', code })
  }
}

function byteLength(text) {
  return Buffer.byteLength(text, 'utf8')
}

function assertPromptWithinCeiling(prompt, targetLabel, ceilingBytes) {
  const bytes = byteLength(prompt)
  if (bytes > ceilingBytes) {
    throw new ReviewPromptError(REVIEW_PROMPT_TOO_LARGE,
      `review prompt for "${targetLabel}" is ${bytes} bytes — over the ${ceilingBytes}-byte hard reviewer-prompt ceiling`,
      { targetLabel, bytes, ceilingBytes })
  }
}

export function finalizeReviewRequest(prompt, targetLabel, ceilingBytes, inputHashes) {
  assertPromptWithinCeiling(prompt, targetLabel, ceilingBytes)
  return { prompt, inputHashes }
}
