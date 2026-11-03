{
const { html, jsonText, primitiveText, record } = globalThis.qaCalendarJsonDisplay
const labels = { complete: 'Complete coverage', 'complete-empty': 'Complete empty',
  partial: 'Partial evidence', unknown: 'Unknown gap' }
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
}
const known = (map, key) => typeof key === 'string' && Object.hasOwn(map, key)
const stateLabel = point => known(labels, point?.status) ? labels[point.status] : jsonText(point?.status, 'Unknown')
function rttFacts(summary) {
  const value = summary.status === 'complete' ? summary.retainedCount :
    `${jsonText(summary.retainedCount)} retained / ${jsonText(summary.status)}`
  return `<p class="big-number">${html(value)}<small>qualifying issues in selected range</small></p>
    <p class="metric-facts">${html(summary.components.passed)} passed · ${html(summary.components.failed)} failed · ${html(summary.components.blocked)} blocked</p>
    <p class="coverage-state state-${html(summary.status)}">${html(stateLabel(summary))}</p>`
}
function areaCard(area, summary) {
  if (area.id === 'rca') return globalThis.qaRcaView?.card(summary) ?? ''
  if (area.id === 'script-fix' && area.status === 'supported') return globalThis.qaScriptView?.card(summary) ?? ''
  if (area.status === 'supported') return `<article class="metric-card" data-area-card="${html(area.id)}">
    <div class="card-head"><span>RTT</span><span>${html(summary.status)}</span></div><h3>${html(area.name)}</h3>
    ${rttFacts(summary)}</article>`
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
    <line class="axis" x1="24" y1="90" x2="336" y2="90"/>${lines}${marks}${labelsHtml}</svg></article>`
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

function dayGroup(day, open, areas, showRtt, metrics) {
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
  const domain = (globalThis.qaQualityView?.dayHtml(day, areas, metrics) ?? '') + (globalThis.qaFeatureView?.dayHtml(day, areas, metrics) ?? '') + (globalThis.qaRcaView?.dayHtml(day, areas, metrics) ?? '') + (globalThis.qaScriptView?.dayHtml(day, areas, metrics) ?? '') + (globalThis.qaPrView?.dayHtml(day, areas, metrics) ?? '')
  const gaps = areas.filter(area => area.id !== 'feature-testing' || metrics.includes('feature-execution')).filter(area => area.id !== 'rtt' && area.status !== 'supported').map(area =>
    `<p class="daily-unavailable"><b>${html(area.name)}</b> · unavailable · ${html(area.unit)}</p>`).join('')
  return `<details class="day-group"${open ? ' open' : ''}><summary><b>${html(day.date)}</b><span>${html(showRtt ? stateLabel(summary) : 'Daily evidence')}</span></summary>
    <div class="day-facts">${rtt}${domain}${gaps || (!rtt && !domain ? '<p>No metrics are visible for this day.</p>' : '')}</div></details>`
}

function observationHtml(envelope) {
  const observedAt = envelope.updatedAt ?? envelope.observedAt
  if (observedAt != null) return `Observed at ${html(observedAt)}`
  if (envelope.observedDate != null) return `Observed date ${html(envelope.observedDate)} (date precision)`
  return 'Observation clock unknown'
}

const qualificationFor = (source, claimIndex) => {
  const sidecar = source?.qualification
  if (sidecar?.schema !== 'qa-progress-calendar-source-qualification/v1' ||
    sidecar.metricId !== 'rtt-outcomes' || !Array.isArray(sidecar.claims)) return null
  const matches = sidecar.claims.filter(item => item?.claimIndex === claimIndex)
  return matches.length === 1 ? matches[0] : null
}

function claimHtml(rawClaim, claimIndex, source) {
  const claim = record(rawClaim) ? rawClaim : null
  const qualification = qualificationFor(source, claimIndex)
  const verified = qualification?.state === 'complete-interval'
  const fields = claim ? `<b>${html(claim.stream, 'unknown')} · ${html(claim.populationKey, 'unknown')}</b>
    <span>Read ${html(claim.read, 'unknown')} · Source-reported historical coverage ${html(claim.historicalCoverage, 'unknown')}</span>
    <span>Observed at ${html(claim.observedAt, 'unknown')} · Knowledge cutoff ${html(claim.knowledgeCutoff, 'unknown')}</span>
    <span>Window ${html(claim.window, 'null')}</span><span>Proof ${html(claim.proofRefs, 'null')}</span>
    <span>Gaps ${html(claim.gaps, 'null')}</span>` : ''
  return `<li><span>Raw claim [${claimIndex}] ${html(rawClaim)}</span>${fields}
    <span>${verified ? 'Verified complete coverage for the declared interval of the RTT verification-event population.' :
      'Does not establish complete coverage for this metric population and interval.'}</span>
    <span>Qualification ${html(qualification?.reason)}</span></li>`
}

function referenceLinks(refs, kind, identity, route, label) {
  if (refs === undefined) return ''
  if (!Array.isArray(refs)) return `<span class="evidence-unavailable">Raw ${kind} references ${html(refs)}</span>`
  return refs.map((ref, index) => record(ref) && primitiveText(ref.path)
    ? `<a href="${route}?${identity}&amp;${kind}=${index}"${route === '/api/evidence' ? ' target="_blank" rel="noopener"' : ''}>${label} · ${html(ref.path)}</a>`
    : `<span class="evidence-unavailable">Raw ${kind} [${index}] ${html(ref)}</span>`).join('')
}

function evidenceLinks(source, envelope) {
  if (source.evidenceAvailable === false) return '<span class="evidence-unavailable">Evidence unavailable for this exact retained candidate.</span>'
  if (![source.id, source.path, source.sha256].every(primitiveText)) {
    return `<span class="evidence-unavailable">Evidence identity unavailable · ${html({ id: source.id, path: source.path, sha256: source.sha256 })}</span>`
  }
  const identity = `id=${encodeURIComponent(source.id)}&amp;sourcePath=${encodeURIComponent(source.path)}&amp;sourceSha256=${encodeURIComponent(source.sha256)}`
  return `<a href="/api/evidence?${identity}" target="_blank" rel="noopener">Inspect immutable source</a>${referenceLinks(envelope.inputs, 'input', identity, '/api/evidence', 'Upstream evidence')}${referenceLinks(envelope.downloads, 'artifact', identity, '/api/download', 'Retained package')}`
}

function diagnosticHtml(item) {
  const value = record(item) ? item : null
  return `<li><span>Raw diagnostic ${html(item)}</span><b>${html(value?.code, 'COVERAGE_DIAGNOSTIC_INVALID')}</b> · ${html(value?.action, 'No action recorded.')}</li>`
}

function sourceHtml(source) {
  const envelope = record(source.envelope) ? source.envelope : {}
  const coverage = record(source.coverage) ? source.coverage : null
  const claims = Array.isArray(coverage?.claims) ? coverage.claims : []
  const diagnostics = Array.isArray(coverage?.diagnostics) ? coverage.diagnostics : []
  const qualified = Array.isArray(source.qualification?.diagnostics) ? source.qualification.diagnostics : []
  const rawClaims = coverage && Object.hasOwn(coverage, 'claims') && !Array.isArray(coverage.claims)
    ? `<p>Raw claims container ${html(coverage.claims)}</p>` : ''
  const rawDiagnostics = coverage && Object.hasOwn(coverage, 'diagnostics') &&
    !Array.isArray(coverage.diagnostics)
    ? `<p>Raw diagnostics container ${html(coverage.diagnostics)}</p>` : ''
  const rawCoverage = !coverage || coverage.schema !== 'qa-progress-calendar-coverage/v1'
    ? `<p>Raw coverage container ${html(source.coverage, 'null')}</p>` : ''
  return `<details class="source"><summary>${html(source.id)} · ${html(source.path)}</summary><div class="source-body">
    <p>${observationHtml(envelope)}</p><p>SHA-256 ${html(source.sha256)}</p>${rawCoverage}${rawClaims}${rawDiagnostics}
    <ul class="coverage-claims">${claims.map((claim, index) => claimHtml(claim, index, source)).join('') || '<li>No recognized coverage claim.</li>'}</ul>
    <ul class="coverage-diagnostics">${[...diagnostics, ...qualified].map(diagnosticHtml).join('') || '<li>No additional coverage diagnostic.</li>'}</ul>
    <nav class="source-links" aria-label="Retained source evidence">${evidenceLinks(source, envelope)}</nav></div></details>`
}

function untimedHtml(records) {
  const selectionButton = globalThis.qaRecordView?.selectionButton
  if (!selectionButton) return records.map(item => `<article class="untimed-item"><b>${html(item.key)}</b><span>${html(item.eligibility?.reason)}</span></article>`).join('')
  return records.map(item => selectionButton(item, null, 'untimed-choice')).join('')
}

function render(data, visibility, document) {
  globalThis.qaTargetsView?.render(data, document)
  const areas = data.areas.filter(area => visibility.areas.includes(area.id))
  globalThis.qaScriptView?.render(data.script, document, areas.some(area => area.id === 'script-fix') && visibility.metrics.includes('script-outcomes'))
  globalThis.qaPrView?.render(data.pr, document, areas.some(area => area.id === 'script-fix') && visibility.metrics.includes('pr-measures'))
  globalThis.qaRcaView?.render(data.rca, document, areas.some(area => area.id === 'rca') && visibility.metrics.includes('rca-membership'), areas.some(area => area.id === 'rca') && visibility.metrics.includes('rca-stages'))
  globalThis.qaFeatureView?.render(data.feature, document, areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('feature-execution'))
  globalThis.qaQualityView?.render(data.quality, data.attribution, document, areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('candidate-quality'), areas.some(area => area.id === 'feature-testing') && visibility.metrics.includes('issue-attribution'))
  const showRtt = visibility.metrics.includes('rtt-outcomes')
  const rangePanel = document.getElementById('rtt-range')
  if (rangePanel) rangePanel.hidden = !showRtt || !areas.some(area => area.id === 'rtt')
  globalThis.qaRttView?.render(data.rtt, document)
  document.getElementById('mode-heading').innerHTML = `<div><span>${data.mode === 'single-day' ? 'Single-day overview' : 'Multi-day trend'}</span>
    <h2>${html(data.days[0].date)}${data.days.length > 1 ? ` → ${html(data.days.at(-1).date)}` : ''}</h2></div><p>${data.days.length} calendar day${data.days.length === 1 ? '' : 's'}</p>`
  document.getElementById('overview').innerHTML = data.mode === 'single-day'
    ? areas.filter(area => area.id !== 'feature-testing' || visibility.metrics.includes('feature-execution')).filter(area => area.id !== 'rca' || visibility.metrics.includes('rca-stages')).filter(area => (area.id !== 'rtt' || showRtt) && (area.id !== 'script-fix' || visibility.metrics.includes('script-outcomes'))).map(area => area.id === 'feature-testing' ? globalThis.qaFeatureView?.card(data.feature) ?? '' : areaCard(area, area.id === 'rtt' ? data.days[0].rtt : area.id === 'rca' ? data.rca : data.script)).join('') : ''
  document.getElementById('trends').innerHTML = data.mode === 'multi-day'
    ? areas.filter(area => area.id !== 'feature-testing' || visibility.metrics.includes('feature-execution')).filter(area => area.id !== 'rtt' && (area.id !== 'script-fix' || visibility.metrics.includes('script-outcomes'))).filter(area => area.id !== 'rca' || visibility.metrics.includes('rca-stages')).map(area => area.id === 'feature-testing' ? globalThis.qaFeatureView?.trends(data.feature) ?? '' : area.id === 'rca' ? globalThis.qaRcaView?.trends(data.rca) ?? '' : areaCard(area, data.script)).join('') +
      (areas.some(area => area.id === 'rtt') && showRtt ? chart(data) : '') : ''
  if (areas.some(area => area.id === 'feature-testing') && globalThis.qaQualityView) {
    const target = document.getElementById(data.mode === 'single-day' ? 'overview' : 'trends')
    if (visibility.metrics.includes('candidate-quality')) target.insertAdjacentHTML('beforeend', data.mode === 'single-day' ? globalThis.qaQualityView.card(data.quality) : globalThis.qaQualityView.trends(data.quality, false))
    if (visibility.metrics.includes('issue-attribution')) target.insertAdjacentHTML('beforeend', data.mode === 'single-day' ? globalThis.qaQualityView.issueCard(data.attribution) : globalThis.qaQualityView.trends(data.attribution, true))
  }
  document.getElementById('daily-groups').innerHTML = data.days
    .map((day, index) => dayGroup(day, index === 0, areas, showRtt, visibility.metrics)).join('')
  document.getElementById('untimed').innerHTML = data.untimed.length
    ? untimedHtml(data.untimed) : '<p class="empty">No untimed qualifying issues in selected range.</p>'
  document.getElementById('sources').innerHTML = data.sources.map(sourceHtml).join('') || '<p class="empty">No retained source envelopes.</p>'
}

globalThis.qaCalendarView = { render }
}
