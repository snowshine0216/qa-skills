import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeMd(str) {
  return String(str).replace(/\|/g, '\\|')
}

function pct(v) {
  if (v === null || v === undefined) return 'n/a'
  return `${Math.round(v * 100)}%`
}

function ms(v) {
  if (v === null || v === undefined) return 'n/a'
  return `${v}ms`
}

function fmtScore(v) {
  if (v === null || v === undefined) return 'n/a'
  return v.toFixed(3)
}

function buildMarkdown(report) {
  const { adapter, startedAt, endedAt, cases, aggregate: agg } = report
  const lines = []

  lines.push(`# Eval Report — ${adapter}`)
  lines.push(``)
  lines.push(`**Started:** ${startedAt}  **Ended:** ${endedAt}`)
  lines.push(``)

  lines.push(`## Top-line Metrics`)
  lines.push(``)
  lines.push(`| Metric | Value |`)
  lines.push(`|--------|-------|`)
  lines.push(`| pass_rate | ${pct(agg.pass_rate)} |`)
  lines.push(`| first_pass_quality_mean | ${pct(agg.first_pass_quality_mean)} |`)
  lines.push(`| quality_score_mean | ${pct(agg.quality_score_mean)} |`)
  lines.push(`| cost_mean | ${agg.cost_mean != null ? `$${agg.cost_mean.toFixed(2)}` : 'n/a'} |`)
  lines.push(`| p95_latency_ms | ${ms(agg.p95_latency_ms)} |`)
  lines.push(`| rescued_count | ${agg.rescued_count} |`)
  lines.push(`| exhausted_count | ${agg.exhausted_count} |`)
  lines.push(``)

  lines.push(`## Per-Case Results`)
  lines.push(``)
  lines.push(`| Case ID | Verdict | first_pass_quality | quality_score | overall_judge | Duration |`)
  lines.push(`|---------|---------|-------------------|---------------|---------------|----------|`)
  for (const c of cases) {
    const m = c.metrics || {}
    lines.push(
      `| ${escapeMd(c.caseId)} | ${escapeMd(c.verdict)} | ${pct(m.first_pass_quality)} | ${pct(m.quality_score)} | ${fmtScore(m.overall_judge)} | ${ms(m.total_duration_ms)} |`,
    )
  }
  lines.push(``)

  const dims = Object.keys(agg.judge_mean_by_dimension || {})
  if (dims.length > 0) {
    lines.push(`## Judge Scores by Dimension`)
    lines.push(``)
    lines.push(`| Dimension | Mean Score |`)
    lines.push(`|-----------|-----------|`)
    for (const dim of dims) {
      lines.push(`| ${escapeMd(dim)} | ${fmtScore(agg.judge_mean_by_dimension[dim])} |`)
    }
    lines.push(``)
  }

  const suites = Object.keys(agg.suite_breakdown || {})
  if (suites.length > 0) {
    lines.push(`## Suite Breakdown`)
    lines.push(``)
    lines.push(`| Suite | Cases | Pass Rate |`)
    lines.push(`|-------|-------|-----------|`)
    for (const suite of suites) {
      const { count, pass_rate } = agg.suite_breakdown[suite]
      lines.push(`| ${escapeMd(suite)} | ${count} | ${pct(pass_rate)} |`)
    }
    lines.push(``)
  }

  return lines.join('\n')
}

const HTML_STYLES = `
    body { font-family: monospace; max-width: 900px; margin: 40px auto; padding: 0 20px; }
    table { border-collapse: collapse; width: 100%; margin-bottom: 24px; }
    th, td { border: 1px solid #ccc; padding: 8px 12px; text-align: left; }
    th { background: #f5f5f5; }
    .pass { background: #d4edda; }
    .fail { background: #f8d7da; }
    .error { background: #fff3cd; }
`.trim()

function buildMetricsTable(agg) {
  const rows = [
    ['pass_rate', pct(agg.pass_rate)],
    ['first_pass_quality_mean', pct(agg.first_pass_quality_mean)],
    ['quality_score_mean', pct(agg.quality_score_mean)],
    ['cost_mean', agg.cost_mean != null ? `$${agg.cost_mean.toFixed(2)}` : 'n/a'],
    ['p95_latency_ms', ms(agg.p95_latency_ms)],
    ['rescued_count', agg.rescued_count],
    ['exhausted_count', agg.exhausted_count],
  ]
  const bodyRows = rows.map(([k, v]) => `    <tr><td>${k}</td><td>${v}</td></tr>`).join('\n')
  return `  <table>\n    <tr><th>Metric</th><th>Value</th></tr>\n${bodyRows}\n  </table>`
}

function buildCasesTable(cases) {
  const header = '    <tr><th>Case ID</th><th>Verdict</th><th>first_pass_quality</th><th>quality_score</th><th>overall_judge</th><th>Duration</th></tr>'
  const bodyRows = cases.map((c) => {
    const m = c.metrics || {}
    const cls = c.verdict === 'pass' ? 'pass' : c.verdict === 'fail' ? 'fail' : 'error'
    return `    <tr class="${cls}"><td>${escapeHtml(c.caseId)}</td><td>${escapeHtml(c.verdict)}</td><td>${pct(m.first_pass_quality)}</td><td>${pct(m.quality_score)}</td><td>${fmtScore(m.overall_judge)}</td><td>${ms(m.total_duration_ms)}</td></tr>`
  }).join('\n')
  return `  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildJudgeTable(dims, judgeMap) {
  const header = '    <tr><th>Dimension</th><th>Mean Score</th></tr>'
  const bodyRows = dims.map((d) => `    <tr><td>${d}</td><td>${fmtScore(judgeMap[d])}</td></tr>`).join('\n')
  return `  <h2>Judge Scores by Dimension</h2>\n  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildSuiteTable(suites, suiteMap) {
  const header = '    <tr><th>Suite</th><th>Cases</th><th>Pass Rate</th></tr>'
  const bodyRows = suites.map((s) => {
    const { count, pass_rate } = suiteMap[s]
    return `    <tr><td>${escapeHtml(s)}</td><td>${count}</td><td>${pct(pass_rate)}</td></tr>`
  }).join('\n')
  return `  <h2>Suite Breakdown</h2>\n  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildHtml(report) {
  const { adapter, startedAt, endedAt, cases, aggregate: agg } = report
  const dims = Object.keys(agg.judge_mean_by_dimension || {})
  const judgeSection = dims.length > 0 ? `\n${buildJudgeTable(dims, agg.judge_mean_by_dimension)}` : ''
  const suites = Object.keys(agg.suite_breakdown || {})
  const suiteSection = suites.length > 0 ? `\n${buildSuiteTable(suites, agg.suite_breakdown)}` : ''
  const safeAdapter = escapeHtml(adapter)
  const safeStartedAt = escapeHtml(startedAt)
  const safeEndedAt = escapeHtml(endedAt)
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Eval Report — ${safeAdapter}</title>
  <style>
    ${HTML_STYLES}
  </style>
</head>
<body>
  <h1>Eval Report — ${safeAdapter}</h1>
  <p><strong>Started:</strong> ${safeStartedAt} &nbsp; <strong>Ended:</strong> ${safeEndedAt}</p>
  <h2>Top-line Metrics</h2>
${buildMetricsTable(agg)}
  <h2>Per-Case Results</h2>
${buildCasesTable(cases)}${judgeSection}${suiteSection}
</body>
</html>`
}

export async function writeReport(batchReport, { outDir }) {
  const jsonPath = join(outDir, 'eval_report.json')
  const mdPath = join(outDir, 'eval_report.md')
  const htmlPath = join(outDir, 'eval_report.html')

  await writeFile(jsonPath, JSON.stringify(batchReport, null, 2), 'utf8')
  await writeFile(mdPath, buildMarkdown(batchReport), 'utf8')
  await writeFile(htmlPath, buildHtml(batchReport), 'utf8')

  return { jsonPath, mdPath, htmlPath }
}
