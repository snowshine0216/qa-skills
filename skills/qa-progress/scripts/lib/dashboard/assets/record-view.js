'use strict'
{
const { escape } = globalThis.qaReviewRenderer
const outcomeLabels = { 'ai-verify-pass': 'Passed', 'ai-fix-confirmation': 'Passed (legacy)',
  'ai-verify-failed': 'Failed', 'ai-verify-blocked': 'Blocked' }
const outcome = value => value && typeof value === 'object' ? `${value.verdict || value.outcome || 'Awaiting'} · ${value.verdict != null ? 'candidate verdict' : value.class ?? 'read only'}` : outcomeLabels[value] ?? value ?? 'No outcome recorded'
const valueText = value => value && typeof value === 'object' ? JSON.stringify(value) : value
function isFeatureExecution(record) {
  return record.stream === 'feature-testing' && record.kind === 'feature-execution' &&
    /^feature-execution:[a-f0-9]{64}$/.test(record.id) && record.sourceRevisions?.some(revision =>
      /^feature-capture:[a-f0-9]{64}$/.test(revision.sourceId ?? '') && revision.item?.id === record.id &&
      revision.item.kind === 'feature-execution' && revision.item.stream === 'feature-testing' &&
      typeof revision.item.featureExecution?.namespace === 'string' && typeof revision.item.featureExecution?.key === 'string') === true
}
function isFeatureCandidate(record) {
  return record.stream === 'feature-testing' && record.kind === 'feature-candidate' &&
    /^feature-candidate:[a-f0-9]{64}$/.test(record.id) && record.sourceRevisions?.some(revision =>
      /^feature-capture:[a-f0-9]{64}$/.test(revision.sourceId ?? '') && revision.item?.id === record.id &&
      revision.item.kind === 'feature-candidate' && typeof revision.item.candidate?.namespace === 'string') === true
}
function selectionButton(record, selectedId, extraClass = '') {
  const selected = record.id === selectedId
  return `<button type="button" data-record-id="${encodeURIComponent(record.id)}" class="record-choice${extraClass ? ` ${extraClass}` : ''}${selected ? ' selected' : ''}" aria-pressed="${selected}"><span>${escape(record.key)}</span><small>${escape(isFeatureExecution(record) ? 'Run / Summary · read-only' : record.stream === 'rca' ? 'Membership · stage unrecorded' : outcome(record.effectiveValue))}</small></button>`
}
function listHtml(records, selectedId) {
  return records.map(record => selectionButton(record, selectedId)).join('')
}
function summaryHtml(record) {
  if (record.stream === 'rca') return globalThis.qaRcaView?.recordHtml(record) ?? '<p>Read-only RCA evidence.</p>'
  if (record.kind === 'job-outcome') return globalThis.qaScriptView?.recordHtml(record) ?? ''
  if (record.kind === 'pull-request') return '<p>Read-only PR evidence; generic corrections cannot create owner confirmations.</p>'
  const summary = record.summary
  if (record.rtt?.qualification?.state === 'qualified') return `<p class="qualification">Excluded from selected-range verification totals · ${escape(record.rtt.qualification.reason)}</p>`
  if (record.eligibility.state !== 'included') return `<p class="qualification">Excluded from verification totals · ${escape(record.eligibility.reason)}</p>`
  const unresolved = !Object.hasOwn(outcomeLabels, record.effectiveValue)
    ? '<p class="qualification">No recognized effective verification outcome is recorded. Apply a reasoned correction or retain this record as unresolved.</p>' : ''
  return `${unresolved}<p class="record-summary"><strong>${escape(summary.passed)} passed</strong><span>${escape(summary.failed)} failed</span><span>${escape(summary.blocked)} blocked</span><span>${escape(summary.timed)} timed record</span></p>`
}
function historicalValue(value) {
  if (!value || typeof value !== 'object') return ''
  return `<dl class="record-values">${['outcome','class','reason','note'].map(field => `<dt>Saved ${escape(field)}</dt><dd>${escape(value[field] ?? 'Unavailable')}</dd>`).join('')}</dl>`
}
function historyHtml(history) {
  if (!history.length) return '<p class="muted">No owner corrections recorded.</p>'
  return `<ol class="correction-history">${history.map(event => `<li><strong>${escape(event.action === 'clear' ? 'Correction cleared' : `Effective value → ${outcome(event.value)}`)}</strong>${historicalValue(event.value)}<span>${escape(event.reason)}</span><small>revision ${escape(event.revision)} · ${escape(event.committedAt)}</small></li>`).join('')}</ol>`
}
function selectionHtml(record) {
  if (record.selection?.state !== 'ambiguous') return ''
  const candidates = record.selection.candidates.map(candidate => `<li><strong>${escape(candidate.sourceId)}</strong> · raw ${escape(candidate.rawValue)} · observed ${escape(candidate.observedAt)} · ${escape(candidate.sourcePath)} · SHA-256 ${escape(candidate.sourceSha256)}</li>`).join('')
  return `<p class="record-conflict"><strong>Observation order is ambiguous.</strong> ${escape(record.selection.reason)}</p><details open><summary>Retained source candidates</summary><ul>${candidates}</ul></details>`
}
function conflictHtml(conflict) {
  if (!conflict.active) return ''
  if (conflict.reason === 'source-resolved') return '<p class="record-conflict"><strong>Source selection is now resolved while the owner correction remains effective.</strong> Review the current source, then revise or clear the correction.</p>'
  return '<p class="record-conflict"><strong>Source changed while owner correction remains effective.</strong> Review the newest raw value, then revise or clear the correction.</p>'
}
// M2: the revision is storage detail; it stays inspectable under a closed disclosure, off the main surface.
const factsHtml = (record, withId = false) => `<details class="record-facts"><summary>Record facts</summary><p>${withId ? `${escape(record.id)} · ` : ''}Saved revision ${escape(record.revision)}</p></details>`
function detailHtml(record) {
  if (isFeatureExecution(record)) return `<header class="record-title"><h3>${escape(record.key)}</h3>${factsHtml(record)}</header>${selectionHtml(record)}${globalThis.qaFeatureView?.recordHtml(record) ?? ''}<details><summary>Historical corrections (read-only)</summary>${historyHtml(record.history)}</details>`
  if (record.kind === 'feature-candidate') return `<header class="record-title"><h3>${escape(record.key)}</h3>${factsHtml(record)}</header>${selectionHtml(record)}${conflictHtml(record.conflict)}${globalThis.qaQualityView?.recordHtml(record) ?? ''}<details open><summary>Correction history</summary>${historyHtml(record.history)}</details>`
  if (record.stream === 'rca') return `<header class="record-title"><h3>${escape(record.key)}</h3>${factsHtml(record, true)}</header>${selectionHtml(record)}${globalThis.qaRcaView?.recordHtml(record) ?? ''}<details open><summary>Correction history</summary>${historyHtml(record.history)}</details>`
  const conflict = conflictHtml(record.conflict)
  const evidence = record.evidence ?? {}
  return `<header class="record-title"><div><p class="eyebrow">${escape(record.stream)} · ${escape(record.kind)}</p><h3>${escape(record.key)}</h3></div>${factsHtml(record)}</header>${selectionHtml(record)}${conflict}${summaryHtml(record)}${globalThis.qaRttView?.recordHtml(record) ?? ''}<dl class="record-values"><dt>Raw source value</dt><dd>${escape(valueText(record.rawValue))}</dd><dt>Effective value</dt><dd><strong>${escape(valueText(record.effectiveValue))}</strong></dd><dt>${record.stream === 'rca' ? 'Stage event time' : 'Verification time'}</dt><dd>${escape(record.eventTime ?? 'Not recorded — excluded from timed totals')}</dd><dt>Record identity</dt><dd>${escape(record.identity?.recordId ?? record.id)} · ${escape(record.identity?.reason ?? 'Identity qualification unavailable')}</dd><dt>Evidence reference</dt><dd>${escape(evidence.sourceRef ?? 'No single authoritative current source')}</dd><dt>Retained source</dt><dd>${escape(evidence.sourcePath ?? 'See retained source candidates')}</dd><dt>Source identity</dt><dd>${escape(evidence.sourceId ?? 'Ambiguous')}</dd><dt>Source SHA-256</dt><dd class="hash">${escape(evidence.sourceSha256 ?? 'See retained source candidates')}</dd></dl><details open><summary>Correction history</summary>${historyHtml(record.history)}</details>`
}
globalThis.qaRecordView = { listHtml, detailHtml, selectionButton, isFeatureExecution, isFeatureCandidate }
}
