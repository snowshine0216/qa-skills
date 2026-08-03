const retryableCodes = new Set(['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'])

export function classifyRetry(error) {
  const status = Number(error?.status)
  if (status === 429 || (status >= 500 && status < 600)) {
    return { retryable: true, reason: `http-${status}` }
  }
  if (retryableCodes.has(error?.code)) return { retryable: true, reason: error.code.toLowerCase() }
  return { retryable: false, reason: status ? `http-${status}` : 'permanent' }
}

export function retryDelayMs({ attempt, retryAfter, initialBackoffMs, maxBackoffMs }) {
  const retryAfterMs = Number(retryAfter) * 1000
  const exponential = initialBackoffMs * (2 ** Math.max(0, attempt - 1))
  const desired = Number.isFinite(retryAfterMs) && retryAfterMs >= 0
    ? Math.max(retryAfterMs, exponential)
    : exponential
  return Math.min(maxBackoffMs, desired)
}

export async function runWithRetry(operation, policy) {
  for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
    try {
      return { value: await operation(attempt), attempts: attempt }
    } catch (error) {
      const classification = classifyRetry(error)
      if (!classification.retryable || attempt === policy.maxAttempts) {
        throw Object.assign(error, { attempts: attempt, retryable: classification.retryable })
      }
      await policy.sleep(retryDelayMs({
        attempt,
        retryAfter: error.retryAfter,
        initialBackoffMs: policy.initialBackoffMs,
        maxBackoffMs: policy.maxBackoffMs,
      }))
    }
  }
  throw new Error('retry policy exhausted without an outcome')
}
