// Merging a freshly built record into the one already on disk (SPEC D3 "A new attempt is appended, and earlier
// entries never change"). Pure. An attempt is the same one when its kind and start time match.
import { joinEfforts, totalsOf, withThinkingEffort } from '../../../../../lib/task-metrics/index.mjs'
import { normalizeCosts, numbered } from './common.mjs'

const FOLDED = Object.freeze(['re-review', 're-run'])
const FOLDS = (a) => a.kind === 'judge' || a.kind === 'judge-repair' || a.kind === 'rule' || a.kind === 'review'
const inside = (a, b) => FOLDED.includes(b.kind) && FOLDS(a) && a.started_at >= b.started_at && a.started_at <= b.ended_at

// The same attempt: same kind and start, or one a carried-over re-review / re-run attempt already holds.
const same = (a) => (b) => (a.kind === b.kind && a.started_at === b.started_at) || inside(a, b)

const overlaps = (fresh, stored) => Date.parse(fresh.started_at) <= Date.parse(stored.ended_at)
  && Date.parse(stored.started_at) <= Date.parse(fresh.ended_at)
const hasIdentity = (attempt) => attempt.model !== 'none' || attempt.llm_cost_usd !== null
const onlyKind = (attempts, kind) => attempts.filter((attempt) => attempt.kind === kind).length === 1
const enriches = (fresh, stored, old, incoming) => stored.llm_cost_usd === null && fresh.kind === stored.kind
  && hasIdentity(fresh) && (overlaps(fresh, stored) || (onlyKind(old, stored.kind) && onlyKind(incoming, fresh.kind)))

const withoutNumbers = (attempts) => attempts.map(({ n: _n, ...rest }) => rest)

const union = (a, b) => [...new Set([...a, ...b])]
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const isNum = (value) => typeof value === 'number' && Number.isFinite(value)
const MEASUREMENTS = Object.freeze(['tokens', 'ai_seconds', 'wall_seconds', 'machine_seconds'])

const sameIdentity = (a, b) => a.kind === b.kind && a.started_at === b.started_at
const withMeasurements = (stored, fresh) => Object.fromEntries(Object.entries(stored).map(([key, value]) => (
  [key, MEASUREMENTS.includes(key) && value === null && isNum(fresh[key]) ? fresh[key] : value]
)))

const fallbackStep = (attempt) => ({
  name: attempt.kind, group: 'unrecorded', llm_cost_usd: attempt.llm_cost_usd,
  tokens: null, ai_seconds: null, wall_seconds: attempt.elapsed_seconds, machine_seconds: null,
  model: attempt.model ?? null, effort: attempt.thinking_effort ?? null,
})

const paired = (record) => withoutNumbers(record.attempts).map((attempt, i) => ({
  attempt, step: record.steps?.[i] ?? fallbackStep(attempt),
}))

const measuredPair = (stored, incoming) => {
  const fresh = incoming.find((candidate) => sameIdentity(candidate.attempt, stored.attempt)
    && candidate.attempt.llm_cost_usd === stored.attempt.llm_cost_usd)
  return fresh ? { ...stored, step: withMeasurements(stored.step, fresh.step) } : stored
}

// A stored attempt (and its step) that recorded no model or no effort takes the fresh build's of the same
// attempt (kind and start). Only the unknown fields change: cost, time and outcome stay as first recorded.
const isUnknownModel = (model) => model === undefined || model === null || model === 'none'
const withIdentity = (stored, incoming) => {
  const fresh = incoming.find((candidate) => sameIdentity(candidate.attempt, stored.attempt))?.attempt
  if (!fresh) return stored
  const model = isUnknownModel(stored.attempt.model) && !isUnknownModel(fresh.model) ? fresh.model : stored.attempt.model
  const effort = stored.attempt.thinking_effort ?? fresh.thinking_effort
  const attempt = withThinkingEffort({ ...stored.attempt, model }, effort)
  const step = { ...stored.step, model: isUnknownModel(stored.step.model) ? model : stored.step.model, effort: stored.step.effort ?? effort ?? null }
  return { attempt, step }
}

const normalizedSteps = (steps, attempts) => steps.map((step, i) => ({ ...step, llm_cost_usd: attempts[i].llm_cost_usd }))
const sumKnown = (values) => (values.length > 0 && values.every(isNum) ? values.reduce((sum, value) => sum + value, 0) : null)

const foldedStep = (record, folded) => ({
  name: folded.kind, group: 'agent', llm_cost_usd: folded.llm_cost_usd,
  tokens: sumKnown((record.steps ?? []).map((step) => step.tokens)),
  ai_seconds: sumKnown((record.steps ?? []).map((step) => step.ai_seconds)),
  wall_seconds: sumKnown((record.steps ?? []).map((step) => step.wall_seconds)) ?? folded.elapsed_seconds,
  machine_seconds: sumKnown((record.steps ?? []).map((step) => step.machine_seconds)),
  model: folded.model ?? null, effort: folded.thinking_effort ?? null,
})

// A settled evaluation is never undone by a later write that sees no settling event.
const settledOf = (existing, fresh) => (fresh.reference_verdict !== null || existing.reference_verdict === null ? fresh : existing)

/** `existing` is a valid record of the same task_id, or null. Earlier attempts and the first call's verdict are kept. */
export const mergeRecord = (existing, fresh) => {
  if (!existing) return fresh
  const oldPairs = paired(existing)
  const incomingPairs = paired(fresh)
  const old = oldPairs.map((pair) => pair.attempt)
  const incoming = incomingPairs.map((pair) => pair.attempt)
  const enriched = oldPairs.map((stored) => {
    const attempt = incomingPairs.find((candidate) => enriches(candidate.attempt, stored.attempt, old, incoming)) ?? stored
    return withIdentity(measuredPair(attempt, incomingPairs), incomingPairs)
  })
  const added = incomingPairs.filter((candidate) => !old.some(same(candidate.attempt))
    && !old.some((stored) => enriches(candidate.attempt, stored, old, incoming)))
  const pairs = [...enriched, ...added]
  const changedAttempts = enriched.some((pair, i) => !equal(pair.attempt, oldPairs[i].attempt))
  const norm = normalizeCosts(pairs.map((pair) => pair.attempt))
  const attempts = numbered(norm.attempts)
  const steps = normalizedSteps(pairs.map((pair) => pair.step), attempts)
  const changedSteps = !equal(existing.steps, steps)
  return {
    ...fresh, agent_verdict: existing.agent_verdict,
    reference_verdict: settledOf(existing, fresh).reference_verdict, evaluation: settledOf(existing, fresh).evaluation,
    evidence: union(existing.evidence, fresh.evidence), context: { ...existing.context, ...fresh.context },
    human_intervention_minutes: Math.max(existing.human_intervention_minutes, fresh.human_intervention_minutes),
    model: attempts.at(-1).model, attempts, steps, ...totalsOf(attempts), llm_cost_source: norm.source,
    recorded_at: changedAttempts || changedSteps || added.length > 0 || fresh.evidence.length > existing.evidence.length ? fresh.recorded_at : existing.recorded_at,
  }
}

/** Earlier fires of the same round: the earlier attempts first, then one `re-review` (or `re-run`) attempt for this run's own (their efforts joined). */
export const carryOver = ({ record, earlier, parentChanged }) => {
  if (!earlier || earlier.round_id !== record.round_id) return record
  const own = withoutNumbers(record.attempts)
  const total = own.some((a) => a.llm_cost_usd === null) ? null : own.reduce((s, a) => s + a.llm_cost_usd, 0)
  const last = own.at(-1)
  const folded = withThinkingEffort({
    kind: parentChanged ? 're-run' : 're-review', started_at: own[0].started_at, ended_at: last.ended_at, outcome: last.outcome, model: last.model,
    elapsed_seconds: own.reduce((s, a) => s + a.elapsed_seconds, 0), llm_cost_usd: total,
  }, joinEfforts(own.map((a) => a.thinking_effort)))
  const norm = normalizeCosts([...withoutNumbers(earlier.attempts), folded])
  const attempts = numbered(norm.attempts)
  const steps = normalizedSteps([...paired(earlier).map((pair) => pair.step), foldedStep(record, folded)], attempts)
  return { ...record, attempts, steps, ...totalsOf(attempts), llm_cost_source: norm.source, model: folded.model, reference_verdict: null }
}
