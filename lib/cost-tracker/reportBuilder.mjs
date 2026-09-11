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

const ESTIMATED_OR_MIXED_SOURCES = new Set([
  'estimated',
  'mixed',
  'estimated_backfill',
  'estimated_chars_div_4',
  'estimated_fallback',
])

function runUsageExactnessLabel(runUsage) {
  const sources = [runUsage?.tokens_source, runUsage?.source]
  if (sources.some((source) => ESTIMATED_OR_MIXED_SOURCES.has(source))) return 'estimated/mixed'
  return 'exact'
}

function buildRunUsageLines(report) {
  if (!report.run_usage) return ['- Run-level token source: not reported', '']
  const exactness = runUsageExactnessLabel(report.run_usage)
  const scope = report.totals.tokens_covered_stages > 0
    ? `- Token scope: run-level totals are ${exactness} for the full run; per-stage coverage above reflects what is additionally attributed per stage`
    : `- Token scope: run-level only (${exactness} totals for the full run; per-stage attribution not recorded)`
  return [`- Run-level token source: ${report.run_usage.source}`, scope, '']
}

function formatStageDurationCell(stage) {
  if (stage.active_ms === undefined) return formatDuration(stage.duration_ms)
  return `span ${formatDuration(stage.duration_ms)} (active ${formatDuration(stage.active_ms)})`
}

function renderStageRow(stage) {
  const tokens = stage.tokens
  const cells = [
    stage.stage, stage.attempt, formatStageDurationCell(stage), formatStageTotal(tokens),
    tokens.input ?? '-', tokens.output ?? '-', tokens.cache_read ?? '-', tokens.cache_creation ?? '-',
    stage.tokens_source,
  ]
  return `| ${cells.map(escapeTableCell).join(' | ')} |`
}

function coverageLines(report) {
  const covered = report.totals.tokens_covered_stages
  const total = covered + report.totals.tokens_missing_stages
  const coverageLabel = report.run_usage
    ? `- Per-stage token coverage: ${covered} / ${total} stages (run totals reported separately)`
    : `- Token coverage: ${covered} / ${total} stages`
  // Real `--run-usage` aggregation keeps coverage on run_usage_capture, not run_usage.
  const coverageSource = report.run_usage_capture ?? report.run_usage
  const warning = buildRunUsageCoverageWarning(coverageSource)
  const complete = coverageSource && !warning ? buildRunUsageCoverageComplete(coverageSource) : null
  return [
    coverageLabel,
    ...(warning ? [warning, ''] : []),
    ...(complete ? [complete] : []),
  ]
}

export function renderReportMarkdown(report) {
  const lines = [
    `# Cost Report — ${report.run_id}`,
    '',
    `- Started: ${report.started_at || 'n/a'}`,
    `- Ended: ${report.ended_at || 'n/a'}`,
    `- Total duration: ${formatDuration(report.duration_ms)}`,
    ...coverageLines(report),
    ...buildRunUsageLines(report),
    '## Per-stage breakdown',
    '',
    '| Stage | Attempt | Duration | Total tokens | Input | Output | Cache read | Cache creation | Source |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...report.stages.map(renderStageRow),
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
