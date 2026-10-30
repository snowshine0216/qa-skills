(() => {
const { escape: html, safeLink } = globalThis.qaReviewRenderer
const counts = point => `<p class="outcome-counts"><b>${html(point.components.verifiedFixed)} verified fixed</b><span>${html(point.components.notFixed)} not fixed</span><span>${html(point.components.blocked)} blocked</span><span>${html(point.components.unsupportedFixed)} unsupported fixed claims</span></p>`
function card(data) {
  if (!data) return ''
  return `<article class="metric-card script-card" data-area-card="script-fix"><div class="card-head"><span>SCRIPT OUTCOMES</span><span>RETAINED ONLY</span></div><h3>Supplied job outcomes</h3>${counts(data.span)}<p>${html(data.unit)}</p><p>${html(data.span.coverage)}</p><p class="qualification">Automatic producer unavailable · #1119</p></article>`
}
function dayHtml(day, areas, metrics) {
  if (!day.script || !areas.some(area => area.id === 'script-fix') || !metrics.includes('script-outcomes')) return ''
  return `<section class="script-day"><h3>Script · job/build/TC outcomes</h3>${counts(day.script)}<p>${html(day.script.coverage)}</p></section>`
}
function recordHtml(record) {
  const value = record.script
  if (!value) return ''
  return `<section class="script-proof"><p class="eyebrow">${value.synthetic ? 'SYNTHETIC SUPPLIED DATASET' : 'SUPPLIED JOB EVIDENCE'}</p><dl><dt>Job / build / TC</dt><dd>${html(value.job)} / ${html(value.build)} / ${html(value.tc)}</dd><dt>Spec file</dt><dd>${html(value.specFile)}</dd><dt>Fixed proof</dt><dd>${html(value.proof?.state)} · ${html(value.proof?.reason)}</dd><dt>Defect</dt><dd>${html(value.defect)}</dd><dt>PR (optional)</dt><dd>${value.prRef ? safeLink(value.prRef) : 'No PR supplied'}</dd><dt>Raw class</dt><dd>${html(value.raw?.class)}</dd><dt>Source ordinal</dt><dd>${html(value.ordinal)}</dd></dl><p>Owner corrections cannot supply rerun proof.</p></section>`
}
function render(data, document, visible) {
  const panel = document.getElementById('script-range')
  if (!panel) return
  panel.hidden = !visible || !data
  if (!data) return
  const choices = data.details.map(item => `<li><button type="button" data-record-id="${encodeURIComponent(item.id)}">${html(item.job)} / ${html(item.build)} / ${html(item.tc)} · ${html(item.effectiveValue.outcome)}</button><span>${html(item.proof.state)} · ${html(item.proof.reason)}${item.synthetic ? ' · SYNTHETIC' : ''}</span></li>`).join('')
  panel.innerHTML = `<header><p class="eyebrow">SUPPLIED SCRIPT EVIDENCE</p><h2>Job outcomes, with proof in view</h2></header>${card(data)}${data.details.some(item => item.synthetic) ? '<p class="synthetic-banner">SYNTHETIC supplied dataset · consumer demonstration; no production job occurrence is claimed.</p>' : ''}<div class="script-trend">${data.days.map(day => `<div><strong>${html(day.date)}</strong>${counts(day)}<span>Coverage ${html(day.status)}</span></div>`).join('')}</div><h3>Contributing outcomes</h3><ul class="outcome-details">${choices || '<li>No timed supplied outcomes in this range. Population coverage remains unknown.</li>'}</ul><p>${html(data.untimed.length)} untimed · ${html(data.excluded.length)} excluded · ${html(data.rejectedMembers.length)} quarantined members</p>`
}
globalThis.qaScriptView = { card, dayHtml, recordHtml, render }
})()
