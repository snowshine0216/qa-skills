export function parseJsonText(text) {
  if (text == null || !String(text).trim()) return { ok: false, body: null }
  try {
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false, body: null }
  }
}

const json = async (response) => {
  const parsed = parseJsonText(await response.text())
  return { response, body: parsed.body, parseOk: parsed.ok }
}

export const getJson = (path) => fetch(path).then(json)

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

export const loadManager = () => getJson('/api/manager')
export const loadBucket = (click) => getJson(`/api/manager/bucket${bucketQuery(click)}`)
export const loadIssue = (key) => getJson(`/api/issue/${encodeURIComponent(key)}`)
export const loadMetrics = () => getJson('/api/metrics')
export const loadMetric = (metricId) => getJson(`/api/metrics/${encodeURIComponent(metricId)}`)
export const loadInvestigation = () => getJson('/api/investigation')
export const loadInvestigationFamily = (familyId) =>
  getJson(`/api/investigation/${encodeURIComponent(familyId)}`)
export const loadPrevention = () => getJson('/api/prevention')
export const loadPreventionAction = (actionId) =>
  getJson(`/api/prevention/${encodeURIComponent(actionId)}`)

export const listenProjectionRefresh = (load) => {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') load()
  })
  new BroadcastChannel('customer-defect-trends').addEventListener('message', (event) => {
    if (event.data?.type === 'overlay-accepted') load()
  })
}
