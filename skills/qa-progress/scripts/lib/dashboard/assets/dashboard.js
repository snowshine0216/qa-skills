(() => {
const { escape, sourceHtml } = globalThis.qaReviewRenderer
const view = globalThis.qaProgressOverview
const element = id => document.getElementById(id)
const form = element('filters')
let request = 0
function renderGaps(data) {
  element('gaps').innerHTML = `<details class="gap-groups"><summary>${(data.gaps ?? []).length} review gaps · expand actions & affected items</summary>${(data.gaps ?? []).map(gap => `<article><h3>${escape(gap.sourceId)} · ${escape(gap.code)}</h3><p>${escape(gap.message)}</p><p><strong>Next action:</strong> ${escape(gap.action)}</p><p><strong>Affected keys / runs:</strong> ${escape((gap.keys ?? []).join(', ') || 'Source coverage; exact membership unknown')}</p></article>`).join('')}</details>`
  element('sources').innerHTML = (data.sources ?? []).map(sourceHtml).join('') + ((data.rejected ?? []).length ? `<pre>Rejected inputs: ${escape(JSON.stringify(data.rejected, null, 2))}</pre>` : '')
}
function render(data, retained, associations, params) {
  const events = view.timed(data.items), backlog = view.untimed(data.items)
  element('window').textContent = view.windowLabel(params.get('period'), data.window)
  element('status').textContent = `${events.length} timed records in selected window · ${backlog.length} untimed known items in separate backlog · ${data.sources.length} retained sources. Event totals remain source-qualified.`
  element('overview').innerHTML = view.tableHtml(data, params.get('stream'), associations.items, params.get('search'))
  element('selected-items').innerHTML = view.recordList(events, 'No timed records match this window. Outcome totals remain unavailable where coverage is incomplete.')
  element('backlog').innerHTML = `<p class="backlog-count">${backlog.length} untimed known items · not selected-window activity</p>${view.recordList(backlog, 'No untimed known items match the stream and search.')}`
  element('retained-items').innerHTML = view.retainedHtml(retained)
  renderGaps(data)
  document.title = `AI Validation Metrics · ${view.periods[params.get('period')]}`
}
async function read(params) {
  const response = await fetch(`/api/items?${params}`)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Request failed')
  return data
}
async function sourceItems(source) {
  try {
    const response = await fetch(`/api/evidence?id=${encodeURIComponent(source.id)}`)
    if (!response.ok) return []
    const evidence = await response.json()
    return (evidence.items ?? []).map(item => ({ ...item, intakeSourceId: source.id }))
  } catch { return [] }
}
async function sourceAssociations(window, sources, retainedItems) {
  const linked = new Set(view.observations(retainedItems).map(item => item.intakeSourceId).filter(Boolean))
  const start = Date.parse(window?.start)
  if (!Number.isFinite(start)) return retainedItems
  const missing = sources.filter(source => source.type === 'item-snapshot' &&
    Date.parse(source.updatedAt) < start && !linked.has(source.id))
  const recovered = await Promise.all(missing.map(sourceItems))
  return [...retainedItems, ...recovered.flat()]
}
async function load() {
  if (!form.reportValidity()) return
  const sequence = ++request
  const params = new URLSearchParams(['period', 'date', 'stream', 'search'].map(key => [key, element(key).value]))
  const retainedParams = new URLSearchParams(params)
  retainedParams.set('period', 'all')
  const associationParams = new URLSearchParams(retainedParams)
  associationParams.delete('stream')
  associationParams.delete('search')
  element('status').textContent = 'Loading selected window…'
  document.querySelector('main').setAttribute('aria-busy', 'true')
  try {
    const [data, retained, associations] = await Promise.all([read(params), read(retainedParams), read(associationParams)])
    if (sequence !== request) return
    const associatedItems = await sourceAssociations(data.window, associations.sources, associations.items)
    if (sequence !== request) return
    render(data, retained, { items: associatedItems }, params)
  } catch (error) {
    if (sequence !== request) return
    element('status').textContent = `Dashboard unavailable: ${error.message}. Previous results cleared; retry by changing a filter.`
    for (const id of ['overview', 'selected-items', 'backlog', 'retained-items', 'gaps', 'sources']) element(id).replaceChildren()
    element('window').textContent = 'Selected window unavailable'
  } finally {
    if (sequence === request) document.querySelector('main').setAttribute('aria-busy', 'false')
  }
}
function selectPeriod(period) {
  element('period').value = period
  for (const button of document.querySelectorAll('[data-period]')) {
    const active = button.dataset.period === period
    button.classList.toggle('on', active)
    button.setAttribute('aria-pressed', String(active))
  }
  load()
}
function moveDate(direction) {
  const date = new Date(`${element('date').value}T00:00:00Z`)
  if (!Number.isFinite(+date)) return
  const period = element('period').value
  if (period === 'daily' || period === 'week') date.setUTCDate(date.getUTCDate() + direction * (period === 'daily' ? 1 : 7))
  else { date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + direction * (period === 'month' ? 1 : 3)) }
  element('date').value = date.toISOString().slice(0, 10)
  load()
}
form.addEventListener('submit', event => { event.preventDefault(); load() })
form.addEventListener('change', load)
element('search').addEventListener('input', load)
for (const button of document.querySelectorAll('[data-period]')) button.addEventListener('click', () => selectPeriod(button.dataset.period))
element('previous').addEventListener('click', () => moveDate(-1))
element('next').addEventListener('click', () => moveDate(1))
element('overview').addEventListener('click', event => {
  const button = event.target.closest('[data-stream]')
  if (!button) return
  const detail = element(`detail-${button.dataset.stream}`)
  detail.hidden = !detail.hidden
  button.setAttribute('aria-expanded', String(!detail.hidden))
  button.textContent = button.textContent.replace(/^[▸▾]/, detail.hidden ? '▸' : '▾')
})
element('date').value = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
load()
})()
