import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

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
  lines.push(`| p95_latency_ms | ${ms(agg.p95_latency_ms)} |`)
  lines.push(`| rescued_count | ${agg.rescued_count} |`)
  lines.push(`| exhausted_count | ${agg.exhausted_count} |`)
  lines.push(``)

  lines.push(`## Per-Case Results`)
  lines.push(``)
  lines.push(`| Case ID | Verdict | first_pass_quality | quality_score | Duration |`)
  lines.push(`|---------|---------|-------------------|---------------|----------|`)
  for (const c of cases) {
    const m = c.metrics || {}
    lines.push(
      `| ${c.caseId} | ${c.verdict} | ${pct(m.first_pass_quality)} | ${pct(m.quality_score)} | ${ms(m.total_duration_ms)} |`,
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
      lines.push(`| ${dim} | ${fmtScore(agg.judge_mean_by_dimension[dim])} |`)
    }
    lines.push(``)
  }

  return lines.join('\n')
}

export async function writeReport(batchReport, { outDir }) {
  const jsonPath = join(outDir, 'eval_report.json')
  const mdPath = join(outDir, 'eval_report.md')

  await writeFile(jsonPath, JSON.stringify(batchReport, null, 2), 'utf8')
  await writeFile(mdPath, buildMarkdown(batchReport), 'utf8')

  return { jsonPath, mdPath }
}
