// Pure: a pilot's task-metrics records (SPEC-verify-metrics V3). One defect_assessment record per
// sampled key, priced on the assessor subagent(s) whose task names that key and no other sampled key;
// everything else (the orchestrator's main thread, subagents naming no key or several) goes to one
// verify_batch record. Assessment records + the batch record = the session. The assessment's free-text
// reason is never copied into a record.
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { withThinkingEffort } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { buildBatchRecord, mainModelOf } from '../verify/batchRecord.mjs'

export const ASSESSMENT_TASK = 'defect_assessment'
export const PILOT_AREA = 'rtt-pilot'

const ownerOf = (subagent, keys) => {
  const named = (subagent.names ?? []).filter((n) => keys.includes(n))
  return named.length === 1 ? named[0] : null
}

/** session: loadSessionUsage({ names: keys }) → { byKey: { [key]: usage }, rest: usage } or { reason }. */
export const splitPilotUsage = ({ session, keys }) => {
  if (!session?.main?.measured) return { reason: session?.main?.reason ?? 'NOT_MEASURED' }
  const subs = (session.subagents ?? []).map((s, i) => ({ owner: ownerOf(s, keys), sub: { id: `pilot-subagent-${i + 1}`, usage: s.usage ?? [] } }))
  const owned = (key) => subs.filter((x) => x.owner === key).map((x) => x.sub)
  return {
    byKey: Object.fromEntries(keys.map((k) => [k, { main: [], subagents: owned(k) }])),
    rest: { main: session.main.usage, subagents: owned(null) },
  }
}

const costOf = (usage, reason) => (usage ? { transcriptFound: true, ...costSessionUsage(usage) } : { transcriptFound: false, reason })
const priced = (cost) => cost.transcriptFound === true && typeof cost.usd === 'number'
const seconds = ({ startedAt, endedAt }) => Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000))

// The assessor's span: its first to its last priced response; null when no subagent is its own.
const spanOf = (usage) => {
  const times = (usage?.subagents ?? []).flatMap((s) => s.usage).map((e) => e.ts).filter((ts) => Number.isFinite(Date.parse(ts)))
  const sorted = [...times].sort((a, b) => Date.parse(a) - Date.parse(b))
  return sorted.length ? { startedAt: sorted[0], endedAt: sorted.at(-1) } : null
}

const verdictOf = (entry) => (entry.testable ? 'testable' : entry.category)

const assessmentRecord = ({ entry, pilotName, harnessVersion, cost, span, window, evidence, recordedAt, thinkingEffort }) => {
  const available = priced(cost)
  const model = mainModelOf(cost) ?? 'unknown'
  const usd = available ? cost.usd : null
  const elapsed = span ? seconds(span) : 0
  const at = span ?? window
  const verdict = verdictOf(entry)
  return {
    schema: 'qa-task-metrics/v1', skill: 'defect-verify', task_id: `${ASSESSMENT_TASK}:${entry.key}`, run_id: pilotName, task_type: ASSESSMENT_TASK,
    model, harness_version: harnessVersion, product_area: PILOT_AREA, build_id: null, platform_version: null,
    agent_verdict: verdict, reference_verdict: null, evidence, round_id: pilotName, attempt: 1,
    attempts: [withThinkingEffort({ n: 1, kind: 'assess', started_at: at.startedAt, ended_at: at.endedAt, outcome: verdict, model, elapsed_seconds: elapsed, llm_cost_usd: usd }, thinkingEffort)],
    human_intervention_minutes: 0, elapsed_seconds: elapsed, llm_cost_usd: usd, llm_cost_source: available ? 'transcript' : 'unavailable',
    evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    context: { jira_key: entry.key, category: entry.testable ? null : entry.category ?? null, testable: entry.testable ? 1 : 0 },
    recorded_at: recordedAt,
  }
}

const batchOf = ({ session, keys, pilotName, window, cost, harnessVersion, recordedAt, evidence }) => {
  const record = buildBatchRecord({ sessionId: session?.sessionId ?? pilotName, runDirs: [], firstRunName: pilotName, window, cost, harnessVersion, recordedAt, evidence, thinkingEffort: session?.thinkingEffort ?? null })
  return { ...record, context: { batch_runs: keys.join(';'), batch_size: keys.length, session_id: session?.sessionId ?? null } }
}

/**
 * entries: validated assessments in sample order; evidenceOf(key) and batchEvidence: existing relative paths.
 * → { records: defect_assessment records, batch: the verify_batch record }.
 */
export const assessmentRecords = ({ session, entries, pilotName, harnessVersion, recordedAt, evidenceOf, batchEvidence }) => {
  const keys = entries.map((e) => e.key)
  const split = splitPilotUsage({ session, keys })
  const window = { startedAt: session?.startedAt ?? recordedAt, endedAt: session?.endedAt ?? recordedAt }
  const records = entries.map((entry) => {
    const usage = split.byKey?.[entry.key]
    return assessmentRecord({ entry, pilotName, harnessVersion, cost: costOf(usage, split.reason), span: spanOf(usage), window, evidence: evidenceOf(entry.key), recordedAt, thinkingEffort: session?.thinkingEffort ?? null })
  })
  const batch = batchOf({ session, keys, pilotName, window, cost: costOf(split.rest, split.reason), harnessVersion, recordedAt, evidence: batchEvidence })
  return { records, batch }
}
