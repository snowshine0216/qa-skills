function formatValue(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(4)
  return String(value)
}

function gateTableRows(gateResults) {
  return Object.entries(gateResults)
    .map(([name, gate]) => `| ${name} | ${gate.ok ? 'PASS' : 'FAIL'} | ${formatValue(gate.value)} | ${gate.threshold} | ${gate.unit} |`)
    .join('\n')
}

function familyBreakdown(perCase) {
  const byFamily = new Map()
  for (const row of perCase) {
    const current = byFamily.get(row.family) || { total: 0, passed: 0 }
    current.total += 1
    if (row.exactMatch) current.passed += 1
    byFamily.set(row.family, current)
  }
  return [...byFamily.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([family, row]) => `| ${family} | ${row.passed}/${row.total} |`)
    .join('\n')
}

function perCaseRows(perCase) {
  return perCase
    .map((row) => `| ${row.id} | ${row.family} | ${row.exactMatch ? 'PASS' : 'FAIL'} | ${row.silentMisdecision ? 'YES' : 'no'} | ${(row.actual.asked_kinds || []).join(', ') || '—'} |`)
    .join('\n')
}

function stillShowsDetail(perCase) {
  const row = perCase.find((item) => item.pin === 'still-shows')
  if (!row) return '_No still-shows pin in this run._'
  return `\`\`\`json
${JSON.stringify(row.packet, null, 2)}
\`\`\``
}

export function renderReportMarkdown(result, { digestCheck } = {}) {
  const { gateResults, perCase, passed } = result
  if (gateResults.case_validation) {
    return `# requirements-clarification offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **FAIL — BENCHMARK INVALID (case_validation)**

${gateResults.case_validation.errors.map((error) => `- ${error}`).join('\n')}
`
  }

  return `# requirements-clarification offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **${passed ? 'PASS' : 'FAIL'}**

## Gates

| gate | status | value | threshold | unit |
| --- | --- | --- | --- | --- |
${gateTableRows(gateResults)}

## Committed parity-map shard dir — byte-identity check

${digestCheck ? `**${digestCheck.ok ? 'PASS' : 'FAIL'}** — ${digestCheck.detail}` : 'not recorded'}

This suite must never read or write \`references/parity-map/\` except to digest it for this check.

## Per-family pass rate

| family | passed/total |
| --- | --- |
${familyBreakdown(perCase)}

## Per-case results

| case | family | exact match | silent misdecision | asked kinds |
| --- | --- | --- | --- | --- |
${perCaseRows(perCase)}

## Still-shows packet

${stillShowsDetail(perCase)}
`
}
