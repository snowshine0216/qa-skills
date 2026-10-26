(() => {
const { escape, itemHtml } = globalThis.qaReviewRenderer
const names = { rtt: 'RTT verification', 'script-fix': 'Script fix', rca: 'RCA', 'feature-testing': 'Feature testing (TC)' }
const periods = { daily: 'Daily', week: 'Weekly', month: 'Monthly', quarter: 'Quarterly' }
const timed = items => items.filter(item => item.eventTime)
const untimed = items => items.filter(item => !item.eventTime)
const observations = items => items.flatMap(item => [item, ...observations(item.revisions ?? [])])
const finiteNumber = value => typeof value === 'number' && Number.isFinite(value)
const count = value => finiteNumber(value) ? escape(value) : 'unavailable'
const text = (value, fallback) => typeof value === 'string' && value.trim() ? value : fallback
const records = value => Array.isArray(value) ? value.filter(row => row && typeof row === 'object' && !Array.isArray(row)) : []
function timestamp(value) {
  if (typeof value !== 'string') return NaN
  const normalized = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(normalized)) return NaN
  const [year, month, day, hour] = [value.slice(0, 4), value.slice(5, 7), value.slice(8, 10), value.slice(11, 13)].map(Number)
  const calendar = new Date(Date.UTC(year, month - 1, day))
  if (year < 1000 || calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day || hour >= 24) return NaN
  return Date.parse(normalized)
}
function reportModel(model, source) {
  const metrics = Object.fromEntries(['handled', 'succeeded', 'failed', 'blocked'].map(name => [name, finiteNumber(model[name]) ? model[name] : null]))
  return { ...metrics, state: text(model.state, 'unavailable'), quality: text(model.quality, 'Quality unavailable; feature Wilson interval unavailable'),
    details: model.details, reportSource: source }
}
function shanghai(instant) {
  const date = new Date(timestamp(instant))
  if (!Number.isFinite(+date)) return 'unknown'
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date) + ' UTC+8'
}
function windowLabel(period, window) {
  return window ? `${periods[period]} window: [${shanghai(window.start)}, ${shanghai(window.end)}) · Asia/Shanghai · start inclusive, end exclusive`
    : 'Selected window unavailable'
}
function exactReports(sources, window, stream) {
  if (!window) return []
  return sources.filter(source => source.type === 'daily-report' &&
    timestamp(source.window?.start) === timestamp(window.start) && timestamp(source.window?.end) === timestamp(window.end))
    .flatMap(source => records(source.streams).filter(model => model.id === stream).map(model => ({ source, model })))
}
function sourceBadge(sources, stream, window, items, associationItems) {
  const sourceIds = observations([...items, ...associationItems]).filter(item => item.stream === stream).map(item => item.intakeSourceId)
  const relevant = sources.filter(source => sourceIds.includes(source.id) || records(source.streams).some(model => model.id === stream) ||
    records(source.coverage).some(row => row.sourceId === stream))
  if (!relevant.length) return '<span class="state">Freshness unknown</span>'
  const times = relevant.map(source => timestamp(source.updatedAt)).filter(Number.isFinite)
  if (!times.length) return '<span class="state">Freshness unknown</span>'
  return Math.max(...times) < timestamp(window?.start) ? '<span class="state state-partial" title="Latest source observation predates the selected window">Stale observation</span>' : ''
}
function supportedModel(data, stream) {
  const reports = exactReports(data.sources, data.window, stream)
  if (reports.length === 1) return reportModel(reports[0].model, reports[0].source)
  return { state: 'unavailable', handled: null, succeeded: null, failed: null, blocked: null,
    quality: reports.length > 1 ? 'Multiple matching reports; totals unresolved' : 'Outcome coverage incomplete; totals unavailable' }
}
function success(model) {
  if (!finiteNumber(model.succeeded)) return 'unavailable'
  const percent = finiteNumber(model.handled) && model.handled > 0 ? ` (${Math.round(model.succeeded / model.handled * 100)}%)` : ''
  return `${count(model.succeeded)}${percent}`
}
function supportedDetail(detail) {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return false
  return typeof (detail.item ?? detail.key) === 'string' && typeof (detail.time ?? detail.eventTime) === 'string' &&
    Number.isFinite(timestamp(detail.time ?? detail.eventTime)) && typeof detail.outcome === 'string' &&
    (detail.reason == null || typeof detail.reason === 'string')
}
const detailIdentity = item => JSON.stringify([item.key, timestamp(item.eventTime), item.outcome])
function detailNotice(model) {
  if (model.details == null || (Array.isArray(model.details) && model.details.every(supportedDetail))) return ''
  return '<p class="empty">Frozen report details unavailable for unsupported entries; retained event records are shown below.</p>'
}
function issueItems(data, stream, model, search) {
  const retained = timed(data.items).filter(item => item.stream === stream && ['failed', 'false-alarm', 'blocked'].includes(item.outcome))
  const identities = new Set(retained.map(detailIdentity))
  const source = model.reportSource
  const reportItems = (Array.isArray(model.details) ? model.details : []).filter(supportedDetail).flatMap(detail => {
    const eventTime = detail.time ?? detail.eventTime
    const time = timestamp(eventTime)
    if (!Number.isFinite(time) || time < timestamp(data.window?.start) || time >= timestamp(data.window?.end) ||
      !['failed', 'false-alarm', 'blocked'].includes(detail.outcome)) return []
    const item = { key: detail.item ?? detail.key, stream, kind: 'daily-report detail', eventTime, outcome: detail.outcome, reason: detail.reason,
      intakeSourceId: source?.id, sourceId: source?.id, sourceSha256: source?.sha256, sourceRef: source?.path, observedAt: source?.updatedAt }
    if (search && !JSON.stringify(item).toLowerCase().includes(search.toLowerCase())) return []
    const identity = detailIdentity(item)
    if (identities.has(identity)) return []
    identities.add(identity)
    return [item]
  })
  return [...retained, ...reportItems]
}
function streamRow(data, stream, associationItems, search) {
  const model = supportedModel(data, stream)
  const issues = issueItems(data, stream, model, search)
  const details = detailNotice(model) + (issues.length ? issues.map(item => itemHtml(item)).join('') : '<p>No retained failed or blocked event records in this window. Coverage may be incomplete.</p>')
  return `<tr class="row"><td><button class="stream-toggle" type="button" data-stream="${stream}" aria-expanded="false" aria-controls="detail-${stream}">▸ ${names[stream]}</button><div class="stream-state"><span class="state state-${escape(model.state)}">${escape(model.state)}</span> ${sourceBadge(data.sources, stream, data.window, data.items, associationItems)}</div></td><td class="handled">${count(model.handled)}</td><td>${success(model)}</td><td class="fail">${count(model.failed)}</td><td class="block">${count(model.blocked)}</td><td class="trend-unavailable">unavailable</td><td class="quality">${escape(model.quality ?? 'Quality unavailable; feature Wilson interval unavailable')}</td></tr><tr id="detail-${stream}" class="detail" hidden><td colspan="7"><h3>Failed / blocked selected-window records</h3>${details}</td></tr>`
}
function tableHtml(data, stream, associationItems = [], search = '') {
  const streams = Object.keys(names).filter(id => !stream || id === stream)
  return `<div class="table-scroll"><table class="streams"><thead><tr>${['Stream', 'Handled', 'Succeeded', 'Failed', 'Blocked', '6-week trend', 'Quality'].map(name => `<th scope="col">${name}</th>`).join('')}</tr></thead><tbody>${streams.map(id => streamRow(data, id, associationItems, search)).join('')}</tbody></table></div>`
}
function recordList(items, empty) {
  return items.length ? items.map(item => itemHtml(item)).join('') : `<p class="empty">${empty}</p>`
}
function retainedHtml(data) {
  return Object.keys(names).filter(stream => data.items.some(item => item.stream === stream)).map(stream => {
    const rows = data.items.filter(item => item.stream === stream)
    const summary = stream === 'script-fix' ? globalThis.qaReviewRenderer.automationSummaryHtml(data.automationSummary) : ''
    return `<section><h3>${names[stream]} · ${rows.length} retained known items</h3>${summary}${recordList(rows, '')}</section>`
  }).join('') || '<p class="empty">No retained evidence matches the stream and search.</p>'
}
globalThis.qaProgressOverview = { timed, untimed, observations, shanghai, windowLabel, tableHtml, recordList, retainedHtml, periods }
})()
