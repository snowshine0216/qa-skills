export const JIRA_HYDRATE_MAX_ATTEMPTS = 3
export const JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS = 1000
export const JIRA_HYDRATE_MAX_RETRY_AFTER_MS = 60_000

export function retryDelayMs({ retryAfter }) {
  const retryAfterMs = Number(retryAfter) * 1000
  if (!Number.isFinite(retryAfterMs) || retryAfterMs < 0) return JIRA_HYDRATE_DEFAULT_RETRY_AFTER_MS
  return Math.min(retryAfterMs, JIRA_HYDRATE_MAX_RETRY_AFTER_MS)
}

export function isRetryableHydrateError(error) {
  return Number(error?.status) === 429
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function withHydrateRetry(operation, { sleep, maxAttempts = JIRA_HYDRATE_MAX_ATTEMPTS } = {}) {
  const wait = sleep ?? defaultSleep
  return attemptHydrate({ operation, wait, remaining: maxAttempts })
}

async function attemptHydrate({ operation, wait, remaining }) {
  try {
    return await operation()
  } catch (error) {
    if (!isRetryableHydrateError(error) || remaining <= 1) throw error
    await wait(retryDelayMs({ retryAfter: error.retryAfter }))
    return attemptHydrate({ operation, wait, remaining: remaining - 1 })
  }
}
