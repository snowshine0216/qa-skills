// Pure: the qa-task-metrics/v1 record for one verified defect (SPEC D3, D5). No I/O.
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { withStepIdentity } from '../../../../../lib/task-metrics/stepIdentity.mjs'

const VERDICTS = Object.freeze({ pass: 'FIXED', failed: 'NOT_FIXED', blocked: 'BLOCKED', 'not-testable': 'NOT_TESTABLE' })
const SUPERSEDED = 'superseded'

// FIXED, NOT_FIXED, BLOCKED or NOT_TESTABLE from apply.json, else results.json; null when neither says.
export const verdictOf = ({ apply, results } = {}) => VERDICTS[apply?.verdict] ?? VERDICTS[results?.verdict] ?? null

// SPEC-verify-metrics V3: a run stopped because the fix is not in the env yet is SKIPPED, not lost.
export const SKIPPED = 'SKIPPED'
const SKIP_ACTIONS = new Set(['AWAIT_ENV_UPGRADE', 'WAITING_FOR_BUILD'])

// SPEC defect-verify-verdicts V5: no env row is ready and the fallback is off. The inclusion agent
// (defect-verify-inclusion.agent.md step 3) writes inclusion.json {"nextAction":"UNKNOWN","reason":NO_READY_ENV_REASON}.
export const NO_ENV = 'NO_ENV'
export const NO_READY_ENV_REASON = 'no ready env'
const isNoEnv = (inclusion) => inclusion?.nextAction === 'UNKNOWN' && inclusion?.reason === NO_READY_ENV_REASON

/** The run's verdict, else SKIPPED with the inclusion nextAction that stopped it, else NO_ENV; null when none. */
export const outcomeOf = (files = {}) => {
  const verdict = verdictOf(files)
  if (verdict !== null) return { verdict, skipReason: null }
  const next = files.inclusion?.nextAction
  if (SKIP_ACTIONS.has(next)) return { verdict: SKIPPED, skipReason: next }
  return isNoEnv(files.inclusion) ? { verdict: NO_ENV, skipReason: NO_ENV } : null
}

export const harnessVersionOf = (skillMd) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(String(skillMd))?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(front)?.[1] ?? 'unknown'
}

// One window per verify run: a repeated read-ticket open (the 2nd, 3rd ...) starts the next one.
export const attemptWindows = ({ startedAt, endedAt, verifyOpens }) => {
  const starts = [startedAt, ...[...verifyOpens].sort().slice(1)]
  return starts.map((s, i) => ({ startedAt: s, endedAt: starts[i + 1] ?? endedAt }))
}

const seconds = ({ startedAt, endedAt }) => Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000))

const priced = (c) => c?.transcriptFound === true && typeof c.usd === 'number'

const tokenTotal = (m) => Object.values(m.tokens).reduce((s, n) => s + n, 0)

// The model with the most tokens, or null.
const mainModelOf = (costs) => {
  const totals = costs.flatMap((c) => Object.entries(c?.models ?? {})).reduce((acc, [m, v]) => ({ ...acc, [m]: (acc[m] ?? 0) + tokenTotal(v) }), {})
  return Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

const attemptOf = ({ window, cost, outcome, model, available, n, thinkingEffort }) => withThinkingEffort({
  n, kind: 'verify', started_at: window.startedAt, ended_at: window.endedAt, outcome, model,
  elapsed_seconds: seconds(window), llm_cost_usd: available ? cost.usd : null,
}, thinkingEffort)

// A priced record's step costs sum to its total (runSteps.mjs prices the same usage); an unavailable
// record keeps its steps with null cost (lib/task-metrics stepRules).
// Every step that spent tokens names the model and effort; its own requests first, else the session's.
const stepsPart = (steps, available, identity) => {
  if (!Array.isArray(steps) || steps.length === 0) return {}
  const named = withStepIdentity(steps, identity)
  return { steps: available ? named : named.map((s) => ({ ...s, llm_cost_usd: null })) }
}

// windows[i] pairs with costs[i] (a costSession-shaped result). verdict is the last attempt's outcome.
// facts: flat stage facts (stageFacts.mjs) merged into context; steps: runSteps.mjs output or null.
// thinkingEffort / sessionModel: the session's (loadSessionUsage), set on every attempt when known; the session
// model names a run whose windows used no tokens (a SKIPPED wait), so no attempt says 'unknown' while one is known.
export const buildDefectRecord = ({ key, runName, verdict, harnessVersion, inclusion, results, windows, costs, evidence, recordedAt, humanMinutes = 0, steps = null, facts = {}, thinkingEffort = null, sessionModel = null }) => {
  const available = costs.every(priced)
  const model = mainModelOf(costs) ?? sessionModel ?? 'unknown'
  const attempts = windows.map((window, i) => attemptOf({
    window, cost: costs[i], available, n: i + 1, model: mainModelOf([costs[i]]) ?? model, thinkingEffort,
    outcome: i === windows.length - 1 ? verdict : SUPERSEDED,
  }))
  const env = inclusion?.target?.env ?? null
  const build = inclusion?.target?.container ?? null
  return {
    schema: 'qa-task-metrics/v1', skill: 'defect-verify', task_id: key, run_id: runName, task_type: 'defect_verification',
    model, harness_version: harnessVersion, product_area: results?.component ?? results?.area ?? 'unknown',
    build_id: build, platform_version: null, agent_verdict: verdict, reference_verdict: null, evidence,
    round_id: runName, attempt: attempts.length, attempts, human_intervention_minutes: humanMinutes,
    elapsed_seconds: attempts.reduce((s, a) => s + a.elapsed_seconds, 0),
    llm_cost_usd: available ? attempts.reduce((s, a) => s + a.llm_cost_usd, 0) : null,
    llm_cost_source: available ? 'transcript' : 'unavailable',
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    ...stepsPart(steps, available, { model, effort: thinkingEffort }), context: { jira_key: key, env, ...facts }, recorded_at: recordedAt,
  }
}
