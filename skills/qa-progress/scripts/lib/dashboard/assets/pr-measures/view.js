(() => {
const { escape: html, safeLink } = globalThis.qaReviewRenderer
function rate(label, value) {
  return `<article class="pr-rate"><h3>${html(label)}</h3><p class="big-number">${html(value.display)}<small>${html(value.k)} / ${html(value.n)} · ${html(value.unit)}</small></p><p>${value.interval ? `Wilson 95% ${html(value.interval.display)} · n=${html(value.n)}` : html(value.qualification ?? 'No interval: zero denominator.')}</p>${value.note ? `<p>${html(value.note)}</p>` : ''}</article>`
}
function facts(point) {
  const coverage = point.confirmationCoverage
  return `${rate('Human-assisted · AI-fix PRs', point.aiFix.assistance)}${rate('Human-assisted · new-automation PRs', point.newAutomation.assistance)}${rate('TC fix rate · AI-fix PRs only', point.tcFixRate)}<p class="pr-coverage">Confirmation coverage: ${html(coverage.k)} / ${html(coverage.n)} retained merged PRs · includes ${html(point.other)} confirmed Other. No interval applies to coverage.</p>`
}
function dayHtml(day, areas, metrics) {
  if (!day.pr || !areas.some(area => area.id === 'script-fix') || !metrics.includes('pr-measures')) return ''
  return `<section><h3>Separate confirmed PR measures</h3><div class="pr-rates">${facts(day.pr)}</div></section>`
}
function render(data, document, visible) {
  const panel = document.getElementById('pr-range')
  if (!panel) return
  panel.hidden = !visible || !data
  if (!data) return
  const details = data.details.map(entry => `<details><summary>${html(entry.repository)}#${html(entry.number)} · ${html(entry.confirmation.state)} · ${html(entry.confirmation.answer?.confirmed?.kind ?? 'suggested only')}</summary><dl><dt>PR</dt><dd>${safeLink(`https://github.com/${entry.repository}/pull/${entry.number}`)}</dd><dt>Merged at</dt><dd>${html(entry.mergedAt)}</dd><dt>Suggested</dt><dd>${html(JSON.stringify(entry.suggested))}</dd><dt>Owner answer</dt><dd>${html(JSON.stringify(entry.confirmation.answer?.confirmed ?? null))}</dd><dt>Answer revision</dt><dd>${html(entry.confirmation.revision)}</dd><dt>Facts digest</dt><dd>${html(entry.facts?.factsDigest)}</dd><dt>Read status / original last-good age</dt><dd>${html(entry.readState)} · ${html(entry.lastGoodObservedAt)}</dd></dl><p>Open, draft, unmerged, stale and unread evidence is inspectable; only eligible matching confirmations enter merged measures.</p></details>`).join('')
  panel.innerHTML = `<p class="eyebrow">CONFIRMED PR POPULATIONS</p><h2>PR measures · separate units and evidence</h2><div class="pr-rates">${facts(data.span)}</div><p>${html(data.coverage)}</p>${details || '<p>No retained PR evidence. Configure the existing source reader, then Sync GitHub automation PRs.</p>'}`
}
globalThis.qaPrView = { render, dayHtml }
})()
