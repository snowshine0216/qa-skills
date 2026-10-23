// Operation input contracts. Invalid identity or time fails before any read or write.
const isInstant = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
const isText = value => typeof value === 'string' && value.trim() !== ''

// Date.parse rolls 2027-02-30 into March and T24:00 into the next day; a real date and
// hour read back as written (T11-05 QA F1, G2-F2).
function isCalendarInstant(value) {
  if (!isInstant(value)) return false
  const [, year, month, day, hour] = (/^(\d{4})-(\d\d)-(\d\d)T(\d\d)/.exec(value) ?? []).map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day && hour <= 23
}

export function assertCollectRequest(input) {
  if (!isInstant(input?.now) || !isInstant(input.periodStart) || !isText(input.actor) || !isText(input.principal)) {
    throw new Error('INVALID_REQUEST')
  }
  if (input.overlapCursor !== undefined && input.overlapCursor !== null && !isInstant(input.overlapCursor)) {
    throw new Error('INVALID_REQUEST')
  }
}

export function assertStatusRequest(input) {
  if (!isCalendarInstant(input?.asOf)) throw new Error('INVALID_REQUEST')
}

// Only the weekly report exists so far (T11-07 adds month, T11-09 quarter); the cutoff cannot be in the future.
export function assertReportRequest(input, { period, asOf }) {
  if (period !== 'week' || !isCalendarInstant(asOf) || !isInstant(input?.now) || !isText(input.actor) || !Array.isArray(input.sources) ||
    Date.parse(asOf) > Date.parse(input.now)) throw new Error('INVALID_REQUEST')
}

// T13-02 (amendments R6, R7). Only the request's own shape is checked here; the reviewer and sourceRef policy is the
// confirm module's, and each answer's item is resolved against its stored batch.
export function assertConfirmBatchRequest(input) {
  if (!hasOnlyKeys(input, ['now', 'actor']) || !isInstant(input.now) || !isText(input.actor)) throw new Error('INVALID_REQUEST')
}

const CONFIRM_KEYS = ['now', 'actor', 'reviewer', 'sourceRef', 'answers', 'okAll']
const BATCH_ID = /^\d{4}-\d\d-\d\d-[1-9]\d*$/
const ITEM_NO = /^[PRD][1-9]\d*$/
// Counts and LOC are whole numbers up to a sane cap, so no unsafe or absurd integer is ever saved (review N1).
const MAX_COUNT = 10_000_000
const isCount = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_COUNT
// `unknown` is a well-formed kind; confirm refuses that item with KIND_REQUIRED (R7).
const isFlag = value => typeof value === 'boolean'
const PR_VALUE_RULES = { kind: value => ['ai-fix', 'new-automation', 'other', 'unknown'].includes(value), humanAssisted: isFlag,
  tcsFixedCount: isCount, tcsNotFixedCount: isCount, loc: isCount }
// T13-03 (amendment R10): an R item (AI close) takes only `aiClose`.
// R12: `okAll: true` marks a request the Reporter built from the owner's `ok all`.
const isOptionalFlag = value => value === undefined || isFlag(value)
const AI_CLOSE_VALUE_RULES = { aiClose: isFlag }
const AI_LABEL_VALUE_RULES = { labels: value => Array.isArray(value) && value.every(label => typeof label === 'string') }
const valueRulesOf = itemNo => ({ P: PR_VALUE_RULES, R: AI_CLOSE_VALUE_RULES, D: AI_LABEL_VALUE_RULES }[itemNo[0]])

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const hasOnlyKeys = (value, keys) => isPlainObject(value) && Object.keys(value).every(key => keys.includes(key))
const isValues = (values, rules) => hasOnlyKeys(values, Object.keys(rules)) &&
  Object.entries(values).every(([key, value]) => rules[key](value))
const isAnswer = answer => hasOnlyKeys(answer, ['batchId', 'itemNo', 'values']) && BATCH_ID.test(answer.batchId ?? '') &&
  typeof answer.itemNo === 'string' && ITEM_NO.test(answer.itemNo) && isValues(answer.values, valueRulesOf(answer.itemNo))

export function assertConfirmRequest(input) {
  if (!hasOnlyKeys(input, CONFIRM_KEYS) || !isInstant(input.now) || !isText(input.actor) || !Array.isArray(input.answers) ||
    input.answers.length === 0 || !input.answers.every(isAnswer) || !isOptionalFlag(input.okAll)) throw new Error('INVALID_REQUEST')
  const items = input.answers.map(({ batchId, itemNo }) => `${batchId} ${itemNo}`)
  if (new Set(items).size !== items.length) throw new Error('INVALID_REQUEST')
}

export function assertBackfillRequest(input) {
  if (!isInstant(input?.now) || !isText(input.actor) || !Array.isArray(input.records)) throw new Error('INVALID_REQUEST')
}
