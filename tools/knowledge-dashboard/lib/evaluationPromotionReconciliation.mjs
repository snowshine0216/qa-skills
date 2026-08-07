import { isAbsolute, join } from 'node:path'

const TARGETS = Object.freeze({
  phase0: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json',
  phase45: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase45-retrieval.json',
})
const APPLY_SCRIPT = 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs'
const FEATURE_WORKTREE_PLACEHOLDER = '/absolute/non-protected-feature-worktree'
const LABELS = Object.freeze({
  active: 'Active',
  'applied-to-worktree': 'Applied to worktree',
  'pending-apply': 'Awaiting apply',
  'not-enabled': 'Not enabled',
})

const invalid = message => { throw new Error(`Persisted evaluation promotion apply attempt is invalid: ${message}`) }
const shellQuote = value => `'${String(value).replaceAll("'", `'"'"'`)}'`

export const evaluationPromotionApplyCommand = ({ stateRoot, promotionId }) => [
  'node', APPLY_SCRIPT,
  '--state-root', shellQuote(stateRoot),
  '--promotion', shellQuote(promotionId),
  '--repo-root', shellQuote(FEATURE_WORKTREE_PLACEHOLDER),
].join(' ')

const assertAttemptBinding = (entry, packet) => {
  const first = entry.records[0]
  if (!first || first.promotion_id !== packet.promotion_id
    || first.promotion_digest !== packet.promotion_digest
    || first.resulting_definition_digest !== packet.definition_digest) {
    invalid(`attempt does not bind to promotion ${packet.promotion_id}`)
  }
  if (!isAbsolute(first.canonical_target_root ?? '')
    || first.target_file !== join(first.canonical_target_root, TARGETS[packet.target_suite])) {
    invalid(`attempt target does not bind to promotion ${packet.promotion_id}`)
  }
  return entry
}

export const bindEvaluationPromotionAttempts = (entries, packets) => {
  const packetsById = new Map(packets.map(packet => [packet.promotion_id, packet]))
  return entries.reduce((byPromotion, entry) => {
    const promotionId = entry.records[0]?.promotion_id
    const packet = packetsById.get(promotionId)
    if (!packet) invalid(`attempt ${entry.source_id} has no authoritative promotion`)
    const checked = assertAttemptBinding(entry, packet)
    return new Map([
      ...byPromotion,
      [promotionId, Object.freeze([...(byPromotion.get(promotionId) ?? []), checked])],
    ])
  }, new Map())
}

const attemptDiagnostic = (entry, error) => Object.freeze({
  promotion_id: entry.records[0]?.promotion_id ?? null,
  source_id: entry.source_id,
  code: 'INVALID_PERSISTED_APPLY_ATTEMPT',
  message: error?.message ?? `Persisted evaluation promotion apply attempt is invalid: attempt ${entry.source_id} has no authoritative promotion`,
})

export const partitionEvaluationPromotionAttempts = (entries, packets) => {
  const packetsById = new Map(packets.map(packet => [packet.promotion_id, packet]))
  return entries.reduce((result, entry) => {
    const promotionId = entry.records[0]?.promotion_id
    const packet = packetsById.get(promotionId)
    if (!packet) return Object.freeze({
      ...result,
      diagnostics: Object.freeze([...result.diagnostics, attemptDiagnostic(entry)]),
    })
    let checked
    try { checked = assertAttemptBinding(entry, packet) } catch (error) {
      return Object.freeze({
        ...result,
        diagnostics: Object.freeze([...result.diagnostics, attemptDiagnostic(entry, error)]),
      })
    }
    return Object.freeze({
      ...result,
      attempts: new Map([
        ...result.attempts,
        [promotionId, Object.freeze([...(result.attempts.get(promotionId) ?? []), checked])],
      ]),
    })
  }, Object.freeze({ attempts: new Map(), diagnostics: Object.freeze([]) }))
}

const latestAttempt = entries => [...entries].toSorted((left, right) => {
  const leftLast = left.records.at(-1)
  const rightLast = right.records.at(-1)
  return `${leftLast.created_at}\u0000${left.source_id}`.localeCompare(`${rightLast.created_at}\u0000${right.source_id}`)
}).at(-1) ?? null

const attemptProjection = entry => {
  if (!entry) return null
  const first = entry.records[0]
  const phase = entry.records.at(-1).phase
  const complete = phase === 'complete'
  return Object.freeze({
    attempt_id: first.attempt_id, status: complete ? 'complete' : 'incomplete', phase,
    canonical_target_root: first.canonical_target_root,
    target_file: first.target_file, resulting_digest: first.intended_after_file_digest,
    recovery_guidance: complete
      ? null
      : `Re-run the apply command to resume durable attempt ${first.attempt_id} after ${phase}. Replace --repo-root ${shellQuote(FEATURE_WORKTREE_PLACEHOLDER)} with the same original canonical target root ${shellQuote(first.canonical_target_root)}.`,
  })
}

const authoritativeActive = (promotion, cases) => cases.some(item => (
  item.suite === promotion.target_suite && item.definition_digest === promotion.definition_digest
))

export const reconcileEvaluationPromotion = ({ promotion, attempts = [], cases, stateRoot }) => {
  if (attempts.length && promotion.status !== 'approved') {
    invalid(`attempt exists for non-approved promotion ${promotion.promotion_id}`)
  }
  const complete = latestAttempt(attempts.filter(entry => entry.records.at(-1).phase === 'complete'))
  const selected = complete ?? latestAttempt(attempts)
  const applicationState = authoritativeActive(promotion, cases)
    ? 'active'
    : complete
      ? 'applied-to-worktree'
      : promotion.status === 'approved'
        ? 'pending-apply'
        : promotion.application_state
  return Object.freeze({
    ...promotion,
    application_state: applicationState,
    application_label: LABELS[applicationState] ?? applicationState,
    apply_attempt: attemptProjection(selected),
    apply_command: promotion.status === 'approved'
      ? evaluationPromotionApplyCommand({ stateRoot, promotionId: promotion.promotion_id })
      : null,
  })
}
