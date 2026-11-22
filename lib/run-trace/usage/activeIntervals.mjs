// AI active time from a Claude Code transcript — PURE (lines in, numbers out).
//
// Each user or assistant record with a timestamp ends one interval that began at the previous such
// record. The interval is active when it ends in an assistant line (model time: the model producing
// that response) or in a tool_result (tool time: from the tool_use to its result). It is waiting
// when it ends in a human prompt (a user record with no tool_result), in the result of a tool that
// waits on a person (AskUserQuestion, ExitPlanMode), or in a synthetic assistant line (no model ran:
// a resumed or interrupted turn), so time a person took is never counted. Other record kinds
// (system, progress, attachments) are skipped, so a tool span with progress lines in it stays one
// interval; parallel tool calls are never counted twice. A tool held at a permission prompt cannot
// be told apart from one running and counts as tool time.
// An interval is { ts, ms }: ts is its end (where it is bucketed, like a usage entry), ms its length.
// Only timestamps and numbers leave this module; message text is read in place, never returned.

const SYNTHETIC_MODEL = '<synthetic>'
const HUMAN_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode'])

function parseLine(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const partsOf = (record, type) => (Array.isArray(record?.message?.content)
  ? record.message.content.filter((part) => part?.type === type) : [])

// The ids of the tool calls that wait on a person.
const humanToolIds = (records) => new Set(records
  .filter((r) => r?.type === 'assistant')
  .flatMap((r) => partsOf(r, 'tool_use'))
  .filter((part) => HUMAN_TOOLS.has(part.name))
  .map((part) => part.id))

const userKind = (record, humanIds) => {
  const results = partsOf(record, 'tool_result')
  if (results.length === 0) return 'waiting'
  return results.some((part) => humanIds.has(part.tool_use_id)) ? 'waiting' : 'tool'
}

// 'model' | 'tool' | 'waiting', or null for a record that ends no interval.
function kindOf(record, humanIds) {
  if (record?.type === 'assistant') return record.message?.model === SYNTHETIC_MODEL ? 'waiting' : 'model'
  if (record?.type === 'user') return userKind(record, humanIds)
  return null
}

const markOf = (humanIds) => (record) => {
  const kind = kindOf(record, humanIds)
  const ms = typeof record?.timestamp === 'string' ? Date.parse(record.timestamp) : Number.NaN
  return kind && Number.isFinite(ms) ? { kind, ts: record.timestamp, ms } : null
}

// lines: one transcript's lines in file order → [{ ts, ms }] active intervals.
export function parseActiveIntervals(lines) {
  const records = lines.map(parseLine)
  const marks = records.map(markOf(humanToolIds(records))).filter(Boolean)
  return marks.slice(1)
    .map((mark, i) => ({ mark, gap: mark.ms - marks[i].ms }))
    .filter(({ mark, gap }) => mark.kind !== 'waiting' && gap > 0)
    .map(({ mark, gap }) => ({ ts: mark.ts, ms: gap }))
}

export const activeMsOf = (intervals) => intervals.reduce((sum, i) => sum + i.ms, 0)
