// Does a Claude cost-state cover the whole session? (SPEC-verify-areview-cost §4.8, coordinator rule
// 2026-11-22). Pure. Claude Code writes cost-state per process: a resumed session's record counts
// only the process that began at its startTime (epoch ms, or an ISO string). The session's usage
// began at its first assistant line. A start more than SLACK_MS after that line means the reported
// total is partial. A total that drops at a later startTime is a new process (the first one ended
// cleanly, D9): partial whatever the slack. Only the two times leave this module, as ISO-8601 UTC;
// no message text.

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

const flag = (from, first) => ({ reportedPartial: true, reportedFrom: new Date(from).toISOString(), firstUsageAt: new Date(first).toISOString() })

// → { reportedPartial: true, reportedFrom, firstUsageAt } or null.
export const partialReport = (lines, record) => {
  const from = msOf(record?.startTime)
  const first = firstUsageMs(lines)
  if (!Number.isFinite(from) || !Number.isFinite(first) || from <= first + SLACK_MS) return null
  return flag(from, first)
}

// Does `next` come from a process that started after `prev`'s? Unknown starts never do.
export const isNewProcess = (prev, next) => msOf(next?.startTime) > msOf(prev?.startTime)

const restarted = (records) => records.some((r, i) => i > 0 && isNewProcess(records[i - 1], r) && r.totalCostUSD < records[i - 1].totalCostUSD)

// The last record's report over nonzero cost-state records already checked for monotonic-or-new-process.
// Without an assistant line, the first record's start stands for the first usage.
export const processReport = (lines, records) => {
  const last = records.at(-1)
  const own = partialReport(lines, last)
  if (own || !restarted(records)) return own
  const first = firstUsageMs(lines)
  return flag(msOf(last.startTime), Number.isFinite(first) ? first : msOf(records[0].startTime))
}
