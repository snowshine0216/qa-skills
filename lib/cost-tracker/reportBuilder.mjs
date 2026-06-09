// Pure: render a cost_report object as a human-readable markdown document.

export function formatDuration(ms) {
  if (ms == null || ms < 0) return 'n/a'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s - m * 60
  if (m < 60) return `${m}m ${rem}s`
  const h = Math.floor(m / 60)
  const mm = m - h * 60
  return `${h}h ${mm}m ${rem}s`
}

function formatStageTotal(tokens) {
  if (typeof tokens.total_tokens === 'number') return tokens.total_tokens
  return (tokens.input || 0) + (tokens.output || 0) + (tokens.cache_read || 0) + (tokens.cache_creation || 0)
}

function escapeTableCell(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('|', '\\|')
}

export function renderReportMarkdown(report) {
  const coverageLabel = report.run_usage
    ? `- Per-stage token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages (run totals reported separately)`
    : `- Token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages`
  const runUsageLines = report.run_usage
    ? [
        `- Run-level token source: ${report.run_usage.source}`,
        '- Token scope: run-level only (exact totals for the full run; per-stage attribution not recorded)',
        '',
      ]
    : [
        '- Run-level token source: not reported',
        '',
      ]

  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    coverageLabel,
    ...runUsageLines,
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Total tokens | Input | Output | Cache read | Cache creation | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map((stage) => {
      const tokens = stage.tokens
      const durationCell = (stage.stage === 'object_creation' && stage.active_ms !== undefined)
        ? `span ${formatDuration(stage.duration_ms)} (active ${formatDuration(stage.active_ms)})`
        : formatDuration(stage.duration_ms)
      return `| ${escapeTableCell(stage.stage)} | ${escapeTableCell(stage.attempt)} | ${escapeTableCell(durationCell)} | ${escapeTableCell(formatStageTotal(tokens))} | ${escapeTableCell(tokens.input ?? '-')} | ${escapeTableCell(tokens.output ?? '-')} | ${escapeTableCell(tokens.cache_read ?? '-')} | ${escapeTableCell(tokens.cache_creation ?? '-')} | ${escapeTableCell(stage.tokens_source)} |`
    }),
    '',
    '## Totals',
    '',
    `- Total tokens: ${report.totals.total_tokens}`,
    `- Total input tokens: ${report.totals.input_tokens}`,
    `- Total output tokens: ${report.totals.output_tokens}`,
    `- Total cache-read tokens: ${report.totals.cache_read_tokens}`,
    `- Total cache-creation tokens: ${report.totals.cache_creation_tokens}`,
    '',
  ]
  return lines.join('\n')
}
