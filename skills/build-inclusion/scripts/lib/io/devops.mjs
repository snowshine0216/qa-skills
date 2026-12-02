// I/O edge: devops-api (no auth) via an injected fetch. docker/tags responses
// are cached for the life of one client, i.e. one CLI run.
//
// Transient failures (5xx, network errors) are retried with backoff. A 500
// whose body says the version's manifest ref does not exist is devops's way
// of saying "no such version" (11.7.0100.0000): it is permanent, never retried.

export const DEVOPS_BASE = 'https://devops-api.internal.microstrategy.com'
export const MAX_ATTEMPTS = 3
export const BACKOFF_MS = 1000

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const UNKNOWN_VERSION = /No commit found for the ref|manifest\.json\?ref=.*: 404/

const isTransient = (status) => status >= 500 || status === 429

async function bodyText(response) {
  try {
    return typeof response.text === 'function' ? await response.text() : ''
  } catch {
    return ''
  }
}

// -> { value } on success, { retry, error } on a failure worth another try, { error } otherwise.
async function attempt(fetchFn, url) {
  let response
  try {
    response = await fetchFn(url, { signal: AbortSignal.timeout(60_000) })
  } catch (error) {
    return { retry: true, error: `devops-api ${url} failed: ${error?.message ?? error}` }
  }
  if (response.ok) return { value: await response.json() }
  const base = `devops-api ${url} returned HTTP ${response.status}`
  if (UNKNOWN_VERSION.test(await bodyText(response))) return { error: `${base} (unknown version)` }
  return { retry: isTransient(response.status), error: base }
}

async function getJson(fetchFn, url, sleep) {
  for (let n = 1; ; n += 1) {
    const result = await attempt(fetchFn, url)
    if ('value' in result) return result.value
    if (!result.retry) throw new Error(result.error)
    if (n >= MAX_ATTEMPTS) throw new Error(`${result.error} after ${MAX_ATTEMPTS} attempts`)
    await sleep(BACKOFF_MS * 2 ** (n - 1))
  }
}

export function devopsClient(fetchFn, base = DEVOPS_BASE, { sleep = wait } = {}) {
  const tagsCache = new Map()
  const dockerTagsUrl = (version) => `${base}/api/docker/tags?query_version=${encodeURIComponent(version)}`
  return {
    dockerTagsUrl,
    latest(branch) {
      return getJson(fetchFn, `${base}/api/version/official/latest?branch=${encodeURIComponent(branch)}`, sleep)
    },
    dockerTags(version) {
      if (!tagsCache.has(version)) tagsCache.set(version, getJson(fetchFn, dockerTagsUrl(version), sleep))
      return tagsCache.get(version)
    },
  }
}
