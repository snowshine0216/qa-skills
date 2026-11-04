'use strict'
{
const { html } = globalThis.qaCalendarJsonDisplay
const reason = event => `Effective ${event.effectiveOutcome ?? event.outcome ?? 'unavailable'}`
function evidenceRow(event) {
  const aliases = (event.identity?.aliases ?? []).map(alias => alias.key).join(', ')
  const select = event.recordId ? `<button type="button" data-record-id="${encodeURIComponent(event.recordId)}">Review original record</button>` : ''
  return `<details class="rtt-event"><summary><b>${html(event.key)}</b><span>${html(event.selection)}</span><span>${html(reason(event))}</span></summary>
    <div><p>Original outcome ${html(event.outcome ?? 'unavailable')} · ${html(event.code ?? 'no code')}</p><p>${html(event.eventTime ?? 'Verification time unproved')} · aliases ${html(aliases || 'unproved')}</p>
    <p>${html(event.gaps?.map(gap => gap.code).join(', ') || 'No event qualification')}</p>
    <p>Original owner ${html(event.recordId)} · immutable event ${html(event.eventId)}</p>${select}
    <details><summary>Original proof references</summary><pre>${html(JSON.stringify(event.proofRefs, null, 2))}</pre></details></div></details>`
}
function render(projection, document) {
  const target = document.getElementById('rtt-range')
  if (!target || !projection) return
  const facts = projection.components
  target.innerHTML = `<header><p class="eyebrow">SELECTED RANGE · RTT</p><h2>${html(projection.meaning)}</h2></header>
    <p>Expanding the range can move an issue’s counted day. Earlier attempts remain evidence.</p>
    <p class="rtt-components"><b>${html(facts.pass)} passed</b><b>${html(facts.failed)} failed</b><b>${html(facts.blocked)} blocked</b>
      <span>Current labels only: an issue whose RTT label was later removed is not counted.</span></p>
    <ul class="rtt-reasons">${projection.reasons.map(group => `<li>${html(group.outcome)} · ${html(group.code ?? 'no code')} · ${html(group.count)} issue(s)</li>`).join('')}</ul>
    ${projection.gaps.length ? `<p class="qualification">${html(projection.gaps.map(gap => gap.code).join(', '))}</p>` : ''}
    <details><summary>All retained attempts and contribution status (${html(projection.details.length)})</summary>
    ${projection.details.map(evidenceRow).join('') || '<p>No retained attempts; historical population remains unproved.</p>'}</details>`
}
function recordHtml(record) {
  if (!record.rtt) return ''
  return `<details><summary>Verification proof and qualifications</summary><p>${html(record.rtt.qualification?.reason ?? 'Original verification proof retained')}</p>${(record.rtt.events ?? []).map(event =>
    `<p>${html(event.identity?.site ?? 'Site unproved')} · issue ${html(event.identity?.issueId ?? 'identity unproved')} · ${html(event.eventId)}</p>
    <p>${html(event.gaps.map(gap => gap.code).join(', ') || 'Retained original proof')}</p>`).join('')}</details>`
}
globalThis.qaRttView = { render, recordHtml, evidenceRow }
}
