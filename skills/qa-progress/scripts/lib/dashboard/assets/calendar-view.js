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
  const rtt = showRtt && areas.some(area => area.id === 'rtt')
    ? `${rttFacts(summary)}<p>Contributing records: ${escape(summary.recordIds.join(', ') || 'none')}</p>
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

const zonedTimestamp = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/
function validInstant(value, precision = null) {
  if (typeof value !== 'string' || (precision != null && !['instant', 'timestamp'].includes(precision))) return false
  const match = value.match(zonedTimestamp)
  if (!match) return false
  const [, year, month, day, hour, minute, second, fraction, , offsetHour, offsetMinute] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 &&
    date.getUTCDate() === Number(day) && Number(hour) < 24 && Number(minute) < 60 &&
    Number(second) < 60 && !/[1-9]/.test((fraction ?? '').slice(3)) &&
    (offsetHour == null || (Number(offsetHour) < 24 && Number(offsetMinute) < 60)) &&
    Number.isFinite(Date.parse(value))
}
function verifiedCompleteClaim(claim) {
  const window = claim.window ?? {}
  const start = Date.parse(window.start), end = Date.parse(window.end)
  const observed = Date.parse(claim.observedAt), cutoff = Date.parse(claim.knowledgeCutoff)
  if (claim.populationKey !== 'rtt-authoritative-verification-events' || claim.sourceDefinition != null) return false
  if (claim.read !== 'complete' || claim.historicalCoverage !== 'complete' || claim.gaps?.length !== 0) return false
  if (window.bounds !== '[start,end)' || window.timeZone !== 'Asia/Shanghai') return false
  if (![window.start, window.end, claim.knowledgeCutoff].every(value => validInstant(value)) ||
    !validInstant(claim.observedAt, claim.observedPrecision)) return false
  if (start >= end || end > observed || observed > cutoff) return false
  return Array.isArray(claim.proofRefs) && claim.proofRefs.length > 0 &&
    claim.proofRefs.every(ref => ref?.path && /^[a-f0-9]{64}$/.test(ref.sha256 ?? ''))
}

function claimHtml(claim) {
  const proof = (claim.proofRefs ?? []).map(ref => `${ref.path} · ${ref.sha256}`).join('; ')
  const verification = verifiedCompleteClaim(claim)
    ? 'Verified complete history for the full metric population.'
    : 'Does not establish complete history for the full metric population.'
  return `<li><b>${escape(claim.stream)} · ${escape(claim.populationKey)}</b>
    <span>Read ${escape(claim.read)} · Source-reported historical coverage ${escape(claim.historicalCoverage)}</span>
    <span>${escape(verification)}</span>
    <span>Observed at ${escape(claim.observedAt ?? 'unknown')} · Knowledge cutoff ${escape(claim.knowledgeCutoff ?? 'unknown')}</span>
    <span>Window ${escape(JSON.stringify(claim.window ?? null))}</span>
    <span>Proof ${escape(proof || 'unavailable')}</span></li>`
}

function lastCompleteText(claims) {
  const byInstant = (a, b) => Date.parse(a) - Date.parse(b) || a.localeCompare(b)
  const cutoff = claims.filter(verifiedCompleteClaim)
    .map(claim => claim.knowledgeCutoff).filter(value => validInstant(value)).sort(byInstant).at(-1)
  if (!cutoff) return ''
  const latest = claims.filter(claim => validInstant(claim.observedAt, claim.observedPrecision))
    .map(claim => claim.observedAt).sort(byInstant).at(-1)
  const age = latest ? Math.floor((Date.parse(latest) - Date.parse(cutoff)) / 86_400_000) : null
  const ageText = Number.isFinite(age) && age >= 0 ? ` · age at latest observation ${age} day${age === 1 ? '' : 's'}` : ''
  return `<p>Last known complete cutoff ${escape(cutoff)}${ageText}</p>`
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
  const envelope = source.envelope ?? {}
  const claims = source.coverage?.claims ?? []
  const diagnostics = source.coverage?.diagnostics ?? []
  const diagnosticHtml = diagnostics.map(item => `<li><b>${escape(item.code)}</b> · ${escape(item.action ?? 'No action recorded.')}</li>`).join('')
  return `<details class="source"><summary>${escape(source.id)} · ${escape(source.path)}</summary><div class="source-body">
    <p>${escape(observationText(envelope))}</p><p>SHA-256 ${escape(source.sha256)}</p>
    ${lastCompleteText(claims)}<ul class="coverage-claims">${claims.map(claimHtml).join('') || '<li>No recognized coverage claim.</li>'}</ul>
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
