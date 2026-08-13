import { canonicalJson } from '../canonical-json.mjs'
import { deepFreeze } from '../observation/schema.mjs'
import { sha256 } from '../sha256.mjs'
import { MAX_PROMPT_TOKENS, MAX_RESPONSE_TOKENS, validateVersionBundle } from '../version-bundle.mjs'

export const PROPOSAL_BUDGET_POLICY = deepFreeze({
  maxPromptTokens: MAX_PROMPT_TOKENS,
  maxResponseTokens: MAX_RESPONSE_TOKENS,
  attemptTimeoutMs: 120000,
  classificationTimeoutMs: 250000,
  maxClassificationsPerRun: 25,
  maxClassificationsPerShanghaiDay: 100,
  maxClassificationsPerShanghaiMonth: 2000,
  maxAttemptsPerClassification: 2,
  timeZone: 'Asia/Shanghai',
})

const LAUNCH_KINDS = Object.freeze(['production', 'historical_backfill'])
const text = (value) => typeof value === 'string' && value.length > 0
const timestamp = (value) => text(value) && !Number.isNaN(Date.parse(value))
const validRequest = (request) => LAUNCH_KINDS.includes(request?.launchKind) && timestamp(request?.now)

const reject = (reason) => deepFreeze({
  status: 'rejected', dispatched: false, reservation: null, reusedDecision: null, reason,
})

const shanghaiStamp = (iso) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PROPOSAL_BUDGET_POLICY.timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((part) => part.type === type)?.value
  return { day: `${get('year')}-${get('month')}-${get('day')}`, month: `${get('year')}-${get('month')}` }
}

const slotsOf = (reservations, launchKind) =>
  (reservations ?? []).filter((row) => row.launchKind === launchKind && row.classificationSlot !== false)

const familyOf = (reservations, fingerprint, bundleId) =>
  (reservations ?? []).filter((row) => row.issueFingerprint === fingerprint && row.versionBundleId === bundleId)

const initialOf = (family) => family.find((row) => row.classificationSlot !== false && row.status !== 'abandoned')

const inFamilyRetryOf = (request, family) => request.attemptKind === 'retry' &&
  family.some((row) => row.reservationId === request.retryOfReservationId && row.classificationSlot !== false)

const tokenReason = (request) => {
  if (request.estimatedPromptTokens > MAX_PROMPT_TOKENS) return 'prompt_token_limit'
  if (request.estimatedResponseTokens > MAX_RESPONSE_TOKENS) return 'response_token_limit'
  return null
}

const attemptMs = (row) => row?.elapsedMs ?? 0
const classificationMs = (row) => row?.totalElapsedMs ?? row?.elapsedMs ?? 0

const attemptReason = (request, ledger, family, inFamilyRetry) => {
  const ids = new Set(family.map((row) => row.reservationId))
  if (inFamilyRetry) ids.add(request.retryOfReservationId)
  const prior = (ledger.attempts ?? []).filter((row) => ids.has(row.reservationId))
  const observed = request.observedAttempt
  if (observed && attemptMs(observed) > PROPOSAL_BUDGET_POLICY.attemptTimeoutMs) return 'attempt_timeout'
  const total = prior.reduce((sum, row) => sum + classificationMs(row), 0) + classificationMs(observed)
  if (total > PROPOSAL_BUDGET_POLICY.classificationTimeoutMs) return 'classification_timeout'
  if (inFamilyRetry && family.some((row) => row.classificationSlot === false || row.retryOfReservationId)) {
    return 'exhausted_transient_retry'
  }
  return null
}

const capReason = (reservations, request, stamp) => {
  const slots = slotsOf(reservations, request.launchKind)
  const sameStamp = (row) => shanghaiStamp(row.now)
  if (slots.filter((row) => row.runId === request.runId).length >= PROPOSAL_BUDGET_POLICY.maxClassificationsPerRun) {
    return 'run_budget_exhaustion'
  }
  if (slots.filter((row) => sameStamp(row).day === stamp.day).length >= PROPOSAL_BUDGET_POLICY.maxClassificationsPerShanghaiDay) {
    return 'day_budget_exhaustion'
  }
  if (slots.filter((row) => sameStamp(row).month === stamp.month).length >= PROPOSAL_BUDGET_POLICY.maxClassificationsPerShanghaiMonth) {
    return 'month_budget_exhaustion'
  }
  return null
}

const createReservation = (request, bundle, stamp, inFamilyRetry) => deepFreeze({
  reservationId: request.reservationId ?? sha256(canonicalJson({
    issueFingerprint: request.issueFingerprint, versionBundleId: bundle.versionBundleId,
    attemptKind: inFamilyRetry ? 'retry' : 'initial',
  })),
  issueFingerprint: request.issueFingerprint,
  versionBundleId: bundle.versionBundleId,
  launchKind: request.launchKind,
  runId: request.runId,
  now: request.now,
  status: 'reserved',
  classificationSlot: !inFamilyRetry,
  dispatched: false,
  decisionId: null,
  shanghaiDay: stamp.day,
  shanghaiMonth: stamp.month,
  maxPromptTokens: MAX_PROMPT_TOKENS,
  maxResponseTokens: MAX_RESPONSE_TOKENS,
  attemptId: request.observedAttempt?.attemptId ?? (inFamilyRetry ? 'retry-attempt' : 'attempt-1'),
  retryOfReservationId: inFamilyRetry ? request.retryOfReservationId : null,
  estimatedCostUsd: request.observedAttempt?.estimatedCostUsd ?? null,
})

const reconcileReservation = (request, ledger) => {
  const found = (ledger.reservations ?? []).find((row) => row.reservationId === request.reservationId)
  if (!found || !request.decision) {
    return deepFreeze({
      status: 'accounting_failure', dispatched: false, reservation: null, reusedDecision: null,
      reason: 'abandoned_reservation_unreconciled',
    })
  }
  return deepFreeze({
    status: 'reconciled', dispatched: false, reason: null, reusedDecision: null,
    reservation: deepFreeze({ ...found, status: 'completed', decisionId: sha256(canonicalJson(request.decision)) }),
  })
}

const reuseReservation = (reservation) => deepFreeze({
  status: 'reused', dispatched: reservation.dispatched === true, reservation,
  reusedDecision: null, reason: 'already_reserved',
})

export const reserveProposalBudget = ({ request, ledger } = {}) => {
  const bundle = validateVersionBundle(request?.versionBundle)
  if (request.action === 'reconcile') return reconcileReservation(request, ledger ?? {})
  if (!validRequest(request)) return reject('invalid_request')
  const fingerprint = request.issueFingerprint
  const existing = (ledger?.decisions ?? []).find((row) =>
    row.issueFingerprint === fingerprint && row.versionBundleId === bundle.versionBundleId &&
    row.disposition && row.disposition !== 'pending')
  if (existing) return deepFreeze({ status: 'reused', dispatched: false, reservation: null, reusedDecision: existing, reason: null })
  const family = familyOf(ledger?.reservations, fingerprint, bundle.versionBundleId)
  if (family.some((row) => row.status === 'abandoned' && row.decisionId == null)) {
    return deepFreeze({
      status: 'accounting_failure', dispatched: false, reservation: null, reusedDecision: null,
      reason: 'abandoned_reservation_unreconciled',
    })
  }
  const inFamilyRetry = inFamilyRetryOf(request, family)
  const initial = initialOf(family)
  if (initial && !inFamilyRetry) return request.attemptKind === 'retry' ? reject('invalid_retry') : reuseReservation(initial)
  const tokens = tokenReason(request)
  if (tokens) return reject(tokens)
  const attempts = attemptReason(request, ledger ?? {}, family, inFamilyRetry)
  if (attempts) return reject(attempts)
  const stamp = shanghaiStamp(request.now)
  if (!inFamilyRetry) {
    const caps = capReason(ledger?.reservations, request, stamp)
    if (caps) return reject(caps)
  }
  return deepFreeze({
    status: 'reserved', dispatched: false, reservation: createReservation(request, bundle, stamp, inFamilyRetry),
    reusedDecision: null, reason: null,
  })
}
