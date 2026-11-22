// Claude Code session log → one usage reading (SPEC-stage-2-receipts §4.2). Pure.
// Only `cost-state` records are parsed; every other line is dropped unread. The reading holds
// numbers, model ids, the session id and fixed strings — never message text. Active time is
// totalAPIDuration + totalToolDuration of the same record (SPEC-by-function §4). A modelUsage key
// that is not a plain model id becomes null and adds the warning MODEL_ID_INVALID.
// A resumed session's cost-state covers only its last process: partialReport.mjs flags a reported
// reading whose process began after the session's first assistant line (numbers unchanged). A total
// that drops at a later startTime is the next process, not a rewrite: partial too, then priced (D9).
import { isNewProcess, processReport } from './partialReport.mjs'
import { MODEL_ID_INVALID, isModelId } from './values.mjs'

const MARKER = '"type":"cost-state"'
const TOKEN_FIELDS = Object.freeze({
  input: 'inputTokens', output: 'outputTokens', cacheRead: 'cacheReadInputTokens', cacheCreation: 'cacheCreationInputTokens',
})

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isPositive = (v) => isNum(v) && v > 0

const parseLine = (line) => {
  try {
    const record = JSON.parse(line)
    return record?.type === 'cost-state' ? { record } : { ignored: true }
  } catch {
    return { bad: true }
  }
}

// Nonzero cost-state records in file order, plus the count of unparseable cost-state lines.
const scan = (lines) => {
  const parsed = (lines ?? []).filter((l) => typeof l === 'string' && l.includes(MARKER)).map(parseLine)
  return {
    records: parsed.filter((p) => p.record && isPositive(p.record.totalCostUSD)).map((p) => p.record),
    skipped: parsed.filter((p) => p.bad).length,
  }
}

const isMonotonic = (records) => records.every((r, i) => i === 0 || r.totalCostUSD >= records[i - 1].totalCostUSD || isNewProcess(records[i - 1], r))

const usageEntries = (record) => {
  const usage = record.modelUsage
  return usage && typeof usage === 'object' ? Object.entries(usage) : []
}

const sumField = (entries, field) => {
  if (entries.length === 0) return null
  const values = entries.map(([, u]) => u?.[field])
  return values.every(isNum) ? values.reduce((a, b) => a + b, 0) : null
}

const tokensOf = (entries) =>
  Object.fromEntries(Object.entries(TOKEN_FIELDS).map(([key, field]) => [key, sumField(entries, field)]))

const idKey = (id) => id ?? ''
const byCostThenId = (a, b) => (b.costUsd ?? -Infinity) - (a.costUsd ?? -Infinity) || (idKey(a.id) < idKey(b.id) ? -1 : idKey(a.id) > idKey(b.id) ? 1 : 0)

const modelsOf = (entries, keepCost) => entries
  .map(([id, u]) => ({ id: isModelId(id) ? id : null, costUsd: isNum(u?.costUSD) ? u.costUSD : null, outputTokens: isNum(u?.outputTokens) ? u.outputTokens : null }))
  .sort(byCostThenId)
  .map((m) => (keepCost ? m : { ...m, costUsd: null }))

const notCovered = (costSkipReason) => ({
  status: 'not-covered', costUsd: null, costSource: null, costSkipReason, tokens: null, models: [], primaryModel: null, warnings: [],
  activeMs: null, timeSkipReason: costSkipReason,
})

// AI active time (SPEC-by-function §4): API time plus tool time of the same record as the cost.
// Wall time (totalDuration) is never used: it includes waiting on a person.
const isDuration = (v) => isNum(v) && v >= 0
const timeOf = (record) => (isDuration(record.totalAPIDuration) && isDuration(record.totalToolDuration)
  ? { activeMs: record.totalAPIDuration + record.totalToolDuration, timeSkipReason: null }
  : { activeMs: null, timeSkipReason: 'TIME_FIELD_MISSING' })

const warningsOf = (entries) => (entries.every(([id]) => isModelId(id)) ? [] : [MODEL_ID_INVALID])

const fromRecord = (record) => {
  const entries = usageEntries(record)
  const unknown = record.hasUnknownModelCost === true
  const models = modelsOf(entries, !unknown)
  const usage = { tokens: tokensOf(entries), models, primaryModel: models[0]?.id ?? null, warnings: warningsOf(entries), ...timeOf(record) }
  if (unknown) return { status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'UNKNOWN_MODEL_COST', ...usage }
  return { status: 'reported', costUsd: record.totalCostUSD, costSource: 'reported', costSkipReason: null, ...usage }
}

const verdictOf = (records) => {
  if (records.length === 0) return notCovered('NO_USAGE')
  if (!isMonotonic(records)) return notCovered('COST_NOT_MONOTONIC')
  return fromRecord(records.at(-1))
}

// A transcript the reader refused to open (claudeFiles.mjs: TRANSCRIPT_SYMLINK) → not covered, with that code.
export const refusedClaudeUsage = ({ sessionId, reason, readAt }) => ({ runtime: 'claude', sessionId, ...notCovered(reason), records: 0, skipped: 0, readAt })

export const readClaudeUsage = ({ sessionId, lines, readAt }) => {
  const { records, skipped } = scan(lines)
  const verdict = verdictOf(records)
  const partial = verdict.status === 'reported' ? processReport(lines, records) : null
  return { runtime: 'claude', sessionId, ...verdict, records: records.length, skipped, readAt, ...(partial ?? {}) }
}
