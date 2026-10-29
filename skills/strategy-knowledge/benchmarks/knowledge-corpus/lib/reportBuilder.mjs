const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))

const caseRows = (result) => (result.cases || []).map((record) => ({
  suite: result.suite,
  id: record.case_id,
  passed: record.passed,
  recall: record.metrics?.recall ?? record.metrics?.overall_recall ?? 'unscored',
  precision: record.metrics?.precision ?? 'unscored',
  failures: (record.failures || []).join('; '),
  result: record.status === 'candidate' ? 'NOT EVALUATED' : (record.passed ? 'PASS' : 'FAIL'),
}))

export const flattenCaseRows = (results) => results.flatMap(caseRows)

const resultClass = result => ({ PASS: 'pass', FAIL: 'fail' })[result] ?? 'not-evaluated'

export function renderMarkdownReport(results, mutations, networkAttempts) {
  const rows = flattenCaseRows(results)
  return [
    '# Knowledge corpus evaluation', '',
    `- Suites: ${results.length}`,
    `- Cases: ${rows.length}`,
    `- Failed cases: ${rows.filter(({ passed }) => passed === false).length}`,
    `- Network attempts: ${networkAttempts.length}`,
    `- Guard mutations detected: ${mutations.filter(({ mutation_detected }) => mutation_detected).length}/${mutations.length}`,
    '', '| Suite | Case | Result | Recall | Precision | Failures |', '|---|---|---:|---:|---:|---|',
    ...rows.map((row) => `| ${row.suite} | ${row.id} | ${row.result} | ${row.recall} | ${row.precision} | ${row.failures || '—'} |`),
    '', '## Mutation guards', '',
    ...mutations.map((row) => `- ${row.case_id} / ${row.guard}: ${row.mutation_detected ? 'detected' : 'MISSED'} (${row.observed_failures.join(', ')})`),
    '',
  ].join('\n')
}

export function renderHtmlReport(results, mutations, networkAttempts) {
  const rows = flattenCaseRows(results)
    .map((row) => `<tr><td>${escape(row.suite)}</td><td>${escape(row.id)}</td><td class="${resultClass(row.result)}">${escape(row.result)}</td><td>${escape(row.recall)}</td><td>${escape(row.precision)}</td><td>${escape(row.failures || '—')}</td></tr>`).join('')
  return `<!doctype html><meta charset="utf-8"><title>Knowledge corpus evaluation</title><style>body{font:15px/1.45 system-ui;margin:32px;color:#172033}table{border-collapse:collapse;width:100%}th,td{padding:10px;border-bottom:1px solid #d8deea;text-align:left}.pass{color:#167348;font-weight:700}.fail{color:#b42318;font-weight:700}.not-evaluated{color:#667085;font-weight:700}.card{display:inline-block;padding:12px 18px;background:#f4f7fb;border-radius:10px;margin:0 10px 20px 0}</style><h1>Knowledge corpus evaluation</h1><div class="card">${rows ? flattenCaseRows(results).length : 0} cases</div><div class="card">${mutations.filter(({ mutation_detected }) => mutation_detected).length}/${mutations.length} mutation guards</div><div class="card">${networkAttempts.length} network attempts</div><table><thead><tr><th>Suite</th><th>Case</th><th>Result</th><th>Recall</th><th>Precision</th><th>Failures</th></tr></thead><tbody>${rows}</tbody></table>`
}
