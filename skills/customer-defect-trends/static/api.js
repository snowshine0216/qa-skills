export function parseJsonText(text) {
  if (text == null || !String(text).trim()) return { ok: false, body: null }
  try {
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false, body: null }
  }
}

const json = async (response) => {
  const text = await response.text()
  const parsed = parseJsonText(text)
  if (!response.ok) {
    const detail = parsed.body?.message ?? parsed.body?.error ?? text.trim()
    const suffix = detail ? `: ${detail}` : ''
    const error = new Error(`Request failed (${response.status} ${response.statusText})${suffix}`)
    Object.assign(error, { status: response.status, body: parsed.body, response })
    throw error
  }
  if (!parsed.ok || parsed.body == null) {
    const error = new Error(`Malformed JSON response (${response.status} ${response.statusText})`)
    Object.assign(error, { status: response.status, body: null, response })
    throw error
  }
  return { response, body: parsed.body, parseOk: parsed.ok }
}

const fetchWithTimeout = async (path, timeoutMs = 15_000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(path, { signal: controller.signal })
  } catch (cause) {
    if (!controller.signal.aborted) throw cause
    throw new Error(`Request timed out after ${timeoutMs}ms: ${path}`, { cause })
  } finally {
    clearTimeout(timer)
  }
}

export const getJson = (path) => fetchWithTimeout(path).then(json)

export function bucketQuery(click) {
  const params = new URLSearchParams()
  params.set('kind', click.kind)
  if (click.kind === 'rank') {
    params.set('overlay', click.overlay)
    params.set('slug', click.slug)
  }
  if (
    click.kind === 'volume'
    || click.kind === 'leadTime'
    || click.kind === 'regression'
    || click.kind === 'generated'
  ) {
    params.set('defectRelease', click.defectRelease ?? '')
  }
  if (click.kind === 'rca') params.set('rcaClass', click.rcaClass)
  if (click.split && click.side) {
    params.set('split', click.split)
    params.set('side', click.side)
  }
  return `?${params.toString()}`
}

export const loadManager = (release) => getJson(
  `/api/manager${release ? `?release=${encodeURIComponent(release)}` : ''}`,
)
export const loadBucket = (click) => getJson(`/api/manager/bucket${bucketQuery(click)}`)
export const loadIssue = (key) => getJson(`/api/issue/${encodeURIComponent(key)}`)
export const loadMetrics = () => getJson('/api/metrics')
const releaseQuery = (release, bundleVersion) => {
  if (!release) return ''
  const params = new URLSearchParams({ release })
  if (bundleVersion) params.set('bundleVersion', bundleVersion)
  return `?${params}`
}

export const loadMetric = (metricId, release, bundleVersion) => getJson(
  `/api/metrics/${encodeURIComponent(metricId)}${releaseQuery(release, bundleVersion)}`,
)
export const loadInvestigation = () => getJson('/api/investigation')
export const loadInvestigationFamily = (familyId, release, bundleVersion) =>
  getJson(`/api/investigation/${encodeURIComponent(familyId)}${releaseQuery(release, bundleVersion)}`)
export const loadPrevention = () => getJson('/api/prevention')
export const loadPreventionAction = (actionId, release, bundleVersion) =>
  getJson(`/api/prevention/${encodeURIComponent(actionId)}${releaseQuery(release, bundleVersion)}`)

export function originsQuery({ reportBuild, bucket, sourceRelease, context, key } = {}) {
  const params = new URLSearchParams()
  if (reportBuild) params.set('reportBuild', reportBuild)
  if (bucket) params.set('bucket', bucket)
  if (sourceRelease) params.set('sourceRelease', sourceRelease)
  if (context) params.set('context', JSON.stringify(context))
  if (key) params.set('key', key)
  const query = params.toString()
  return query ? `?${query}` : ''
}

export const loadOrigins = (scope = {}) => getJson(`/api/origins${originsQuery(scope)}`)
export const loadOriginMembers = (query = {}) => getJson(`/api/origins/members${originsQuery(query)}`)

export function casesQuery({ reportBuild, context } = {}) {
  const params = new URLSearchParams()
  if (reportBuild) params.set('reportBuild', reportBuild)
  if (context) params.set('context', JSON.stringify(context))
  const query = params.toString()
  return query ? `?${query}` : ''
}

export const loadCases = (scope = {}) => getJson(`/api/cases${casesQuery(scope)}`)
export const loadCase = (key, scope = {}) => getJson(
  `/api/cases/${encodeURIComponent(key)}${casesQuery(scope)}`,
)

export function loadTestMatrix({ release, context, bundleVersion } = {}) {
  const params = new URLSearchParams()
  if (release) params.set('release', release)
  if (bundleVersion) params.set('bundleVersion', bundleVersion)
  if (context) params.set('context', JSON.stringify(context))
  return getJson(`/api/test-matrix?${params}`)
}

export const listenProjectionRefresh = (load) => {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') load()
  })
  new BroadcastChannel('customer-defect-trends').addEventListener('message', (event) => {
    if (event.data?.type === 'overlay-accepted') load()
  })
}
