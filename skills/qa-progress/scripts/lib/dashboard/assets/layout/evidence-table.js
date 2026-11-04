'use strict'
{
// M2: one evidence table. A single day is one group; several days are the same table grouped by day.
// Rows are the timed records each day counts, with their clock source and inclusion in words.
const { html } = globalThis.qaCalendarJsonDisplay
const OUTCOMES = { pass: 'Passed', failed: 'Failed', fail: 'Failed', blocked: 'Blocked', 'ai-verify-pass': 'Passed',
  'ai-verify-failed': 'Failed', 'ai-verify-blocked': 'Blocked' }
const KINDS = { 'ai-fix': 'AI fix', 'new-automation': 'New automation', other: 'Other' }
const CLOCKS = { 'fix-comment': 'Fix comment', 'label-history': 'Label added' }
const SELECTIONS = { selected: 'Counted', superseded: 'Not counted · superseded by a later verification',
  'identity-unproven': 'Not counted · identity unproven', 'latest-verification-unproven': 'Not counted · latest verification unproven' }

// "2026-10-21T21:29:04.433-0400" → a parseable offset; any instant → Shanghai date and wall time.
const instant = value => typeof value === 'string' ? Date.parse(value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : NaN
const shanghai = value => { const ms = instant(value); return Number.isFinite(ms) ? new Date(ms + 8 * 3600000).toISOString() : null }
const dayOf = value => shanghai(value)?.slice(0, 10) ?? null
const clockAt = (name, value) => { const at = shanghai(value); return at ? `${name} · ${at.slice(11, 16)}` : `${name} · time not recorded` }
const has = (visibility, area, metric) => visibility.areas.includes(area) && visibility.metrics.includes(metric)
const setUp = (data, id) => !globalThis.qaSetupLine?.step(data.setup, id)
const outcome = value => OUTCOMES[value] ?? (value == null ? 'No outcome recorded' : String(value))
// M3: what each row's Trace needs; the record trace view renders it and fetches the rest on open.
const retainedSource = event => (event.proofRefs ?? []).find(ref => ref.kind === 'retained-original')?.sourceId ?? null
const rttTrace = event => ({ kind: 'rtt', eventId: event.eventId, sourceId: retainedSource(event), recordId: event.recordId,
  selection: event.selection, site: event.identity?.site ?? null, gaps: event.gaps ?? [] })
const explain = state => globalThis.qaTraceGlossary?.selection(state) ?? ''

function rttRows(data, day) {
  const counted = new Set((day.rtt?.reasons ?? []).flatMap(group => group.eventIds ?? []))
  const seen = new Set()
  return (data.rtt?.details ?? []).filter(event => {
    const onDay = counted.has(event.eventId) ||
      (event.selection !== 'selected' && event.selection !== 'outside-range' && dayOf(event.eventTime) === day.date)
    if (!onDay || seen.has(event.eventId)) return false
    seen.add(event.eventId)
    return true
  }).map(event => ({ area: 'RTT', key: event.key, outcome: outcome(event.effectiveOutcome ?? event.outcome),
    clock: clockAt(CLOCKS[event.trace?.kind] ?? 'Recorded time', event.eventTime),
    included: counted.has(event.eventId) ? 'Counted' : SELECTIONS[event.selection] ?? `Not counted · ${event.selection}`,
    counted: counted.has(event.eventId), why: counted.has(event.eventId) ? '' : explain(event.selection),
    recordId: event.recordId, trace: rttTrace(event), detail: '' }))
}

function prRows(data, day) {
  const ids = new Set(day.pr?.recordIds ?? [])
  return (data.pr?.details ?? []).filter(entry => ids.has(entry.recordId)).map(entry => {
    const confirmed = entry.confirmation?.answer?.confirmed?.kind
    return { area: 'PR', key: `${entry.repository}#${entry.number}`,
      outcome: confirmed ? KINDS[confirmed] ?? confirmed : `${KINDS[entry.suggested?.kind] ?? 'Unclassified'} (suggested)`,
      clock: clockAt('Merged', entry.mergedAt), included: entry.confirmation?.state === 'confirmed' ? 'Counted' : 'Awaiting owner confirmation',
      counted: entry.confirmation?.state === 'confirmed', why: 'Not counted until the owner confirms the kind of change.',
      trace: { kind: 'pr', recordId: entry.recordId, url: `https://github.com/${entry.repository}/pull/${entry.number}`, suggested: entry.suggested?.kind,
        confirmation: entry.confirmation?.state, readState: entry.readState ?? null, gaps: entry.confirmation?.gap ? [{ code: entry.confirmation.gap }] : [] },
      recordId: entry.recordId, detail: globalThis.qaPrView?.detail?.(entry) ?? '' }
  })
}

function scriptRows(data, day) {
  const point = (data.script?.days ?? []).find(item => item.date === day.date)
  return (point?.details ?? []).map(item => { const value = item.script ?? item
    return { area: 'Script', key: `${value.job ?? item.key} / ${value.build} / ${value.tc}`, outcome: outcome(item.effectiveValue?.outcome),
      clock: 'Job outcome', included: 'Counted', counted: true, recordId: item.id, detail: '' } })
}

const rcaRows = day => (day.rca?.events ?? []).map(event => ({ area: 'RCA', key: event.nativeEventId ?? 'Unidentified event',
  outcome: String(event.stage ?? 'unrecorded').replaceAll('-', ' '), clock: clockAt('Stage event', event.eventTime), included: 'Counted', counted: true,
  recordId: null, detail: `<ul class="evidence-rca">${globalThis.qaRcaView?.eventHtml?.(event) ?? ''}</ul>` }))
const featureRows = day => (day.feature?.executions ?? []).map(execution => ({ area: 'Feature', key: execution.key,
  outcome: execution.runState ?? 'qualified', clock: clockAt('Run start', execution.startedAt), included: 'Counted', counted: true,
  recordId: execution.views?.[0]?.recordId ?? null, detail: '' }))
const qualityRows = day => (day.quality?.rows ?? []).map(row => ({ area: 'Candidate', key: `${row.run} / ${row.id}`,
  outcome: row.value?.verdict || 'Awaiting verdict', clock: clockAt('First recorded', row.firstRecordedAt), included: 'Counted', counted: true,
  recordId: row.recordId, detail: '' }))
const SIGNALS = ['discovered', 'filed', 'assisted', 'fixConfirmation', 'escaped']
const signalText = row => SIGNALS.filter(name => row[name]).map(name => name === 'fixConfirmation' ? 'fix confirmation' : name).join(', ')
const attributionRows = day => (day.attribution?.rows ?? []).map(row => ({ area: 'Attribution', key: row.key,
  outcome: signalText(row) || 'No AI signal', clock: clockAt('Created', row.createdAt),
  included: row.involved ? 'Counted in M12' : 'Not counted · no AI signal', counted: Boolean(row.involved),
  why: 'Not counted in M12: the issue carries no AI label and no owner answer.',
  trace: { kind: 'attribution', url: row.provider ? `https://${row.provider}/browse/${row.key}` : null, labels: row.rawLabels ?? row.labels ?? [],
    gaps: row.answerGap ? [{ code: row.answerGap }] : [] },
  recordId: null, detail: '' }))

function rows(data, visibility) {
  return (data.days ?? []).map(day => ({ date: day.date, day, rows: [
    ...(has(visibility, 'rtt', 'rtt-outcomes') ? rttRows(data, day) : []),
    ...(has(visibility, 'script-fix', 'pr-measures') ? prRows(data, day) : []),
    ...(has(visibility, 'script-fix', 'script-outcomes') && setUp(data, 'script-outcomes') ? scriptRows(data, day) : []),
    ...(has(visibility, 'rca', 'rca-stages') && setUp(data, 'rca-stages') ? rcaRows(day) : []),
    ...(has(visibility, 'feature-testing', 'feature-execution') && setUp(data, 'local-feature-execution') ? featureRows(day) : []),
    ...(has(visibility, 'feature-testing', 'candidate-quality') && setUp(data, 'candidate-quality') ? qualityRows(day) : []),
    ...(has(visibility, 'feature-testing', 'issue-attribution') ? attributionRows(day) : [])] }))
}

const COLUMNS = ['Key', 'Area', 'Outcome', 'Clock', 'Included', '']
const traceCell = row => globalThis.qaRecordTrace?.cellHtml(row) || (row.detail ? `<details><summary>Trace</summary>${row.detail}</details>` : '')
const rowHtml = row => `<tr class="evidence-row" data-area="${html(row.area)}" data-counted="${row.counted ? 'true' : 'false'}" data-included="${html(row.included)}" data-why="${html(row.why ?? '')}"><th scope="row">${html(row.key)}</th><td>${html(row.area)}</td>
  <td>${html(row.outcome)}</td><td>${html(row.clock)}</td><td class="${row.counted ? 'included' : 'excluded'}">${html(row.included)}</td>
  <td class="evidence-actions">${row.recordId ? `<button type="button" data-record-id="${encodeURIComponent(row.recordId)}">Review</button>` : ''}${traceCell(row)}</td></tr>`

// M5: in a range, the day header opens that single day.
const dayTitle = (date, drill) => drill
  ? `<button type="button" class="day-drill" data-drill-date="${html(date)}" aria-label="Show only ${html(date)}">${html(date)}</button>`
  : `<b>${html(date)}</b>`

function groupHtml(group, { label, notes }, drill) {
  const count = group.rows.length
  const body = count ? group.rows.map(rowHtml).join('') : `<tr><td class="evidence-empty" colspan="${COLUMNS.length}">No timed evidence records on this day.</td></tr>`
  const note = notes(group.day)
  return `<tbody class="day-group" data-date="${html(group.date)}"><tr class="day-head"><th colspan="${COLUMNS.length}">${dayTitle(group.date, drill)}
    <span>${html(label(group.day))}</span><span>${count} record${count === 1 ? '' : 's'}</span></th></tr>
    ${note ? `<tr class="day-notes"><td colspan="${COLUMNS.length}"><details><summary>Day coverage and exclusions</summary>${note}</details></td></tr>` : ''}${body}</tbody>`
}

function tableHtml(data, visibility, render) {
  const groups = rows(data, visibility)
  return `<header class="evidence-heading"><h2>Evidence</h2><p>${data.days.length > 1 ? 'Grouped by day · ' : ''}timed records that each day counts</p>
    ${globalThis.qaEvidenceFilter?.controlHtml(groups) ?? ''}</header>
    <div class="evidence-scroll"><table class="evidence-table"><thead><tr>${COLUMNS.map(name => `<th scope="col">${name}</th>`).join('')}</tr></thead>
    ${groups.map(group => groupHtml(group, render, data.days.length > 1)).join('')}</table></div>`
}

globalThis.qaEvidenceTable = { rows, html: tableHtml }
}
