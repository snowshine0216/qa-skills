// Pure Markdown report renderer for run-eval.mjs's reports/report.md output
// (mirrors benchmarks/sibling-retrieval/reportFormat.mjs and
// benchmarks/feature-decision/lib/reportFormat.mjs). No I/O.
function formatValue(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4)
  return String(v)
}

function gateTableRows(gateResults) {
  return Object.entries(gateResults)
    .map(([name, gate]) => `| ${name} | ${gate.ok ? 'PASS' : 'FAIL'} | ${formatValue(gate.value)} | ${gate.threshold} | ${gate.unit} |`)
    .join('\n')
}

export function renderReportMarkdown({ passed, gateResults, manifestIntegrity, selfTest, factCounts, article, digestCheck }) {
  return `# capability-article offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **${passed ? 'PASS' : 'FAIL'}**

Real article: \`knowledge/domain/capability-matrix-advanced-sort.md\` (readStatus: ${article.readStatus}, reviewStatus: ${article.reviewStatus}, ${article.stanzas.length} machine stanzas)

## Manifest integrity pre-check (fixtures/source-facts.json)

**${manifestIntegrity.ok ? 'PASS' : 'FAIL'}** — ${manifestIntegrity.errors.length} violation(s)
${manifestIntegrity.errors.length ? manifestIntegrity.errors.map((e) => `- ${JSON.stringify(e)}`).join('\n') : ''}

## Integrity-checker self-test (negative controls)

**${selfTest.ok ? 'PASS' : 'FAIL'}** — ${selfTest.caught}/${selfTest.total} planted violations caught
${selfTest.misses.length ? selfTest.misses.map((m) => `- MISSED: ${m}`).join('\n') : ''}

## Fact manifest

${factCounts.total} facts (${factCounts.confirmed} confirmed, ${factCounts.unconfirmed} unconfirmed) covering ${factCounts.dimensions} dimensions.

## Gates

| gate | status | value | threshold | unit |
| --- | --- | --- | --- | --- |
${gateTableRows(gateResults)}

## Committed parity-map shard dir — byte-identity check

${digestCheck ? `**${digestCheck.ok ? 'PASS' : 'FAIL'}** — ${digestCheck.detail}` : 'not recorded'}
`
}
