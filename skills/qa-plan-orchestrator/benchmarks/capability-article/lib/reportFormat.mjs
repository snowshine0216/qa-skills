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

function baselinePinSection(baselinePin) {
  if (!baselinePin) return 'not recorded'
  const lines = [`**${baselinePin.ok ? 'PASS' : 'FAIL'}** — ${baselinePin.regressions.length} regression(s), ${baselinePin.improvements.length} improvement(s)`]
  for (const r of baselinePin.regressions) lines.push(`- REGRESSION ${r.gate} (${r.kind}): baseline=${JSON.stringify(r.baselineValue)} current=${JSON.stringify(r.currentValue)}${r.detail ? ` — ${r.detail}` : ''}`)
  for (const i of baselinePin.improvements) lines.push(`- improvement ${i.gate}: baseline=${JSON.stringify(i.baselineValue)} current=${JSON.stringify(i.currentValue)}`)
  return lines.join('\n')
}

export function renderReportMarkdown({ passed, gateResults, manifestIntegrity, selfTest, factCounts, article, digestCheck, baselinePin }) {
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

## Baseline pin (Task 7 — has this run's gate table gotten WORSE than the last pinned snapshot?)

RED on \`unsupported_confirmed\`/\`misplaced_unconfirmed\` is expected and pinned, not a failure of
this check by itself — only a gate moving in the WORSE direction (or a currently-passing gate
flipping to FAIL) fails this section. See \`baseline.json\`.

${baselinePinSection(baselinePin)}
`
}
