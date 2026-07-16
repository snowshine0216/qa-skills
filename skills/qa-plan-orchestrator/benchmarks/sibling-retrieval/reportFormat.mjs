// Pure Markdown report renderer for run-eval.mjs's reports/report.md output
// (spec sec 9, plan Task 19). No I/O -- takes the evaluateSiblingRetrieval
// result and returns a string.

function formatValue(v) {
  return typeof v === 'number' ? v.toFixed(4) : String(v)
}

function gateTableRows(gateResults) {
  return Object.entries(gateResults)
    .map(([name, gate]) => `| ${name} | ${gate.ok ? 'PASS' : 'FAIL'} | ${formatValue(gate.value)} | ${gate.threshold} | ${gate.unit} |`)
    .join('\n')
}

function perCaseRows(perCase) {
  return perCase
    .map((c) => {
      const m = c.metrics
      return `| ${c.id} | ${c.type} | ${c.retrieved_ids.length} | ${formatValue(m.recall_at_5)} | ${formatValue(m.precision_at_5)} | ${m.ndcg_at_5 === null ? 'n/a' : formatValue(m.ndcg_at_5)} | ${formatValue(m.mrr)} |`
    })
    .join('\n')
}

export function renderReportMarkdown(result) {
  const { aggregate, gateResults, perCase, passed } = result
  return `# Sibling-retrieval offline benchmark report

Generated: ${new Date().toISOString()}

Overall: **${passed ? 'PASS' : 'FAIL'}**

## Gates

| gate | status | value | threshold | unit |
| --- | --- | --- | --- | --- |
${gateTableRows(gateResults)}

## Legacy baseline vs new ranker (macro-averaged over positive cases)

| metric | legacy | new ranker |
| --- | --- | --- |
| recall@5 | ${formatValue(aggregate.legacy_baseline.recall_at_5)} | ${formatValue(aggregate.recall_at_5)} |
| precision@5 | ${formatValue(aggregate.legacy_baseline.precision_at_5)} | ${formatValue(aggregate.precision_at_5)} |

Aggregate: ${aggregate.case_count} cases (${aggregate.positive_case_count} positive, ${aggregate.no_result_case_count} no-result); ndcg@5=${formatValue(aggregate.ndcg_at_5)}; mrr=${formatValue(aggregate.mrr)} (advisory).

## Per-case results

| case | type | returned | recall@5 | precision@5 | ndcg@5 | mrr |
| --- | --- | --- | --- | --- | --- | --- |
${perCaseRows(perCase)}
`
}
