'use strict'
{
const html = value => globalThis.qaReviewRenderer.escape(value ?? 'Unavailable')
const json = value => html(JSON.stringify(value ?? null))
function facts(summary) {
  if (!summary) return '<p>Feature execution is unavailable. Supply existing native Run/Summary evidence.</p>'
  const tc = summary.recorded, runs = summary.runs
  return `<p class="feature-primary"><strong>${html(tc?.handled ?? 'Unknown')} handled TCs</strong><span>Recorded progress · ${html(summary.status)}</span></p>
    <p>${tc ? `${html(tc.pass)} pass · ${html(tc.fail)} fail · ${html(tc.blocked)} blocked · ${html(tc.notRun)} not run · ${html(tc.total)} total TCs` : 'No usable recorded TC subtotal; this is not a proved zero.'}</p>
    <p>${html(runs?.eligible)} eligible runs · ${html(runs?.finished)} finished · ${html(runs?.running)} running · ${html(runs?.paused)} paused</p>
    <p class="muted">${summary.completeTotal ? 'Exhaustive population proven for the selected interval.' : 'Exhaustive total unknown. Recorded progress is a usable subtotal, including in-progress runs.'}</p>
    <p class="muted">Candidate quality is reported in the Candidate quality panel.</p>`
}
// M1: when the server cannot read Feature evidence, the card names the setup step instead of a bare "unavailable".
function setupHtml(setup) {
  const step = (setup ?? []).find(entry => entry.id === 'local-feature-execution')
  return step ? `<p class="setup-step" data-setup="local-feature-execution"><b>Setup needed:</b> ${html(step.action)}</p>` : ''
}
const notSetUp = setup => globalThis.qaSetupLine?.step(setup, 'local-feature-execution') ?? null
const setUpLine = step => globalThis.qaSetupLine.line(step, 'Feature execution')
function card(data, setup) {
  const step = notSetUp(setup)
  if (step) return `<article class="metric-card feature-card" data-area-card="feature-testing">${setUpLine(step)}</article>`
  return `<article class="metric-card feature-card" data-area-card="feature-testing"><div class="card-head"><span>FEATURE EXECUTION</span><span>Run-start cohort</span></div><h3>Run / Summary</h3>${setupHtml(setup)}${facts(data?.span)}</article>`
}
function executionHtml(execution) {
  return `<details class="feature-run"><summary>${html(execution.key)} · ${html(execution.runState ?? 'qualified')}</summary><p>Original Run start ${html(execution.startedAt)} · Asia/Shanghai cohort</p>
    <p>Parent ${html(execution.parentExecutionId ?? 'none')} · ${html(execution.code ?? 'coherent retained views')}</p>
    <p>Recorded TCs ${json(execution.tc)} · retest dossiers ${json(execution.retestDossiers)}</p>
    ${execution.views.map(view => `<p>View ${html(view.key)} · observed ${html(view.observedAt)} · original SHA-256 <span class="hash">${html(view.sourceHash)}</span></p>
      <button type="button" data-record-id="${encodeURIComponent(view.recordId)}">Inspect ${html(view.key)} Run evidence</button>`).join('')}</details>`
}
function exclusionsHtml(summary) {
  return (summary?.exclusions ?? []).length ? `<details><summary>Qualified / excluded native evidence</summary><ul>${summary.exclusions.map(gap => `<li>${html(gap.id ?? gap.key)} · ${html(gap.code)} · ${html(gap.action ?? 'Inspect the retained native views; no TC components are inferred.')}</li>`).join('')}</ul></details>` : ''
}
function dayHtml(day, areas, metrics, setup) {
  if (notSetUp(setup) || !day.feature || !areas.some(area => area.id === 'feature-testing') || !metrics.includes('feature-execution')) return ''
  return `<section class="feature-day"><h3>Feature Run-start cohort</h3>${facts(day.feature)}${day.feature.executions.map(executionHtml).join('')}${exclusionsHtml(day.feature)}</section>`
}
function trends(data, setup) {
  if (!data) return ''
  const step = notSetUp(setup)
  if (step) return `<article class="trend-chart feature-card" data-area-card="feature-testing">${setUpLine(step)}</article>`
  const days = data.days, max = Math.max(1, ...days.map(day => day.recorded?.handled ?? 0))
  const points = days.map((day, index) => ({ date: day.date, count: day.recorded?.handled ?? null, x: 26 + 308 * index / Math.max(1, days.length - 1) }))
  return `<article class="trend-chart feature-card" data-area-card="feature-testing"><h3>Feature recorded progress · handled TCs</h3>
    <svg viewBox="0 0 360 120" role="img" aria-label="Feature daily handled TCs, unknown days are gaps"><desc>${html(points.map(point => `${point.date}: ${point.count ?? 'unknown'}`).join('; '))}</desc>
    <line class="axis" x1="26" y1="90" x2="334" y2="90"/>${points.map(point => `<text x="${point.x}" y="112" text-anchor="middle">${html(point.date.slice(5))}</text>${point.count == null ? `<text x="${point.x}" y="77" text-anchor="middle">unknown</text>` : `<circle cx="${point.x}" cy="${90 - point.count / max * 60}" r="5"/><text x="${point.x}" y="${80 - point.count / max * 60}" text-anchor="middle">${point.count}</text>`}`).join('')}</svg>
    <p>Original Run-start cohorts; later observations update progress on the original day.</p></article>`
}
function recordHtml(record) {
  const raw = record.rawValue
  const revisions = (record.sourceRevisions ?? []).map(revision => `<li>Revision ${html(revision.revision)} · observed ${html(revision.item.observedAt)} · ${html(revision.sourcePath)} · SHA-256 ${html(revision.sourceSha256)}</li>`).join('')
  return `<p class="qualification"><b>Read-only Feature Run / Summary.</b> Aggregate totals and source state cannot be corrected or cleared.</p>
    <dl class="record-values"><dt>${raw?.lineage?.relation === 'reclassification' ? 'View header time (original cohort requires the linked execution)' : 'Original Run start'}</dt><dd>${html(raw?.startedAt)} · Asia/Shanghai cohort</dd><dt>Observed source state</dt><dd>${html(raw?.runState)}</dd>
    <dt>Observation clock</dt><dd>${html(record.observedAt)} (separate from execution time)</dd><dt>TC components</dt><dd>${json(raw?.summary?.tc)}</dd>
    <dt>Original SHA-256</dt><dd class="hash">${html(raw?.sourceHash)}</dd><dt>Lineage / selected cases / dossiers</dt><dd>${json(raw?.lineage)}</dd>
    <dt>Retained candidate references (no inferred defects)</dt><dd>${json(raw?.candidateEvidence)}</dd></dl>
    <details open><summary>Original Run header</summary><pre>${html(raw?.rawHeader)}</pre></details><details><summary>Immutable source revision history</summary><ul>${revisions}</ul></details>`
}
function render(data, document, visible, setup) {
  const panel = document.getElementById('feature-range')
  if (!panel) return
  panel.hidden = !visible
  if (!visible || !data) return
  // The area's card already carries its one "Not set up" line; the evidence panel stays closed.
  if (notSetUp(setup)) { panel.hidden = true; panel.replaceChildren(); return }
  const read = data.sourceRead
  panel.innerHTML = `<header><p class="eyebrow">FEATURE TESTING</p><h2>Execution evidence</h2><p>Native Run start → recorded Summary progress</p></header>${setupHtml(setup)}${facts(data.span)}
    <p>Current source read: <b>${html(read?.state ?? 'not synchronized')}</b> · ${html(read?.reason ?? 'Coverage remains independently qualified')} · read at ${html(read?.readAt)}</p>
    <details><summary>Recorded TC partitions</summary><p>Finished runs ${json(data.span.finished)}</p><p>In-progress runs ${json(data.span.inProgress)}</p></details>
    ${data.span.executions.map(executionHtml).join('')}${exclusionsHtml(data.span)}${data.untimed?.length ? `<details><summary>Untimed / orphan executions</summary>${data.untimed.map(executionHtml).join('')}</details>` : ''}`
}
globalThis.qaFeatureView = { render, card, trends, dayHtml, recordHtml }
}
