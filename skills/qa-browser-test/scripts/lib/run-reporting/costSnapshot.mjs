// Pure: project a QBT run cost snapshot from events + per-unit sidecars.
import { collectedUsageReport } from '../../../../../lib/cost-tracker/usageParsers.mjs'
import { aggregateEvents } from '../../../../../lib/cost-tracker/index.mjs'
import { summarizeOccupiedIntervals } from '../../../../../lib/cost-tracker/intervalUnion.mjs'
import { formatDuration, renderReportMarkdown } from '../../../../../lib/cost-tracker/reportBuilder.mjs'
import { waitRecordsFromEvents } from '../coverage-contract/schedulerWaitReason.mjs'

function firstTimestamp(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function finiteDuration(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

export function usageReportFromSidecar({ kind, unitId, usage }) {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return null
  const prefix = kind === 'object' ? 'object' : kind === 'standalone' ? 'standalone' : 'execution'
  const duration_ms = finiteDuration(usage.duration_ms)
  const timing_source = typeof usage.timing_source === 'string' && usage.timing_source
    ? usage.timing_source
    : undefined
  return collectedUsageReport({
    stage: `${prefix}::${unitId}`,
    attempt: 1,
    tokens: {
      input: Number(usage.input_tokens) || 0,
      output: Number(usage.output_tokens) || 0,
      cache_read: Number(usage.cache_read_tokens) || 0,
      cache_creation: Number(usage.cache_creation_tokens) || 0,
    },
    source: typeof usage.tokens_source === 'string' && usage.tokens_source
      ? usage.tokens_source
      : 'usage.json',
    duration_ms: duration_ms ?? undefined,
    timing_source,
  })
}

export function occupiedIntervalFromUnit({ usage = {}, meta = {} }) {
  const record = usage && typeof usage === 'object' ? usage : {}
  const extra = meta && typeof meta === 'object' ? meta : {}
  return {
    started_at: firstTimestamp(record.started_at, extra.started_at, extra.orchestrator_started_at),
    ended_at: firstTimestamp(
      record.completed_at, record.ended_at, extra.completed_at, extra.orchestrator_completed_at,
    ),
    duration_ms: finiteDuration(record.duration_ms),
    timing_source: firstTimestamp(record.timing_source, extra.timing_source),
  }
}

export function runUsageForAggregate(canonical) {
  if (!canonical || typeof canonical !== 'object') return null
  const totals = canonical.totals && typeof canonical.totals === 'object' ? canonical.totals : {}
  return {
    source: canonical.source || 'run_usage.json',
    tokens_source: totals.tokens_source || canonical.tokens_source,
    tokens: {
      input: Number(totals.input_tokens) || 0,
      output: Number(totals.output_tokens) || 0,
      cache_read: Number(totals.cache_read_tokens) || 0,
      cache_creation: Number(totals.cache_creation_tokens) || 0,
    },
  }
}

export function buildRunCostSnapshot({
  runId, events = [], usageReports = [], runUsage = null, intervals = [], notApplicableKeys,
}) {
  const report = aggregateEvents({ runId, events, usageReports, runUsage })
  return {
    ...report,
    occupied_intervals: {
      ...summarizeOccupiedIntervals(intervals, waitRecordsFromEvents(events)),
      measurement: 'occupied_interval_union',
      interpretation: 'orchestrator_envelope',
    },
    ...(Array.isArray(notApplicableKeys) ? { not_applicable_keys: notApplicableKeys } : {}),
  }
}

function renderOccupiedSection(occupied) {
  if (!occupied) return ''
  const gapRange = occupied.largest_gap_started_at && occupied.largest_gap_ended_at
    ? ` (${occupied.largest_gap_started_at} to ${occupied.largest_gap_ended_at})`
    : ''
  const gapReason = occupied.largest_gap_reason ? ` — ${occupied.largest_gap_reason}` : ''
  return [
    '',
    '## Occupied intervals (orchestrator envelope)',
    '',
    'Occupied-interval union of recorded unit envelopes — not billed browser time.',
    `- Recorded span sum: ${formatDuration(occupied.recorded_span_sum_ms)}`,
    `- Occupied-interval union: ${formatDuration(occupied.occupied_interval_union_ms)}`,
    `- Largest unexplained gap: ${formatDuration(occupied.largest_gap_ms)}${gapRange}${gapReason}`,
    '',
  ].join('\n')
}

export function renderRunCostSnapshotMarkdown(report) {
  return `${renderReportMarkdown(report)}${renderOccupiedSection(report.occupied_intervals)}`
}
