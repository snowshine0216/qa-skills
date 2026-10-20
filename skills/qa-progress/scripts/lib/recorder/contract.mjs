// Recorder ingress contract (spec R05/R06, amended by R-T11-01). Originating owners
// emit facts as they happen; nothing here infers an attempt, outcome or contribution.
export const OWNERS = ['qa-wdio-fix-jobs']
export const SUBSTANTIVE_ACTIVITIES = ['diagnosis', 'solution', 'how-to', 'expected-behavior', 'correction']
const ACTIVITIES = [...SUBSTANTIVE_ACTIVITIES, 'assignment', 'problem-description', 'approval', 'implementation']
export const isText = value => typeof value === 'string' && value.trim() !== ''
const isInstant = value => isText(value) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
const isAttempt = value => Number.isInteger(value) && value > 0
const oneOf = values => value => values.includes(value)
const isCount = value => Number.isInteger(value) && value >= 0
const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const FALSE_FIX_FINDINGS = ['weakened-assertion', 'original-obligation-failure', 'attributable-regression']
const FINDINGS = [...FALSE_FIX_FINDINGS, 'suspicion', 'unrelated-red', 'unverified-rejection']
// `turns` holds modelCalls; `user-turns` holds turnCount and is never turns (C1).
export const USAGE_CATEGORIES = ['input-tokens', 'output-tokens', 'cache-tokens', 'reasoning-tokens', 'turns', 'user-turns',
  'tool-calls', 'tool-call-errors', 'wall-time-seconds', 'agent-minutes', 'human-minutes', 'cost-usd']
export const RERUNS_PER_BATCH = 3
// ADR-0039 §5 diff-scanner flags, in reporting order.
export const SAFETY_FLAGS = ['assertion_removed', 'assertion_loosened', 'wait_or_sleep_added', 'retry_added', 'test_skipped',
  'timeout_increased', 'product_code_touched']
// ADR-0039 §2 human verdict, from eval/review-checklist.md. `review-fix` is the only writer (G1).
export const HUMAN_REVIEW = 'human-review'
export const VERDICTS = ['accepted', 'edited', 'rejected']
export const ROOT_CAUSES = ['locator', 'timing', 'test_data', 'product_bug', 'env', 'script_logic', 'unknown']
export const FIX_QUALITIES = ['same_as_i_would', 'valid_alternative', 'hacky', 'wrong']
export const PRODUCT_BUG_RULE = 'product-bug-test-change'
// Q3: the fix agent times the card shown → answer; reports label the figure by this source.
export const REVIEW_SECONDS_SOURCE = 'agent-measured'
const REVIEW_NOTE_LIMIT = 200
const ERROR_TYPES = ['locator', 'timeout', 'assertion', 'data', 'env', 'crash', 'other']
const ERROR_EXCERPT_LIMIT = 500
const isAllocation = value => isPlain(value) && (isText(value.task) ||
  (isText(value.sharedBucket) && Array.isArray(value.tasks) && value.tasks.length > 0 && value.tasks.every(isText)))
const isPrice = value => isPlain(value) && Number.isFinite(value.rate) && value.rate >= 0 && isText(value.currency) &&
  isText(value.priceTableVersion)
const isConfiguration = value => isPlain(value) && Array.isArray(value.tests) && value.tests.length > 0 && value.tests.every(isText)
const isRunResult = value => isPlain(value) && ['pass', 'fail'].includes(value.result) && isCount(value.retries) &&
  isCount(value.visibleFailures)
const isRerunBatch = value => Array.isArray(value) && value.length === RERUNS_PER_BATCH && value.every(isRunResult)
const isExcerpt = value => isText(value) && value.length <= ERROR_EXCERPT_LIMIT
const isReviewRevision = value => Number.isInteger(value) && value > 0
const isNote = value => isText(value) && value.length <= REVIEW_NOTE_LIMIT
const isTestList = value => Array.isArray(value) && value.length > 0 && value.every(isText)
// A scan names its distinct flags, or 'none' explicitly: an empty list could be a forgotten scan.
const isFlagList = value => value === 'none' || (Array.isArray(value) && value.length > 0 &&
  value.every(oneOf(SAFETY_FLAGS)) && new Set(value).size === value.length)
// A WDIO job failure must name the failed test(s) the rerun batch has to cover (N7),
// and a failedTcs list, when present, must be valid whatever failedTc says (M4).
// A present failedTc is text, or a legacy null that names no test (L1).
const namesFailedTests = value => isText(value.failedTc) || isTestList(value.failedTcs)
const hasValidFailedTc = value => value.failedTc === undefined || value.failedTc === null || typeof value.failedTc === 'string'
const isObligation = value => isText(value?.kind) && (value.failedTcs === undefined || isTestList(value.failedTcs)) &&
  hasValidFailedTc(value) && (value.kind !== 'wdio-job-failure' || namesFailedTests(value))

const KIND_FIELDS = {
  'task-start': { obligation: isObligation },
  session: { sessionId: isText, parentSessionId: value => value === null || isText(value),
    relation: oneOf(['root', 'child', 'resume', 'handoff']), historyComplete: value => typeof value === 'boolean' },
  'attempt-start': { attempt: isAttempt, cause: oneOf(['initial', 'evaluation-feedback']), sessionId: isText },
  resume: { attempt: isAttempt, sessionId: isText },
  commit: { attempt: isAttempt, revision: isText },
  'ci-rerun': { attempt: isAttempt },
  checkpoint: { attempt: isAttempt, name: isText },
  candidate: { attempt: isAttempt, candidateRevision: isText },
  interruption: { attempt: isAttempt, reason: isText },
  'task-end': { disposition: oneOf(['candidate-produced', 'no-code', 'no-pr', 'failed', 'abandoned']) },
  contribution: { attempt: isAttempt, sessionId: isText, activity: oneOf(ACTIVITIES), contributor: oneOf(['human', 'ai', 'joint', 'unknown']),
    summary: isText, evidenceRef: isText },
  'pr-link': { repository: isText, number: Number.isInteger, relation: oneOf(['delivers', 'replacement', 'backport']) },
  'rerun-batch': { candidateRevision: isText, configuration: isConfiguration, runs: isRerunBatch,
    siblingResult: oneOf(['pass', 'fail']), receiptRef: isText },
  'local-execution': { attempt: isAttempt, candidateRevision: isText, configuration: isConfiguration, result: oneOf(['pass', 'fail']),
    retries: isCount, visibleFailures: isCount, receiptRef: isText },
  'premerge-evidence': { candidateRevision: isText, result: oneOf(['pass', 'fail']), association: oneOf(['candidate-associated', 'status-only']),
    scope: oneOf(['complete', 'material-gap']), receiptRef: isText },
  'safety-scan': { candidateRevision: isText, flags: isFlagList, scannerVersion: isText, patchDigest: isText },
  'semantic-exception': { candidateRevision: isText, state: oneOf(['resolved', 'unresolved']), reviewRef: isText },
  blocked: { reason: isText },
  'false-fix-review': { finding: oneOf(FINDINGS), reviewed: value => typeof value === 'boolean', reviewRef: isText },
  [HUMAN_REVIEW]: { candidateRevision: isText, revision: isReviewRevision,
    expectedRevision: value => value === null || isReviewRevision(value), reviewer: isText, verdict: oneOf(VERDICTS),
    rootCause: oneOf(ROOT_CAUSES), fixQuality: oneOf(FIX_QUALITIES), reviewSeconds: value => Number.isFinite(value) && value > 0,
    reviewSecondsSource: oneOf([REVIEW_SECONDS_SOURCE]), sourceRef: isText, note: isNote, fixQualityRule: oneOf([PRODUCT_BUG_RULE]),
    answeredFixQuality: oneOf(FIX_QUALITIES) },
  usage: { meterId: isText, usageId: isText, allocation: isAllocation, category: oneOf(USAGE_CATEGORIES),
    amount: value => Number.isFinite(value) && value >= 0, status: oneOf(['reported', 'estimated', 'unavailable']),
    cumulative: value => typeof value === 'boolean', unit: isText, price: isPrice },
}
// Optional roadmap fields (ADR-0039/0040): absent means "not recorded", never a default.
const ROADMAP_FIELDS = {
  'task-start': { specFile: isText, errorType: oneOf(ERROR_TYPES), errorExcerpt: isExcerpt, automationCommit: isText,
    productBuild: isText, jenkinsBuildUrl: isText },
  'attempt-start': { model: isText, effort: isText },
  candidate: { filesTouched: isCount, linesAdded: isCount, linesRemoved: isCount, patchDigest: isText },
}
// C1/R2 G2: cost is the USD the runtime reported for its model, never priced from tokens.
// R8 D4: turns (modelCalls) and user-turns (turnCount) are whole counts.
const CATEGORY_FIELDS = {
  'cost-usd': { status: oneOf(['reported']), unit: oneOf(['USD']), costSource: oneOf(['reported']), costModel: isText },
  turns: { amount: isCount },
  'user-turns': { amount: isCount },
}
// T11-05b ruling L1: an incomplete re-read of a session is a valueless cumulative marker
// (no amount, status, unit, price or cost fields), so no stale or partial figure is stored.
const INCOMPLETE_USAGE_FIELDS = { meterId: isText, usageId: isText, allocation: isAllocation, category: oneOf(USAGE_CATEGORIES),
  cumulative: value => value === true, incomplete: value => value === true }
const isIncompleteUsage = event => event.kind === 'usage' && Object.hasOwn(event, 'incomplete')
const OPTIONAL = { 'attempt-start': ['sessionId'], resume: ['sessionId'], usage: ['price'], [HUMAN_REVIEW]: ['note', 'fixQualityRule', 'answeredFixQuality'] }
const ENVELOPE = ['now', 'actor', 'owner', 'taskKey', 'eventId', 'kind', 'eventTime']

// Only usage has a `category` field, so any other kind naming one is refused as unknown.
function fieldsOf(event) {
  if (isIncompleteUsage(event)) return INCOMPLETE_USAGE_FIELDS
  return { ...KIND_FIELDS[event.kind], ...ROADMAP_FIELDS[event.kind], ...CATEGORY_FIELDS[event.category] }
}
const optionalOf = event => (isIncompleteUsage(event) ? []
  : [...(OPTIONAL[event.kind] ?? []), ...Object.keys(ROADMAP_FIELDS[event.kind] ?? {})])

function hasValidEnvelope(event) {
  return Object.hasOwn(KIND_FIELDS, event?.kind) && OWNERS.includes(event.owner) &&
    [event.actor, event.taskKey, event.eventId].every(isText) && isInstant(event.now) &&
    (event.eventTime === undefined || isInstant(event.eventTime))
}

function hasValidFields(event) {
  const fields = fieldsOf(event)
  const optional = optionalOf(event)
  const unknown = Object.keys(event).filter(key => !ENVELOPE.includes(key) && !Object.hasOwn(fields, key))
  const invalid = Object.entries(fields).filter(([key, valid]) => !(optional.includes(key) && event[key] === undefined) &&
    !valid(event[key]))
  return unknown.length === 0 && invalid.length === 0
}

export function assertRecorderEvent(event) {
  if (!hasValidEnvelope(event) || !hasValidFields(event)) throw new Error('INVALID_REQUEST')
  return event
}
