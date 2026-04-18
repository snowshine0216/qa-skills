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

export function renderReportMarkdown(report) {
  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    `- Token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages`,
    '',
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Total tokens | Input | Output | Cache read | Cache creation | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map(s => {
      const t = s.tokens
      const total = typeof t.total_tokens === 'number'
        ? t.total_tokens
        : (t.input || 0) + (t.output || 0) + (t.cache_read || 0) + (t.cache_creation || 0)
      return `| ${s.stage} | ${s.attempt} | ${formatDuration(s.duration_ms)} | ${total} | ${t.input ?? '-'} | ${t.output ?? '-'} | ${t.cache_read ?? '-'} | ${t.cache_creation ?? '-'} | ${s.tokens_source} |`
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
