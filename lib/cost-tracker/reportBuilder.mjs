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

function buildRunUsageCoverageWarning(runUsage) {
  if (!runUsage) return null
  const { coverage_status, captured_keys, missing_keys } = runUsage
  if (!coverage_status || coverage_status === 'complete') return null
  const captured = Array.isArray(captured_keys) ? captured_keys.length : 0
  const missing = Array.isArray(missing_keys) ? missing_keys.length : 0
  if (missing === 0) return null
  const expected = captured + missing
  return `⚠️ Usage coverage: ${captured}/${expected} keys captured (${missing} missing) — token totals are a LOWER BOUND.`
}

function buildRunUsageCoverageComplete(runUsage) {
  // Only the canonical run-usage shape carries coverage_status; legacy shapes have no key-level coverage.
  if (!runUsage || runUsage.coverage_status !== 'complete') return null
  const captured = Array.isArray(runUsage.captured_keys) ? runUsage.captured_keys.length : 0
  const missing = Array.isArray(runUsage.missing_keys) ? runUsage.missing_keys.length : 0
  const expected = captured + missing
  return `- Usage coverage: complete (${captured}/${expected} keys captured)`
}

export function renderReportMarkdown(report) {
  const coverageLabel = report.run_usage
    ? `- Per-stage token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages (run totals reported separately)`
    : `- Token coverage: ${report.totals.tokens_covered_stages} / ${report.totals.tokens_covered_stages + report.totals.tokens_missing_stages} stages`

  // Key-level coverage lives on run_usage_capture in the real pipeline (`aggregate
  // --run-usage run_usage.json`): collectRunUsage strips report.run_usage to
  // {source,tokens}/null, while the canonical capture (coverage_status/captured_keys/
  // missing_keys) is attached as run_usage_capture. Prefer it; fall back to run_usage.
  const coverageSource = report.run_usage_capture ?? report.run_usage

  const runUsageCoverageWarning = buildRunUsageCoverageWarning(coverageSource)

  const runUsageCoverageStatus = coverageSource && !runUsageCoverageWarning
    ? buildRunUsageCoverageComplete(coverageSource)
    : null

  const runUsageLines = report.run_usage
    ? [
        `- Run-level token source: ${report.run_usage.source}`,
        report.totals.tokens_covered_stages > 0
          ? '- Token scope: run-level totals are exact for the full run; per-stage coverage above reflects what is additionally attributed per stage'
          : '- Token scope: run-level only (exact totals for the full run; per-stage attribution not recorded)',
        '',
      ]
    : [
        '- Run-level token source: not reported',
        '',
      ]

  const coverageWarningLines = runUsageCoverageWarning ? [runUsageCoverageWarning, ''] : []
  const coverageCompleteLines = runUsageCoverageStatus ? [runUsageCoverageStatus] : []

  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    coverageLabel,
    ...coverageWarningLines,
    ...coverageCompleteLines,
    ...runUsageLines,
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Total tokens | Input | Output | Cache read | Cache creation | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map((stage) => {
      const tokens = stage.tokens
      // Phase 4c (B2 / item 3): generalized beyond object_creation — any stage
      // aggregateEvents attached active_ms to (object_creation's per-object pairing,
      // or another single-spawn stage's spawn/agent_complete pairing) renders the
      // span-vs-active distinction; a stage with only a wall-clock span does not.
      const durationCell = stage.active_ms !== undefined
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
