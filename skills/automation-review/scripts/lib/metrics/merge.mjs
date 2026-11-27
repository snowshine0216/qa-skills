// Merging a freshly built record into the one already on disk (SPEC D3 "A new attempt is appended, and earlier
// entries never change"). Pure. An attempt is the same one when its kind and start time match.
import { joinEfforts, totalsOf, withThinkingEffort } from '../../../../../lib/task-metrics/index.mjs'
import { normalizeCosts, numbered } from './common.mjs'

const FOLDED = Object.freeze(['re-review', 're-run'])
const FOLDS = (a) => a.kind === 'judge' || a.kind === 'judge-repair' || a.kind === 'rule' || a.kind === 'review'
const inside = (a, b) => FOLDED.includes(b.kind) && FOLDS(a) && a.started_at >= b.started_at && a.started_at <= b.ended_at

// The same attempt: same kind and start, or one a carried-over re-review / re-run attempt already holds.
const same = (a) => (b) => (a.kind === b.kind && a.started_at === b.started_at) || inside(a, b)

const withoutNumbers = (attempts) => attempts.map(({ n: _n, ...rest }) => rest)

const union = (a, b) => [...new Set([...a, ...b])]

// A settled evaluation is never undone by a later write that sees no settling event.
const settledOf = (existing, fresh) => (fresh.reference_verdict !== null || existing.reference_verdict === null ? fresh : existing)

/** `existing` is a valid record of the same task_id, or null. Earlier attempts and the first call's verdict are kept. */
export const mergeRecord = (existing, fresh) => {
  if (!existing) return fresh
  const old = withoutNumbers(existing.attempts)
  const added = withoutNumbers(fresh.attempts).filter((a) => !old.some(same(a)))
  const norm = normalizeCosts([...old, ...added])
  const attempts = numbered(norm.attempts)
  return {
    ...fresh, agent_verdict: existing.agent_verdict,
    reference_verdict: settledOf(existing, fresh).reference_verdict, evaluation: settledOf(existing, fresh).evaluation,
    evidence: union(existing.evidence, fresh.evidence), context: { ...existing.context, ...fresh.context },
    human_intervention_minutes: Math.max(existing.human_intervention_minutes, fresh.human_intervention_minutes),
    model: attempts.at(-1).model, attempts, ...totalsOf(attempts), llm_cost_source: norm.source,
    recorded_at: added.length > 0 || fresh.evidence.length > existing.evidence.length ? fresh.recorded_at : existing.recorded_at,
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
  return { ...record, attempts, ...totalsOf(attempts), llm_cost_source: norm.source, model: folded.model, reference_verdict: null }
}
