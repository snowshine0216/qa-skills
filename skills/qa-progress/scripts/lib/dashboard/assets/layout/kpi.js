'use strict'
{
// M2: one KPI card per area — value, numerator/denominator, sparkline and target (prototype P05R1).
const { html } = globalThis.qaCalendarJsonDisplay
const W = 120, H = 30, PAD = 3
const COVERED = ['complete', 'complete-empty']
const RTT_FOOTNOTE = 'Current labels only: an issue whose RTT label was later removed is not counted.'
const finite = value => typeof value === 'number' && Number.isFinite(value)

// Gaps (null) break the line; a point with no neighbour is a dot.
function sparkline(values) {
  if (!Array.isArray(values) || values.length < 2 || !values.some(finite)) return ''
  const max = Math.max(1, ...values.filter(finite))
  const x = index => PAD + index * (W - PAD * 2) / (values.length - 1)
  const y = value => H - PAD - value / max * (H - PAD * 2)
  const runs = values.reduce((all, value, index) => finite(value)
    ? (finite(values[index - 1]) ? [...all.slice(0, -1), [...all.at(-1), index]] : [...all, [index]]) : all, [])
  const path = runs.filter(run => run.length > 1)
    .map(run => run.map((index, at) => `${at ? 'L' : 'M'}${x(index).toFixed(1)} ${y(values[index]).toFixed(1)}`).join(' ')).join(' ')
  const dots = runs.filter(run => run.length === 1).map(([index]) => `<circle cx="${x(index).toFixed(1)}" cy="${y(values[index]).toFixed(1)}" r="1.8"/>`).join('')
  return `<svg class="sparkline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily values, gaps are days without proof">${path ? `<path d="${path}"/>` : ''}${dots}</svg>`
}

function targetText(segments, metricId) {
  const own = (Array.isArray(segments) ? segments : []).filter(segment => segment?.metricId === metricId)
  const values = [...new Set(own.map(segment => segment.target ?? null))]
  if (!values.some(value => value != null)) return 'Target unset'
  return values.length === 1 ? `Target ${values[0]}` : 'Target changed in range · no overall verdict'
}

const stateLabel = point => globalThis.qaCalendarView?.stateLabel?.(point) ?? point?.status ?? 'Unknown'
function coverageText(days) {
  if (days.length === 1) return stateLabel(days[0].rtt)
  const covered = days.filter(day => COVERED.includes(day.rtt?.status)).length
  return `${covered}/${days.length} days complete`
}

const card = ({ area, label, value, unit, ratio, series, target, coverage, footnote = '' }) =>
  `<article class="metric-card kpi-card" data-area-card="${html(area)}"><div class="card-head"><span>${html(label)}</span><span class="kpi-target">${html(target)}</span></div>
  <p class="kpi-value">${html(value)}</p><p class="kpi-unit">${html(unit)}</p><p class="kpi-ratio">${html(ratio)}</p>
  ${sparkline(series)}<p class="kpi-coverage">${html(coverage)}</p>${footnote ? `<p class="footnote">${html(footnote)}</p>` : ''}</article>`

function rttCard(data) {
  const summary = data.mode === 'single-day' ? data.days[0].rtt : data.span.rtt
  const proved = globalThis.qaTrendChart?.proved ?? (status => COVERED.includes(status) || status === 'partial')
  const series = data.days.map(day => proved(day.rtt?.status) ? day.rtt.retainedCount : null)
  return card({ area: 'rtt', label: 'RTT verification', value: summary.retainedCount, unit: 'qualifying issues',
    ratio: `${summary.components?.passed ?? 0} passed / ${summary.denominator ?? 0} verified`,
    series: data.mode === 'single-day' ? [] : series, target: targetText(data.targets, 'rtt-outcomes'),
    coverage: coverageText(data.days), footnote: RTT_FOOTNOTE })
}

const unsupportedLine = area => `<article class="metric-card" data-area-card="${html(area.id)}"><p class="not-set-up" data-setup="${html(area.id)}"><b>${html(area.name)}</b> · Not available · ${html(area.next ?? area.reason)}</p></article>`

const AREA_METRIC = { rtt: 'rtt-outcomes', 'script-fix': 'script-outcomes', rca: 'rca-stages', 'feature-testing': 'feature-execution' }
const shown = (area, metrics) => !AREA_METRIC[area.id] || metrics.includes(AREA_METRIC[area.id])

function areaCard(area, data) {
  if (area.id === 'rca') return globalThis.qaRcaView?.card(data.rca, data.setup) ?? ''
  if (area.id === 'feature-testing') return globalThis.qaFeatureView?.card(data.feature, data.setup) ?? ''
  if (area.status !== 'supported') return unsupportedLine(area)
  if (area.id === 'rtt') return rttCard(data)
  return globalThis.qaScriptView?.card(data.script, data.setup) ?? ''
}

function overview(data, areas, metrics) {
  return areas.filter(area => shown(area, metrics)).map(area => areaCard(area, data)).join('')
}

globalThis.qaKpiCards = { sparkline, targetText, overview, RTT_FOOTNOTE }
}
