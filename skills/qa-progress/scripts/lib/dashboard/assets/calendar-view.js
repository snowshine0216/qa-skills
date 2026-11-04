{
const { html, jsonText } = globalThis.qaCalendarJsonDisplay
const { sourceHtml } = globalThis.qaCalendarSources
const labels = { complete: 'Complete coverage', 'complete-empty': 'Complete empty',
  partial: 'Partial evidence', unknown: 'Unknown gap', 'not-synced': 'Not synced · Sync this range' }
const RTT_FOOTNOTE = 'Current labels only: an issue whose RTT label was later removed is not counted.'
const reasons = {
  COVERAGE_OBSERVATION_AMBIGUOUS: 'Competing retained evidence observations cannot be ordered.',
  CURRENT_COVERAGE_PARTIAL: 'Current retained evidence does not establish complete coverage.',
  COVERAGE_INTERVAL_UNLOCATABLE: 'A possibly relevant retained claim has no usable interval.',
  COVERAGE_INTERVAL_GAP: 'Current retained evidence leaves part of this day unproved.',
  COVERAGE_UNPROVEN: 'No authoritative retained proof establishes coverage for this day.',
  COVERAGE_POPULATION_NARROWER: 'Retained evidence covers a narrower population than this metric.',
  UNTIMED_POPULATION_MEMBER: 'An untimed retained member prevents a complete daily total.',
  TIMED_EXCLUDED_POPULATION_MEMBER: 'Excluded timed evidence prevents a complete daily total.',
  UNRESOLVED_OUTCOME_MEMBER: 'A retained member has no recognized effective outcome.',
  ZERO_DENOMINATOR: 'Coverage is complete, but no retained verification record is in the denominator.',
  EXHAUSTIVE_POPULATION_PROVEN: 'Authoritative retained proof covers this metric population and day.',
  CURRENT_LABEL_READ_COMPLETE: 'A complete current-label Jira read covers this day.',
  SYNCED_THROUGH: 'The latest complete Jira read covers this day up to its read time; Sync again for the rest.',
  NOT_SYNCED: 'No complete Jira read covers this day yet; Sync this range.',
}
const known = (map, key) => typeof key === 'string' && Object.hasOwn(map, key)
// D6: a day the latest read reached part-way says how far it reached, in Shanghai wall time.
const shanghaiClock = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(11, 16)
const syncedThrough = point => point?.reason === 'SYNCED_THROUGH' && typeof point.coverage?.syncedThrough === 'string' &&
  Number.isFinite(Date.parse(point.coverage.syncedThrough)) ? `Synced through ${shanghaiClock(point.coverage.syncedThrough)}` : null
const stateLabel = point => syncedThrough(point) ??
  (known(labels, point?.status) ? labels[point.status] : jsonText(point?.status, 'Unknown'))
function rttFacts(summary) {
  const value = summary.status === 'complete' ? summary.retainedCount :
    `${jsonText(summary.retainedCount)} retained / ${jsonText(summary.status)}`
  return `<p class="big-number">${html(value)}<small>qualifying issues in selected range</small></p>
    <p class="metric-facts">${html(summary.components.passed)} passed · ${html(summary.components.failed)} failed · ${html(summary.components.blocked)} blocked</p>
    <p class="coverage-state state-${html(summary.status)}">${html(stateLabel(summary))}</p>`
}
function areaCard(area, summary, setup) {
  if (area.id === 'rca') return globalThis.qaRcaView?.card(summary, setup) ?? ''
  if (area.id === 'script-fix' && area.status === 'supported') return globalThis.qaScriptView?.card(summary, setup) ?? ''
  if (area.status === 'supported') return `<article class="metric-card" data-area-card="${html(area.id)}">
    <div class="card-head"><span>RTT</span><span>${html(summary.status)}</span></div><h3>${html(area.name)}</h3>
    ${rttFacts(summary)}${area.id === 'rtt' ? `<p class="footnote">${html(RTT_FOOTNOTE)}</p>` : ''}</article>`
  return `<article class="metric-card unavailable" data-area-card="${html(area.id)}"><div class="card-head"><span>UNAVAILABLE</span></div>
    <h3>${html(area.name)}</h3><p class="big-number">—<small>${html(area.unit)}</small></p>
    <p>${html(area.reason)}</p><p class="next-action">Next: ${html(area.next)}</p></article>`
}
function chart(data) {
  const values = data.days.map(day => day.rtt.retainedCount)
  const max = Math.max(1, ...values.filter(value => value != null))
  const points = values.map((value, index) => ({ value,
    x: 24 + index * (312 / Math.max(values.length - 1, 1)),
    y: value == null ? null : 90 - value / max * 62 }))
  const lines = points.slice(1).map((point, index) => point.y == null || points[index].y == null ? '' :
    `<line x1="${points[index].x}" y1="${points[index].y}" x2="${point.x}" y2="${point.y}"/>`).join('')
  const marks = points.map((point, index) => point.y == null ? '' :
    `<circle cx="${point.x}" cy="${point.y}" r="4"><title>${html(data.days[index].date)}: ${html(point.value)} retained records</title></circle>`).join('')
  const labelsHtml = points.map((point, index) => `<text x="${point.x}" y="111" text-anchor="middle">${html(data.days[index].date.slice(5))}</text>`).join('')
  const description = data.days.map(day => `${jsonText(day.date)}: ${stateLabel(day.rtt)}, ${jsonText(day.rtt.retainedCount)} retained`).join('; ')
  return `<article class="trend-chart" data-area-card="rtt"><header><h3>RTT verification</h3><span>qualifying issues in selected range</span></header>
    <svg viewBox="0 0 360 118" role="img" aria-label="RTT daily qualifying issues in selected range"><desc>${html(description)}</desc>
    <line class="axis" x1="24" y1="90" x2="336" y2="90"/>${lines}${marks}${labelsHtml}</svg><p class="footnote">${html(RTT_FOOTNOTE)}</p></article>`
}

function reasonHtml(code) {
  const message = known(reasons, code) ? reasons[code] :
    `Inspect retained source details for current qualification ${jsonText(code, 'unavailable')}.`
  return `<p class="current-reason"><b>Current qualification</b> · ${html(message)} <span>(${html(code)})</span></p>`
}

function currentReasons(summary) {
  const codes = [summary.reason, summary.coverage?.reason]
    .filter((code, index, all) => code !== undefined && all.indexOf(code) === index)
  return codes.map(reasonHtml).join('')
}

function listItems(items) {
  return Array.isArray(items) ? items.map(item => `<li>${html(item?.id)} · ${html(item?.reason)}</li>`).join('') : ''
}

function dayGroup(day, open, areas, showRtt, metrics, setup) {
  const summary = day.rtt
  const exclusions = listItems(summary.exclusions)
  const unresolved = listItems(summary.unresolved)
  const age = summary.coverage?.lastCompleteAge
  const history = summary.coverage?.lastComplete
    ? `<p>Historical complete coverage for ${html(day.date)} as of ${html(summary.coverage.lastComplete)}. Current retained records are shown. ${age
      ? `Age at latest known observation ${html(age.days)} day${age.days === 1 ? '' : 's'} (${html(age.referenceObservedAt)}).`
      : 'Age unavailable.'}</p>` : ''
  const ids = Array.isArray(summary.recordIds) ? summary.recordIds.map(id => jsonText(id)).join(', ') : jsonText(summary.recordIds, 'none')
  const rtt = showRtt && areas.some(area => area.id === 'rtt')
    ? `${rttFacts(summary)}<p>Contributing records: ${html(ids || 'none')}</p>${currentReasons(summary)}${history}
      ${exclusions ? `<h3>Excluded evidence</h3><ul>${exclusions}</ul>` : ''}
      ${unresolved ? `<h3>Unresolved outcomes</h3><ul>${unresolved}</ul>` : ''}` : ''
  const domain = (globalThis.qaQualityView?.dayHtml(day, areas, metrics, setup) ?? '') + (globalThis.qaFeatureView?.dayHtml(day, areas, metrics, setup) ?? '') + (globalThis.qaRcaView?.dayHtml(day, areas, metrics, setup) ?? '') + (globalThis.qaScriptView?.dayHtml(day, areas, metrics, setup) ?? '') + (globalThis.qaPrView?.dayHtml(day, areas, metrics) ?? '')
  const gaps = areas.filter(area => area.id !== 'feature-testing' || metrics.includes('feature-execution')).filter(area => area.id !== 'rtt' && area.status !== 'supported').map(area =>
    `<p class="daily-unavailable"><b>${html(area.name)}</b> · unavailable · ${html(area.unit)}</p>`).join('')
  return `<details class="day-group"${open ? ' open' : ''}><summary><b>${html(day.date)}</b><span>${html(showRtt ? stateLabel(summary) : 'Daily evidence')}</span></summary>
    <div class="day-facts">${rtt}${domain}${gaps || (!rtt && !domain ? '<p>No metrics are visible for this day.</p>' : '')}</div></details>`
}

function untimedHtml(records) {
  const selectionButton = globalThis.qaRecordView?.selectionButton
  if (!selectionButton) return records.map(item => `<article class="untimed-item"><b>${html(item.key)}</b><span>${html(item.eligibility?.reason)}</span></article>`).join('')
  return records.map(item => selectionButton(item, null, 'untimed-choice')).join('')
}

function render(data, visibility, document) {
  globalThis.qaTargetsView?.render(data, document)
  const areas = data.areas.filter(area => visibility.areas.includes(area.id))
  globalThis.qaScriptView?.render(data.script, document, areas.some(area => area.id === 'script-fix') && visibility.metrics.includes('script-outcomes'), data.setup)
  globalThis.qaPrView?.render(data.pr, document, areas.some(area => area.id === 'script-fix') && visibility.metrics.includes('pr-measures'))
  globalThis.qaRcaView?.render(data.rca, document, areas.some(area => area.id === 'rca') && visibility.metrics.includes('rca-membership'), areas.some(area => area.id === 'rca') && visibility.metrics.includes('rca-stages'), data.setup)
  globalThis.qaFeatureView?.render(data.feature, document, areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('feature-execution'), data.setup)
  globalThis.qaQualityView?.render(data.quality, data.attribution, document, areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('candidate-quality'), areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('issue-attribution'), data.setup)
  const showRtt = visibility.metrics.includes('rtt-outcomes')
  const rangePanel = document.getElementById('rtt-range')
  if (rangePanel) rangePanel.hidden = !showRtt || !areas.some(area => area.id === 'rtt')
  globalThis.qaRttView?.render(data.rtt, document)
  document.getElementById('mode-heading').innerHTML = `<div><span>${data.mode === 'single-day' ? 'Single-day overview' : 'Multi-day trend'}</span>
    <h2>${html(data.days[0].date)}${data.days.length > 1 ? ` → ${html(data.days.at(-1).date)}` : ''}</h2></div><p>${data.days.length} calendar day${data.days.length === 1 ? '' : 's'}</p>`
  document.getElementById('overview').innerHTML = data.mode === 'single-day'
    ? areas.filter(area => area.id !== 'feature-testing' || visibility.metrics.includes('feature-execution')).filter(area => area.id !== 'rca' || visibility.metrics.includes('rca-stages')).filter(area => (area.id !== 'rtt' || showRtt) && (area.id !== 'script-fix' || visibility.metrics.includes('script-outcomes'))).map(area => area.id === 'feature-testing' ? globalThis.qaFeatureView?.card(data.feature, data.setup) ?? '' : areaCard(area, area.id === 'rtt' ? data.days[0].rtt : area.id === 'rca' ? data.rca : data.script, data.setup)).join('') : ''
  document.getElementById('trends').innerHTML = data.mode === 'multi-day'
    ? areas.filter(area => area.id !== 'feature-testing' || visibility.metrics.includes('feature-execution')).filter(area => area.id !== 'rtt' && (area.id !== 'script-fix' || visibility.metrics.includes('script-outcomes'))).filter(area => area.id !== 'rca' || visibility.metrics.includes('rca-stages')).map(area => area.id === 'feature-testing' ? globalThis.qaFeatureView?.trends(data.feature, data.setup) ?? '' : area.id === 'rca' ? globalThis.qaRcaView?.trends(data.rca, data.setup) ?? '' : areaCard(area, data.script, data.setup)).join('') +
      (areas.some(area => area.id === 'rtt') && showRtt ? chart(data) : '') : ''
  if (areas.some(area => area.id === 'feature-testing') && globalThis.qaQualityView) {
    const target = document.getElementById(data.mode === 'single-day' ? 'overview' : 'trends')
    if (visibility.metrics.includes('candidate-quality')) target.insertAdjacentHTML('beforeend', data.mode === 'single-day' ? globalThis.qaQualityView.card(data.quality, data.setup) : globalThis.qaQualityView.trends(data.quality, false, data.setup))
    if (visibility.metrics.includes('issue-attribution')) target.insertAdjacentHTML('beforeend', data.mode === 'single-day' ? globalThis.qaQualityView.issueCard(data.attribution) : globalThis.qaQualityView.trends(data.attribution, true))
  }
  document.getElementById('daily-groups').innerHTML = data.days
    .map((day, index) => dayGroup(day, index === 0, areas, showRtt, visibility.metrics, data.setup)).join('')
  document.getElementById('untimed').innerHTML = data.untimed.length
    ? untimedHtml(data.untimed) : '<p class="empty">No untimed qualifying issues in selected range.</p>'
  document.getElementById('sources').innerHTML = data.sources.map(sourceHtml).join('') || '<p class="empty">No retained source envelopes.</p>'
}

globalThis.qaCalendarView = { render }
}
