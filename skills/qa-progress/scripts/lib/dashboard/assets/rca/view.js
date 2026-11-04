(() => {
const html = value => globalThis.qaReviewRenderer.escape(value ?? 'Unavailable')
const stages = ['candidate-approved', 'draft-approved', 'posted', 'knowledge-collected']
const label = stage => stage.replaceAll('-', ' ')
const value = count => count == null ? '—' : count
const notSetUp = setup => globalThis.qaSetupLine?.step(setup, 'rca-stages') ?? null
const setUpLine = step => globalThis.qaSetupLine.line(step, 'RCA stages')
function populations(summary) {
  return `<dl class="rca-populations">${stages.map(stage => `<div><dt>${html(label(stage))}</dt><dd>${html(value(summary?.populations?.[stage]))}</dd></div>`).join('')}</dl>`
}
function coverageDay(day) {
  const age = day.lastCompleteAge == null ? 'age unavailable' : `${day.lastCompleteAge.days} days at evidence observation ${day.lastCompleteAge.referenceObservedAt}`
  const originals = (day.diagnostics ?? []).map(item => `<li>${html(item.sourceId)} · ${html(item.qualification.reason)}
    <p>Observed ${html(item.original?.observedAt)} · cutoff ${html(item.original?.knowledgeCutoff)}</p>
    <p class="hash">${(Array.isArray(item.original?.proofRefs) ? item.original.proofRefs : []).map(ref => `${html(ref?.path)} · ${html(ref?.sha256)}`).join('<br>')}</p></li>`).join('')
  return `<details><summary>${html(day.date)} · ${html(day.status)} · ${html(day.reason)}</summary>
    <p>Last complete: ${html(day.lastComplete)} · ${html(age)}</p><p>${html(day.action)}</p><ul>${originals}</ul></details>`
}
function coverageHtml(summary) {
  return stages.map(stage => {
    const metric = summary?.metrics?.[stage]
    if (!metric?.coverage) return ''
    return `<details class="rca-coverage"><summary>${html(label(stage))} coverage · ${html(metric.status)} · ${html(metric.reason)}</summary>
      <p>Retained eligible events: ${html(metric.retainedCount)}</p>${metric.coverage.days.map(coverageDay).join('')}</details>`
  }).join('')
}
function card(data, setup) {
  const summary = data?.stages
  const step = notSetUp(setup)
  if (step) return `<article class="metric-card" data-area-card="rca">${setUpLine(step)}</article>`
  return `<article class="metric-card" data-area-card="rca"><div class="card-head"><span>RCA STAGES</span><span>${html(summary?.status)}</span></div><h3>Recorded stage events</h3>${populations(summary)}${coverageHtml(summary)}<p>${html(summary?.reason ?? 'Stage evidence is unavailable.')}</p></article>`
}
function series(stage, days) {
  const counts = days.map(day => day.populations?.[stage])
  const max = Math.max(1, ...counts.filter(count => typeof count === 'number' && Number.isFinite(count)))
  const points = counts.map((count, index) => ({ count,
    x: 24 + index * 312 / Math.max(1, counts.length - 1),
    y: typeof count === 'number' && Number.isFinite(count) ? 90 - count / max * 62 : null }))
  const segments = points.slice(1).map((point, index) => point.y == null || points[index].y == null ? '' :
    `<line class="rca-segment" x1="${points[index].x}" y1="${points[index].y}" x2="${point.x}" y2="${point.y}"/>`).join('')
  const slots = points.map((point, index) => `<g class="rca-slot" data-date="${html(days[index].date)}" data-value="${point.y == null ? 'gap' : html(point.count)}">
    ${point.y == null ? `<text class="rca-gap" x="${point.x}" y="65" text-anchor="middle"><title>${html(days[index].date)}: unavailable · ${html(days[index].metrics?.[stage]?.reason ?? days[index].reason)}</title>gap</text>` :
    `<circle cx="${point.x}" cy="${point.y}" r="4"><title>${html(days[index].date)}: ${html(point.count)} recorded stage events</title></circle>`}
    <text x="${point.x}" y="111" text-anchor="middle">${html(days[index].date.slice(5))}</text></g>`).join('')
  return `<article class="trend-chart rca-series" data-area-card="rca" data-stage="${stage}"><header><h3>${html(label(stage))}</h3><span>recorded stage events</span></header>
    <svg viewBox="0 0 360 118" role="img" aria-label="${html(label(stage))} daily recorded stage events"><line class="axis" x1="24" y1="90" x2="336" y2="90"/>${segments}${slots}</svg></article>`
}
function trends(data, setup) {
  const step = notSetUp(setup)
  if (step) return `<section class="rca-trends" data-area-card="rca">${setUpLine(step)}</section>`
  return `<section class="rca-trends"><p class="rca-synthetic">${html(data.stages.designation ?? data.stages.reason)}</p>
    <p>Daily recorded stage events · gaps mean unavailable; zero means a proved empty population.</p><div class="rca-series-grid">${stages.map(stage => series(stage, data.days)).join('')}</div></section>`
}
function member(item) {
  return `<li><button type="button" data-record-id="${encodeURIComponent(item.id)}"><b>${html(item.key)}</b><span>${html(item.id)}${item.provisional ? ' · provisional observation' : ''}</span></button><p>Aliases: ${html(item.aliases?.join(', ') || item.key)}</p></li>`
}
function scopeHtml(scope) {
  const last = scope.lastComplete
  const age = scope.lastCompleteAgeMs == null ? 'age unavailable' : `${Math.floor(scope.lastCompleteAgeMs / 86400000)} days old at query`
  return `<details class="rca-scope" open><summary><b>${html(scope.members.length)} current / provisional members</b><span>${html(scope.status)}</span></summary>
    <p>${html(scope.reason)}</p><dl><dt>Acquisition scope</dt><dd>${html(scope.acquisition ? `${scope.acquisition.site} · ${scope.acquisition.mode} · captured configuration ${scope.acquisition.fingerprint}` : 'Retained local capture; Jira site/mode not recorded. Kept separate from captured acquisition scopes.')}</dd><dt>Resolution selection scope</dt><dd>${html(scope.window ? `${scope.window.start} → ${scope.window.end} [start,end), Asia/Shanghai` : 'All eligible resolution dates')}</dd>
    <dt>Latest source observation</dt><dd>${html(scope.observedAt)}</dd><dt>Last complete membership</dt><dd>${last ? `${html(last.observedAt)} · ${html(age)}` : 'No complete membership read yet'}</dd><dt>Selector fingerprint</dt><dd class="hash">${html(scope.queryFingerprint)}</dd></dl>
    <ul class="rca-members">${scope.members.map(member).join('') || '<li>No current members established in this scope.</li>'}</ul>
    <details><summary>Membership history · ${html(scope.history.length)} snapshots</summary><ol>${scope.history.map(entry => `<li>${html(entry.observedAt)} · ${html(entry.coverage.status)}<p class="hash">${html(entry.reference.path)} · ${html(entry.reference.sha256)}</p></li>`).join('')}</ol></details></details>`
}
function eventHtml(event) {
  const link = /^https?:\/\//.test(event.link ?? '') ? `<a href="${html(event.link)}" target="_blank" rel="noopener">${event.stage === 'posted' ? 'Posted artifact' : 'Stage artifact'}</a>` : ''
  return `<li><b>${html(label(event.stage ?? 'unrecorded'))}</b> · ${html(event.nativeEventId)} / revision ${html(event.revision)}<p>${html(event.summary)}</p><p>Issue ${html(event.issueId)} · episode ${html(event.episodeId)} · artifact ${html(event.artifactId)} · ${html(event.eventTime)} · ${html(event.qualification)}</p>${link}<p class="hash">${html(event.proofRef?.path)} · ${html(event.proofRef?.sha256)}</p></li>`
}
function excludedHtml(event) {
  if (!event.alternatives) return eventHtml(event)
  return `<li><details open><summary>${html(event.nativeEventId)} / revision ${html(event.revision)} · ${html(event.qualification)}</summary>
    <p>Competing native meanings · no counted winner.</p><ul>${event.alternatives.map(eventHtml).join('')}</ul></details></li>`
}
function stagesHtml(data, setup) {
  // The RCA stages card already carries its one "Not set up" line; the panel keeps only membership.
  if (notSetUp(setup)) return ''
  return `<section class="rca-stages"><h3>Recorded stage events</h3>${data.stages.designation ? `<p class="rca-synthetic">${html(data.stages.designation)}</p>` : ''}${populations(data.stages)}${coverageHtml(data.stages)}<p>${html(data.stages.reason)}</p><h4>Contributing timed events in the selected span</h4><ul class="rca-contributors">${data.stages.events.map(eventHtml).join('') || '<li>No eligible timed events in this span.</li>'}</ul><h4>Untimed, ambiguous and excluded evidence · outside contributing totals</h4><ul class="rca-excluded">${data.stages.excluded.map(excludedHtml).join('') || '<li>No excluded native events retained.</li>'}</ul></section>`
}
function render(data, document, membershipVisible, stagesVisible, setup) {
  const panel = document.getElementById('rca-range')
  if (!panel) return
  panel.hidden = !membershipVisible && !stagesVisible
  if (!data || panel.hidden) { panel.replaceChildren(); return }
  panel.innerHTML = `<header><p class="eyebrow">RCA EVIDENCE</p><h2>Membership and recorded activity</h2></header>${membershipVisible ? `<p>Current selector membership · independent of the selected event view span.</p>${data.membership.scopes.map(scopeHtml).join('') || '<p>No verified candidate snapshot is retained. Sync an available candidate source or register a shipped capture.</p>'}` : ''}
    ${stagesVisible ? stagesHtml(data, setup) : ''}`
}
function dayHtml(day, areas, metrics, setup) {
  if (notSetUp(setup) || !areas.some(area => area.id === 'rca') || !metrics.includes('rca-stages')) return ''
  return `<section class="rca-day"><h3>RCA · recorded stage events</h3>${populations(day.rca)}${coverageHtml(day.rca)}<p>${html(day.rca?.designation ?? day.rca?.reason ?? 'Stage evidence unavailable.')}</p><h4>Contributing timed events · ${html(day.date)}</h4>${day.rca?.events?.length ? `<ul class="rca-contributors">${day.rca.events.map(eventHtml).join('')}</ul>` : '<p>No eligible timed events for this day; inspect population qualifications above.</p>'}</section>`
}
function recordHtml(record) {
  const revisions = record.sourceRevisions ?? []
  return `<p class="qualification">Read-only RCA evidence. No RCA field supports correction or Clear. Candidate membership does not prove approval, posting or knowledge collection.</p><details open><summary>Identity, aliases and original observations</summary><ul>${revisions.map(revision => `<li>${html(revision.item.key)} · issue ${html(revision.item.metadata?.issueId)} · observed ${html(revision.item.observedAt)}<p>${html(revision.item.title)}</p><p>Aliases ${html(revision.item.metadata?.aliases?.join(', '))} · membership ${html(revision.item.metadata?.currentMembership)}</p><p class="hash">${html(revision.sourcePath)} · ${html(revision.sourceSha256)}</p></li>`).join('')}</ul></details>`
}
globalThis.qaRcaView = { card, trends, render, dayHtml, recordHtml }
})()
