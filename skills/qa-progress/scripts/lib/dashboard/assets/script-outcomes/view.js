(() => {
const { escape: html, safeLink } = globalThis.qaReviewRenderer
const notSetUp = setup => globalThis.qaSetupLine?.step(setup, 'script-outcomes') ?? null
const setUpLine = step => globalThis.qaSetupLine.line(step, 'Script outcomes')
const counts = point => `<p class="outcome-counts"><b>${html(point.components.verifiedFixed)} verified fixed</b><span>${html(point.components.notFixed)} not fixed</span><span>${html(point.components.blocked)} blocked</span><span>${html(point.components.unsupportedFixed)} unsupported fixed claims</span></p>`
function card(data, setup) {
  if (!data) return ''
  const step = notSetUp(setup)
  if (step) return `<article class="metric-card script-card" data-area-card="script-fix">${setUpLine(step)}</article>`
  return `<article class="metric-card script-card" data-area-card="script-fix"><div class="card-head"><span>SCRIPT OUTCOMES</span><span>RETAINED ONLY</span></div><h3>Supplied job outcomes</h3>${counts(data.span)}<p>${html(data.unit)}</p><p>${html(data.span.coverage)}</p><p class="qualification">Automatic producer unavailable · #1119</p></article>`
}
function dayHtml(day, areas, metrics, setup) {
  if (notSetUp(setup) || !day.script || !areas.some(area => area.id === 'script-fix') || !metrics.includes('script-outcomes')) return ''
  return `<section class="script-day"><h3>Script · job/build/TC outcomes</h3>${counts(day.script)}<p>${html(day.script.coverage)}</p></section>`
}
function recordHtml(record) {
  const value = record.script
  if (!value) return ''
  return `<section class="script-proof"><p class="eyebrow">${value.synthetic ? 'SYNTHETIC SUPPLIED DATASET' : 'SUPPLIED JOB EVIDENCE'}</p><dl><dt>Job / build / TC</dt><dd>${html(value.job)} / ${html(value.build)} / ${html(value.tc)}</dd><dt>Spec file</dt><dd>${html(value.specFile)}</dd><dt>Fixed proof</dt><dd>${html(value.proof?.state)} · ${html(value.proof?.reason)}</dd><dt>Defect</dt><dd>${html(value.defect)}</dd><dt>PR (optional)</dt><dd>${value.prRef ? safeLink(value.prRef) : 'No PR supplied'}</dd><dt>Raw class</dt><dd>${html(value.raw?.class)}</dd><dt>Source ordinal</dt><dd>${html(value.ordinal)}</dd></dl><p>Owner corrections cannot supply rerun proof.</p></section>`
}
function choice(item) {
  const value = item.script ?? item
  return `<li><button type="button" data-record-id="${encodeURIComponent(item.id)}">${html(value.job ?? item.key)} / ${html(value.build)} / ${html(value.tc)} · ${html(item.effectiveValue?.outcome)}</button><span>${html(value.proof?.state)} · ${html(value.proof?.reason)}${value.synthetic ? ' · SYNTHETIC' : ''}</span></li>`
}
function contributors(day) {
  return `<section class="contributor-day" data-contributor-day="${html(day.date)}"><h4>${html(day.date)} · ${html(day.status)}</h4><ul class="outcome-details">${day.details.map(choice).join('') || '<li>No timed supplied outcomes. Population coverage remains unknown.</li>'}</ul></section>`
}
function outsideTotals(data) {
  const untimed = new Set(data.untimed.map(item => item.id))
  const excluded = data.excluded.filter(item => !untimed.has(item.id))
  return `<details data-outside-totals><summary>Outside timed totals · ${html(data.untimed.length)} untimed · ${html(excluded.length)} other excluded · ${html(data.rejectedMembers.length)} quarantined members</summary><h4>Untimed outcomes</h4><ul class="outcome-details">${data.untimed.map(choice).join('') || '<li>None retained.</li>'}</ul><h4>Other excluded outcomes</h4><ul class="outcome-details">${excluded.map(choice).join('') || '<li>None retained.</li>'}</ul><h4>Quarantined members</h4><ul>${data.rejectedMembers.map(item => `<li>${html(JSON.stringify(item))}</li>`).join('') || '<li>None.</li>'}</ul></details>`
}
function render(data, document, visible, setup) {
  const panel = document.getElementById('script-range')
  if (!panel) return
  panel.hidden = !visible || !data
  if (!data) return
  // The area's card already carries its one "Not set up" line; the evidence panel stays closed.
  if (notSetUp(setup)) { panel.hidden = true; panel.replaceChildren(); return }
  panel.innerHTML = `<header><p class="eyebrow">SUPPLIED SCRIPT EVIDENCE</p><h2>Job outcomes, with proof in view</h2></header>${card(data)}${data.details.some(item => item.synthetic) ? '<p class="synthetic-banner">SYNTHETIC supplied dataset · consumer demonstration; no production job occurrence is claimed.</p>' : ''}<div class="script-trend">${data.days.map(day => `<div><strong>${html(day.date)}</strong>${counts(day)}<span>Coverage ${html(day.status)}</span></div>`).join('')}</div><h3>Contributing outcomes by day</h3>${data.days.map(contributors).join('')}${outsideTotals(data)}`
}
globalThis.qaScriptView = { card, dayHtml, recordHtml, render }
})()
