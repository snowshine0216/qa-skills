// Pure Markdown report renderer for run-eval.mjs's reports/report.md output
// (mirrors benchmarks/sibling-retrieval/reportFormat.mjs). No I/O.
function formatValue(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4)
  return String(v)
}

function gateTableRows(gateResults) {
  return Object.entries(gateResults)
    .map(([name, gate]) => `| ${name} | ${gate.ok ? 'PASS' : 'FAIL'} | ${formatValue(gate.value)} | ${gate.threshold} | ${gate.unit} |`)
    .join('\n')
}

function familyBreakdown(perCase) {
  const byFamily = new Map()
  for (const c of perCase) {
    const row = byFamily.get(c.family) || { total: 0, passed: 0 }
    row.total += 1
    if (c.exactMatch) row.passed += 1
    byFamily.set(c.family, row)
  }
  return [...byFamily.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([family, row]) => `| ${family} | ${row.passed}/${row.total} |`)
    .join('\n')
}

function perCaseRows(perCase) {
  return perCase
    .map((c) => `| ${c.id} | ${c.family} | ${c.exactMatch ? 'PASS' : 'FAIL'} | ${c.silentMisdecision ? 'YES' : 'no'} |`)
    .join('\n')
}

export function renderReportMarkdown(result, { digestCheck } = {}) {
  const { gateResults, perCase, passed } = result
  if (gateResults.case_validation) {
    return `# feature-decision offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **FAIL — BENCHMARK INVALID (case_validation)**

${gateResults.case_validation.errors.map((e) => `- ${e}`).join('\n')}
`
  }

  return `# feature-decision offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **${passed ? 'PASS' : 'FAIL'}**

## Gates

| gate | status | value | threshold | unit |
| --- | --- | --- | --- | --- |
${gateTableRows(gateResults)}

## Committed parity-map shard dir — byte-identity check

${digestCheck ? `**${digestCheck.ok ? 'PASS' : 'FAIL'}** — ${digestCheck.detail}` : 'not recorded'}

## Per-family pass rate

| family | passed/total |
| --- | --- |
${familyBreakdown(perCase)}

## Per-case results

| case | family | exact match | silent misdecision |
| --- | --- | --- | --- |
${perCaseRows(perCase)}
`
}
