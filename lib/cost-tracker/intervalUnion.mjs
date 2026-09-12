// Pure: recorded-span sum, occupied-interval union, and largest unexplained gap.
// Occupied union is an orchestrator-envelope measurement, not browser-active time.

function toMs(value) {
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}

function intervalBounds(interval) {
  const start = toMs(interval.started_at)
  const end = toMs(interval.ended_at)
  if (start == null || end == null || end < start) return null
  return {
    start,
    end,
    started_at: interval.started_at,
    ended_at: interval.ended_at,
  }
}

function recordedSpanMs(interval) {
  if (typeof interval.duration_ms === 'number' && Number.isFinite(interval.duration_ms) && interval.duration_ms >= 0) {
    return interval.duration_ms
  }
  const bounds = intervalBounds(interval)
  return bounds ? bounds.end - bounds.start : 0
}

function mergeOccupied(boundsList) {
  const sorted = [...boundsList].sort((a, b) => a.start - b.start || a.end - b.end)
  const merged = []
  for (const bounds of sorted) {
    const last = merged[merged.length - 1]
    if (!last || bounds.start > last.end) {
      merged.push({ ...bounds })
    } else if (bounds.end > last.end) {
      merged[merged.length - 1] = { ...last, end: bounds.end, ended_at: bounds.ended_at }
    }
  }
  return merged
}

function largestOccupiedGap(occupied) {
  let largest_gap_ms = 0
  let largest_gap_started_at = null
  let largest_gap_ended_at = null
  for (let i = 1; i < occupied.length; i += 1) {
    const gap = occupied[i].start - occupied[i - 1].end
    if (gap <= largest_gap_ms) continue
    largest_gap_ms = gap
    largest_gap_started_at = occupied[i - 1].ended_at
    largest_gap_ended_at = occupied[i].started_at
  }
  return { largest_gap_ms, largest_gap_started_at, largest_gap_ended_at }
}

function waitAbutsLargestGap(record, gap) {
  if (record?.reason !== 'parent_idle_after_spawn') return false
  const at = toMs(record.at)
  const start = toMs(gap.largest_gap_started_at)
  const end = toMs(gap.largest_gap_ended_at)
  if (at == null || end == null) return false
  if (at === end) return true
  return start != null && at >= start && at <= end
}

function largestGapReason(gap, waitRecords) {
  const match = (Array.isArray(waitRecords) ? waitRecords : []).find((record) => waitAbutsLargestGap(record, gap))
  return match ? { largest_gap_reason: match.reason } : {}
}

export function summarizeOccupiedIntervals(intervals = [], waitRecords = []) {
  const list = Array.isArray(intervals) ? intervals : []
  const recorded_span_sum_ms = list.reduce((sum, interval) => sum + recordedSpanMs(interval), 0)
  const occupied = mergeOccupied(list.map(intervalBounds).filter(Boolean))
  const occupied_interval_union_ms = occupied.reduce((sum, bounds) => sum + (bounds.end - bounds.start), 0)
  const gap = largestOccupiedGap(occupied)
  return {
    recorded_span_sum_ms,
    occupied_interval_union_ms,
    ...gap,
    ...largestGapReason(gap, waitRecords),
  }
}
