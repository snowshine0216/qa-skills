// Pure Markdown report renderer for run-eval.mjs's reports/report.md output
// (mirrors benchmarks/feature-decision/lib/reportFormat.mjs /
// benchmarks/sibling-retrieval/reportFormat.mjs). No I/O.
function scenarioRows(scenarioResults) {
  return scenarioResults
    .map((r) => `| ${r.number} | ${r.id} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.description} | ${r.failures.length ? r.failures.join('<br>') : '—'} |`)
    .join('\n')
}

export function renderReportMarkdown({ scenarioResults, passed }, { digestCheck } = {}) {
  const total = scenarioResults.length
  const passCount = scenarioResults.filter((r) => r.pass).length
  return `# phase2_5-integration offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **${passed ? 'PASS' : 'FAIL'}** (${passCount}/${total} scenarios)

## Committed parity-map shard dir — byte-identity check

${digestCheck ? `**${digestCheck.ok ? 'PASS' : 'FAIL'}** — ${digestCheck.detail}` : 'not recorded'}

## Per-scenario results

| # | id | status | description | failures |
| --- | --- | --- | --- | --- |
${scenarioRows(scenarioResults)}
`
}
