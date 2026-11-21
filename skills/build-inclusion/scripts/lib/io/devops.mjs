// I/O edge: devops-api (no auth) via an injected fetch. docker/tags responses
// are cached for the life of one client, i.e. one CLI run.

export const DEVOPS_BASE = 'https://devops-api.internal.microstrategy.com'

async function getJson(fetchFn, url) {
  const response = await fetchFn(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) {
    throw Object.assign(new Error(`devops-api ${url} returned HTTP ${response.status}`), { status: response.status })
  }
  return response.json()
}

export function devopsClient(fetchFn, base = DEVOPS_BASE) {
  const tagsCache = new Map()
  const dockerTagsUrl = (version) => `${base}/api/docker/tags?query_version=${encodeURIComponent(version)}`
  return {
    dockerTagsUrl,
    latest(branch) {
      return getJson(fetchFn, `${base}/api/version/official/latest?branch=${encodeURIComponent(branch)}`)
    },
    dockerTags(version) {
      if (!tagsCache.has(version)) tagsCache.set(version, getJson(fetchFn, dockerTagsUrl(version)))
      return tagsCache.get(version)
    },
  }
}
