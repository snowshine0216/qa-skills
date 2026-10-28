(() => {
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

const stateLabel = point => ({ complete: 'Complete coverage', 'complete-empty': 'Complete empty',
  partial: 'Partial evidence', unknown: 'Unknown gap' })[point.status] ?? point.status

function rttFacts(summary) {
  const value = summary.status === 'complete' ? summary.retainedCount :
    `${summary.retainedCount} retained / ${summary.status}`
  return `<p class="big-number">${escape(value)}<small>retained verification records</small></p>
    <p class="metric-facts">${summary.components.passed} passed · ${summary.components.failed} failed · ${summary.components.blocked} blocked</p>
    <p class="coverage-state state-${escape(summary.status)}">${escape(stateLabel(summary))}</p>`
}

function areaCard(area, summary) {
  if (area.status === 'supported') return `<article class="metric-card" data-area-card="${area.id}">
    <div class="card-head"><span>RTT</span><span>${escape(summary.status)}</span></div><h3>${area.name}</h3>
    ${rttFacts(summary)}</article>`
  return `<article class="metric-card unavailable" data-area-card="${area.id}"><div class="card-head"><span>UNAVAILABLE</span></div>
    <h3>${escape(area.name)}</h3><p class="big-number">—<small>${escape(area.unit)}</small></p>
    <p>${escape(area.reason)}</p><p class="next-action">Next: ${escape(area.next)}</p></article>`
}

function chart(data) {
  const values = data.days.map(day => ['complete', 'complete-empty'].includes(day.rtt.status)
    ? day.rtt.retainedCount : null)
  const max = Math.max(1, ...values.filter(value => value != null))
  const points = values.map((value, index) => ({ value,
    x: 24 + index * (312 / Math.max(values.length - 1, 1)),
    y: value == null ? null : 90 - value / max * 62 }))
  const lines = points.slice(1).map((point, index) => point.y == null || points[index].y == null ? '' :
    `<line x1="${points[index].x}" y1="${points[index].y}" x2="${point.x}" y2="${point.y}"/>`).join('')
  const marks = points.map((point, index) => point.y == null ? '' :
    `<circle cx="${point.x}" cy="${point.y}" r="4"><title>${data.days[index].date}: ${point.value} retained records</title></circle>`).join('')
  const labels = points.map((point, index) => `<text x="${point.x}" y="111" text-anchor="middle">${data.days[index].date.slice(5)}</text>`).join('')
  const description = data.days.map(day => `${day.date}: ${stateLabel(day.rtt)}, ${day.rtt.retainedCount} retained`).join('; ')
  return `<article class="trend-chart" data-area-card="rtt"><header><h3>RTT verification</h3><span>retained verification records</span></header>
    <svg viewBox="0 0 360 118" role="img" aria-label="RTT daily retained verification records"><desc>${escape(description)}</desc>
    <line class="axis" x1="24" y1="90" x2="336" y2="90"/>${lines}${marks}${labels}</svg></article>`
}

function dayGroup(day, open, areas, showRtt) {
  const summary = day.rtt
  const exclusions = summary.exclusions.map(item => `<li>${escape(item.id)} · ${escape(item.reason)}</li>`).join('')
  const unresolved = (summary.unresolved ?? []).map(item =>
    `<li>${escape(item.id)} · ${escape(item.reason)}</li>`).join('')
  const history = summary.coverage?.lastComplete
    ? `<p>Historical complete coverage for ${escape(day.date)} as of ${escape(summary.coverage.lastComplete)}. Current retained records are shown. ${summary.coverage.lastCompleteAge
      ? `Age at latest known observation ${escape(summary.coverage.lastCompleteAge.days)} day${summary.coverage.lastCompleteAge.days === 1 ? '' : 's'} (${escape(summary.coverage.lastCompleteAge.referenceObservedAt)}).`
      : 'Age unavailable.'}</p>` : ''
  const rtt = showRtt && areas.some(area => area.id === 'rtt')
    ? `${rttFacts(summary)}<p>Contributing records: ${escape(summary.recordIds.join(', ') || 'none')}</p>
      ${history}
      ${exclusions ? `<h3>Excluded evidence</h3><ul>${exclusions}</ul>` : ''}
      ${unresolved ? `<h3>Unresolved outcomes</h3><ul>${unresolved}</ul>` : ''}` : ''
  const gaps = areas.filter(area => area.id !== 'rtt').map(area =>
    `<p class="daily-unavailable"><b>${escape(area.name)}</b> · unavailable · ${escape(area.unit)}</p>`).join('')
  return `<details class="day-group"${open ? ' open' : ''}><summary><b>${day.date}</b><span>${escape(stateLabel(summary))}</span></summary>
    <div class="day-facts">${rtt}${gaps || (!rtt ? '<p>No metrics are visible for this day.</p>' : '')}</div></details>`
}

function observationText(envelope) {
  const observedAt = envelope.updatedAt ?? envelope.observedAt
  if (observedAt) return `Observed at ${observedAt}`
  if (envelope.observedDate) return `Observed date ${envelope.observedDate} (date precision)`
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
  const claim = rawClaim != null && typeof rawClaim === 'object' && !Array.isArray(rawClaim)
    ? rawClaim : {}
  const qualification = qualificationFor(source, claimIndex)
  const verification = qualification?.state === 'complete-interval'
    ? 'Verified complete coverage for the declared interval of the RTT verification-event population.'
    : 'Does not establish complete coverage for this metric population and interval.'
  return `<li><b>${escape(claim.stream ?? 'unknown')} · ${escape(claim.populationKey ?? 'unknown')}</b>
    <span>Read ${escape(claim.read ?? 'unknown')} · Source-reported historical coverage ${escape(claim.historicalCoverage ?? 'unknown')}</span>
    <span>${escape(verification)}</span>
    <span>Observed at ${escape(claim.observedAt ?? 'unknown')} · Knowledge cutoff ${escape(claim.knowledgeCutoff ?? 'unknown')}</span>
    <span>Window ${escape(JSON.stringify(claim.window ?? null))}</span>
    <span>Proof ${escape(JSON.stringify(claim.proofRefs ?? null))}</span>
    <span>Gaps ${escape(JSON.stringify(claim.gaps ?? null))}</span>
    <span>Qualification ${escape(qualification?.reason ?? 'unavailable')}</span></li>`
}

function evidenceLinks(source, envelope) {
  if (source.evidenceAvailable === false) {
    return '<span class="evidence-unavailable">Evidence unavailable for this exact retained candidate.</span>'
  }
  const id = encodeURIComponent(source.id)
  const identity = `id=${id}&amp;sourcePath=${encodeURIComponent(source.path)}&amp;sourceSha256=${encodeURIComponent(source.sha256)}`
  const inputs = (envelope.inputs ?? []).map((input, index) =>
    `<a href="/api/evidence?${identity}&amp;input=${index}" target="_blank" rel="noopener">Upstream evidence · ${escape(input.path)}</a>`).join('')
  const downloads = (envelope.downloads ?? []).map((artifact, index) =>
    `<a href="/api/download?${identity}&amp;artifact=${index}">Retained package · ${escape(artifact.path)}</a>`).join('')
  return `<a href="/api/evidence?${identity}" target="_blank" rel="noopener">Inspect immutable source</a>${inputs}${downloads}`
}

function sourceHtml(source) {
  const envelope = source.envelope != null && typeof source.envelope === 'object' ? source.envelope : {}
  const claims = Array.isArray(source.coverage?.claims) ? source.coverage.claims : []
  const diagnostics = Array.isArray(source.coverage?.diagnostics) ? source.coverage.diagnostics : []
  const qualificationDiagnostics = Array.isArray(source.qualification?.diagnostics)
    ? source.qualification.diagnostics : []
  const diagnosticHtml = [...diagnostics, ...qualificationDiagnostics]
    .map(item => `<li><b>${escape(item?.code ?? 'COVERAGE_DIAGNOSTIC_INVALID')}</b> · ${escape(item?.action ?? 'No action recorded.')}</li>`).join('')
  const malformedClaims = source.coverage?.claims != null && !Array.isArray(source.coverage.claims)
    ? `<p>Raw claims container ${escape(JSON.stringify(source.coverage.claims))}</p>` : ''
  const malformedCoverage = source.coverage == null || typeof source.coverage !== 'object' ||
    source.coverage.schema !== 'qa-progress-calendar-coverage/v1'
    ? `<p>Raw coverage container ${escape(JSON.stringify(source.coverage ?? null))}</p>` : ''
  return `<details class="source"><summary>${escape(source.id)} · ${escape(source.path)}</summary><div class="source-body">
    <p>${escape(observationText(envelope))}</p><p>SHA-256 ${escape(source.sha256)}</p>
    ${malformedCoverage}${malformedClaims}<ul class="coverage-claims">${claims.map((claim, index) => claimHtml(claim, index, source)).join('') || '<li>No recognized coverage claim.</li>'}</ul>
    <ul class="coverage-diagnostics">${diagnosticHtml || '<li>No additional coverage diagnostic.</li>'}</ul>
    <nav class="source-links" aria-label="Retained source evidence">${evidenceLinks(source, envelope)}</nav></div></details>`
}

function untimedHtml(records) {
  const selectionButton = globalThis.qaRecordView?.selectionButton
  if (!selectionButton) return records.map(item => `<article class="untimed-item"><b>${escape(item.key)}</b><span>${escape(item.eligibility?.reason)}</span></article>`).join('')
  return records.map(item => selectionButton(item, null, 'untimed-choice')).join('')
}

function render(data, visibility, document) {
  const areas = data.areas.filter(area => visibility.areas.includes(area.id))
  const showRtt = visibility.metrics.includes('rtt-outcomes')
  document.getElementById('mode-heading').innerHTML = `<div><span>${data.mode === 'single-day' ? 'Single-day overview' : 'Multi-day trend'}</span>
    <h2>${escape(data.days[0].date)}${data.days.length > 1 ? ` → ${escape(data.days.at(-1).date)}` : ''}</h2></div><p>${data.days.length} calendar day${data.days.length === 1 ? '' : 's'}</p>`
  document.getElementById('overview').innerHTML = data.mode === 'single-day'
    ? areas.filter(area => area.id !== 'rtt' || showRtt).map(area => areaCard(area, area.id === 'rtt' ? data.days[0].rtt : null)).join('') : ''
  document.getElementById('trends').innerHTML = data.mode === 'multi-day'
    ? areas.filter(area => area.id !== 'rtt').map(area => areaCard(area)).join('') +
      (areas.some(area => area.id === 'rtt') && showRtt ? chart(data) : '') : ''
  document.getElementById('daily-groups').innerHTML = data.days
    .map((day, index) => dayGroup(day, index === 0, areas, showRtt)).join('')
  document.getElementById('untimed').innerHTML = data.untimed.length
    ? untimedHtml(data.untimed)
    : '<p class="empty">No untimed retained verification records.</p>'
  document.getElementById('sources').innerHTML = data.sources.map(sourceHtml).join('') || '<p class="empty">No retained source envelopes.</p>'
}

globalThis.qaCalendarView = { render }
})()
