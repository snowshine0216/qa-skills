(() => {
const html = value => globalThis.qaReviewRenderer.escape(value ?? 'Unavailable')
const stages = ['candidate-approved', 'draft-approved', 'posted', 'knowledge-collected']
const label = stage => stage.replaceAll('-', ' ')
const value = count => count == null ? '—' : count
function populations(summary) {
  return `<dl class="rca-populations">${stages.map(stage => `<div><dt>${html(label(stage))}</dt><dd>${html(value(summary?.populations?.[stage]))}</dd></div>`).join('')}</dl>`
}
function card(data) {
  const summary = data?.stages
  return `<article class="metric-card" data-area-card="rca"><div class="card-head"><span>RCA STAGES</span><span>${html(summary?.status)}</span></div><h3>Recorded stage events</h3>${populations(summary)}<p>${html(summary?.reason ?? 'Stage evidence is unavailable.')}</p></article>`
}
function member(item) {
  return `<li><button type="button" data-record-id="${encodeURIComponent(item.id)}"><b>${html(item.key)}</b><span>${html(item.id)}${item.provisional ? ' · provisional observation' : ''}</span></button><p>Aliases: ${html(item.aliases?.join(', ') || item.key)}</p></li>`
}
function scopeHtml(scope) {
  const last = scope.lastComplete
  const age = scope.lastCompleteAgeMs == null ? 'age unavailable' : `${Math.floor(scope.lastCompleteAgeMs / 86400000)} days old at query`
  return `<details class="rca-scope" open><summary><b>${html(scope.members.length)} current / provisional members</b><span>${html(scope.status)}</span></summary>
    <p>${html(scope.reason)}</p><dl><dt>Acquisition scope</dt><dd>${html(scope.acquisition ? `${scope.acquisition.site} · ${scope.acquisition.mode} · captured configuration ${scope.acquisition.fingerprint}` : 'Retained local capture; Jira site/mode not recorded. Kept separate from captured acquisition scopes.')}</dd><dt>Resolution selection scope</dt><dd>${html(scope.window ? `${scope.window.start} → ${scope.window.end} [start,end), Asia/Shanghai` : 'All eligible resolution dates')}</dd>
    <dt>Latest source observation</dt><dd>${html(scope.observedAt)}</dd><dt>Last complete membership</dt><dd>${html(last?.observedAt)} · ${html(age)}</dd><dt>Selector fingerprint</dt><dd class="hash">${html(scope.queryFingerprint)}</dd></dl>
    <ul class="rca-members">${scope.members.map(member).join('') || '<li>No current members established in this scope.</li>'}</ul>
    <details><summary>Membership history · ${html(scope.history.length)} snapshots</summary><ol>${scope.history.map(entry => `<li>${html(entry.observedAt)} · ${html(entry.coverage.status)}<p class="hash">${html(entry.reference.path)} · ${html(entry.reference.sha256)}</p></li>`).join('')}</ol></details></details>`
}
function eventHtml(event) {
  const link = /^https?:\/\//.test(event.link ?? '') ? `<a href="${html(event.link)}" target="_blank" rel="noopener">${event.stage === 'posted' ? 'Posted artifact' : 'Stage artifact'}</a>` : ''
  return `<li><b>${html(label(event.stage ?? 'unrecorded'))}</b> · ${html(event.nativeEventId)} / revision ${html(event.revision)}<p>${html(event.summary)}</p><p>Issue ${html(event.issueId)} · episode ${html(event.episodeId)} · artifact ${html(event.artifactId)} · ${html(event.eventTime)} · ${html(event.qualification)}</p>${link}<p class="hash">${html(event.proofRef?.path)} · ${html(event.proofRef?.sha256)}</p></li>`
}
function render(data, document, membershipVisible, stagesVisible) {
  const panel = document.getElementById('rca-range')
  if (!panel) return
  panel.hidden = !membershipVisible && !stagesVisible
  if (!data || panel.hidden) { panel.replaceChildren(); return }
  panel.innerHTML = `<header><p class="eyebrow">RCA EVIDENCE</p><h2>Membership and recorded activity</h2></header>${membershipVisible ? `<p>Current selector membership · independent of the selected event view span.</p>${data.membership.scopes.map(scopeHtml).join('') || '<p>No verified candidate snapshot is retained. Sync an available candidate source or register a shipped capture.</p>'}` : ''}
    ${stagesVisible ? `<section class="rca-stages"><h3>Recorded stage events</h3>${data.stages.designation ? `<p class="rca-synthetic">${html(data.stages.designation)}</p>` : ''}${populations(data.stages)}<p>${html(data.stages.reason)}</p><ul>${[...data.stages.events, ...data.stages.excluded].map(eventHtml).join('')}</ul></section>` : ''}`
}
function dayHtml(day, areas, metrics) {
  if (!areas.some(area => area.id === 'rca') || !metrics.includes('rca-stages')) return ''
  return `<section class="rca-day"><h3>RCA · recorded stage events</h3>${populations(day.rca)}<p>${html(day.rca?.designation ?? day.rca?.reason ?? 'Stage evidence unavailable.')}</p></section>`
}
function recordHtml(record) {
  const revisions = record.sourceRevisions ?? []
  return `<p class="qualification">Read-only RCA evidence. No RCA field supports correction or Clear. Candidate membership does not prove approval, posting or knowledge collection.</p><details open><summary>Identity, aliases and original observations</summary><ul>${revisions.map(revision => `<li>${html(revision.item.key)} · issue ${html(revision.item.metadata?.issueId)} · observed ${html(revision.item.observedAt)}<p>${html(revision.item.title)}</p><p>Aliases ${html(revision.item.metadata?.aliases?.join(', '))} · membership ${html(revision.item.metadata?.currentMembership)}</p><p class="hash">${html(revision.sourcePath)} · ${html(revision.sourceSha256)}</p></li>`).join('')}</ul></details>`
}
globalThis.qaRcaView = { card, render, dayHtml, recordHtml }
})()
