// Does a Claude cost-state cover the whole session? (SPEC-verify-areview-cost §4.8, coordinator rule
// 2026-11-22). Pure. Claude Code writes cost-state per process: a resumed session's record counts
// only the process that began at its startTime (epoch ms, or an ISO string). The session's usage
// began at its first assistant line. A start more than SLACK_MS after that line means the reported
// total is partial. Only the two times leave this module, as ISO-8601 UTC; no message text.

const SLACK_MS = 2 * 60_000
const ASSISTANT = '"type":"assistant"'

const parse = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const msOf = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : Number.NaN
  return typeof v === 'string' ? Date.parse(v) : Number.NaN
}

const firstUsageMs = (lines) => {
  const record = (lines ?? []).filter((l) => typeof l === 'string' && l.includes(ASSISTANT)).map(parse).find((r) => r?.type === 'assistant')
  return msOf(record?.timestamp)
}

// → { reportedPartial: true, reportedFrom, firstUsageAt } or null.
export const partialReport = (lines, record) => {
  const from = msOf(record?.startTime)
  const first = firstUsageMs(lines)
  if (!Number.isFinite(from) || !Number.isFinite(first) || from <= first + SLACK_MS) return null
  return { reportedPartial: true, reportedFrom: new Date(from).toISOString(), firstUsageAt: new Date(first).toISOString() }
}
