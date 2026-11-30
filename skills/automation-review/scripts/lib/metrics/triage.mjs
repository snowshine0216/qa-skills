// The attempts of one reviewed case (SPEC D4). Pure.
//   runAttempts   at handed-off: `rule` for a rule decision (cost 0, model `no-llm`); `not-judged` for a --no-judge case
//                 (no decision; cost 0); else one `judge` attempt per
//                 dispatch of the case's cluster (`judge`, then `judge-repair`), its cost the cluster's share.
//   handAttempts  at hand-resume: `hand`, and `hand-retry` for the one re-dispatch.
// `dispatches` are attribute.mjs requests ({ stage, caseIds, usd, elapsed, matched, model, startedAt, endedAt, effort }).
import { NO_LLM, NO_MODEL, attemptOf, clip } from './common.mjs'

const phaseOf = (run, name) => (run.phases ?? []).find((p) => p.name === name) ?? {}
export const isRuleDecision = (decision) => String(decision?.decidedBy ?? '').startsWith('rule:')

const shareOf = (d) => (d.usd === null ? undefined : d.usd / Math.max(1, d.caseIds.length))

const judgeAttempt = (kase, run) => (d, i, all) => {
  const phase = phaseOf(run, 'judge')
  const failedFirst = d.stage === 'judge' && all.some((x) => x.stage === 'judge-repair')
  return attemptOf({
    kind: d.stage, startedAt: d.startedAt ?? phase.startedAt, endedAt: d.endedAt ?? phase.endedAt, model: d.model ?? NO_MODEL,
    outcome: failedFirst ? 'invalid-output' : kase.decision.llm?.class ?? kase.decision.class, elapsed: d.elapsed,
    cost: shareOf(d), effort: d.effort,
  })
}

/** @param {{ kase, run, dispatches: object[] (this case's cluster, oldest first)}} input */
export const runAttempts = ({ kase, run, dispatches }) => {
  const { decision } = kase
  if (isRuleDecision(decision)) {
    const rules = phaseOf(run, 'rules')
    return [attemptOf({ kind: 'rule', startedAt: rules.startedAt, endedAt: rules.endedAt, outcome: decision.class, model: NO_LLM, elapsed: 0, cost: 0 })]
  }
  if (dispatches.length > 0) return dispatches.map(judgeAttempt(kase, run))
  if (decision.decidedBy === null) {
    const rules = phaseOf(run, 'rules')
    return [attemptOf({ kind: 'not-judged', startedAt: rules.startedAt, endedAt: rules.endedAt, outcome: decision.class, model: NO_LLM, elapsed: 0, cost: 0 })]
  }
  const phase = phaseOf(run, 'judge')
  return [attemptOf({ kind: 'judge', startedAt: phase.startedAt, endedAt: phase.endedAt, outcome: decision.class, elapsed: 0 })]
}

const handDispatch = (run, kind, outcome) => (d) => {
  const hand = run.hand ?? {}
  return attemptOf({
    kind, startedAt: d?.startedAt ?? hand.startedAt, endedAt: d?.endedAt ?? hand.endedAt, outcome, model: d?.model ?? NO_MODEL,
    elapsed: d?.elapsed ?? 0, cost: d ? d.usd ?? undefined : undefined, effort: d?.effort,
  })
}

/** @param {{ run, result: object (run.hand.results entry), dispatches: object[] (hand then hand-retry of this case) }} input */
export const handAttempts = ({ run, result, dispatches }) => {
  const first = dispatches.find((d) => d.stage === 'hand')
  const retry = dispatches.find((d) => d.stage === 'hand-retry')
  const retried = Boolean(result.retryOf) || Boolean(retry)
  const firstOutcome = clip(retried ? result.firstVerdict ?? 'retried' : result.verdict)
  return [
    handDispatch(run, 'hand', firstOutcome)(first),
    ...(retried ? [handDispatch(run, 'hand-retry', clip(result.verdict))(retry)] : []),
  ]
}
