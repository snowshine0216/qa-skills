(() => {
const { escape } = globalThis.qaReviewRenderer
const outcome = value => ({ 'ai-verify-pass': 'Passed', 'ai-fix-confirmation': 'Passed (legacy)',
  'ai-verify-failed': 'Failed', 'ai-verify-blocked': 'Blocked' })[value] ?? value ?? 'Unavailable'
function listHtml(records, selectedId) {
  return records.map(record => `<button type="button" data-record-id="${encodeURIComponent(record.id)}" class="record-choice${record.id === selectedId ? ' selected' : ''}" aria-pressed="${record.id === selectedId}"><span>${escape(record.key)}</span><small>${escape(outcome(record.effectiveValue))} · revision ${escape(record.revision)}</small></button>`).join('')
}
function summaryHtml(record) {
  const summary = record.summary
  if (record.eligibility.state !== 'included') return `<p class="qualification">Excluded from verification totals · ${escape(record.eligibility.reason)}</p>`
  return `<p class="record-summary"><strong>${escape(summary.passed)} passed</strong><span>${escape(summary.failed)} failed</span><span>${escape(summary.blocked)} blocked</span><span>${escape(summary.timed)} timed record</span></p>`
}
function historyHtml(history) {
  if (!history.length) return '<p class="muted">No owner corrections recorded.</p>'
  return `<ol class="correction-history">${history.map(event => `<li><strong>${escape(event.action === 'clear' ? 'Correction cleared' : `Effective value → ${outcome(event.value)}`)}</strong><span>${escape(event.reason)}</span><small>revision ${escape(event.revision)} · ${escape(event.committedAt)}</small></li>`).join('')}</ol>`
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
function detailHtml(record) {
  const conflict = conflictHtml(record.conflict)
  const evidence = record.evidence ?? {}
  return `<header class="record-title"><div><p class="eyebrow">${escape(record.stream)} · ${escape(record.kind)}</p><h3>${escape(record.key)}</h3></div><span>revision ${escape(record.revision)}</span></header>${selectionHtml(record)}${conflict}${summaryHtml(record)}<dl class="record-values"><dt>Raw source value</dt><dd>${escape(record.rawValue)}</dd><dt>Effective value</dt><dd><strong>${escape(record.effectiveValue)}</strong></dd><dt>Verification time</dt><dd>${escape(record.eventTime ?? 'Unavailable — excluded from timed totals')}</dd><dt>Record identity</dt><dd>${escape(record.identity?.recordId ?? record.id)} · ${escape(record.identity?.reason ?? 'Identity qualification unavailable')}</dd><dt>Evidence reference</dt><dd>${escape(evidence.sourceRef ?? 'No single authoritative current source')}</dd><dt>Retained source</dt><dd>${escape(evidence.sourcePath ?? 'See retained source candidates')}</dd><dt>Source identity</dt><dd>${escape(evidence.sourceId ?? 'Ambiguous')}</dd><dt>Source SHA-256</dt><dd class="hash">${escape(evidence.sourceSha256 ?? 'See retained source candidates')}</dd></dl><details open><summary>Correction history</summary>${historyHtml(record.history)}</details>`
}
globalThis.qaRecordView = { listHtml, detailHtml }
})()
