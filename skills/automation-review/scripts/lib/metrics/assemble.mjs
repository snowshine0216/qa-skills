// Every record of a run from its facts and the cost attribution (SPEC D4). Pure: { id, record, evidence } list;
// the I/O edge (writeIo.mjs) keeps only evidence paths that exist, merges with disk and writes.
import { failureTriageRecord, reviewRunRecord, scriptFixRecord } from './build.mjs'
import { attemptOf, roundOf, secondsBetween } from './common.mjs'
import { settle, withSettlement } from './evaluate.mjs'
import { attributeCosts } from './attribute.mjs'
import { requestsOf } from './requests.mjs'
import { handAttempts, runAttempts } from './triage.mjs'
import { requestUsage, stepOf, sumUsage, withSteps } from './steps.mjs'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { joinEfforts } from '../../../../../lib/task-metrics/index.mjs'

const sum = (values) => values.reduce((s, v) => s + v, 0)
const phaseOf = (run, name) => (run.phases ?? []).find((p) => p.name === name) ?? {}
const forCase = (caseId) => (d) => d.caseIds.includes(caseId)

const minutesOf = (facts, caseId) => sum([
  ...facts.approvals.filter((a) => a.caseId === caseId).map((a) => a.minutes ?? 0),
  ...facts.outcomes.filter((o) => o.settles === caseId).map((o) => o.value?.minutes ?? 0),
])

const handResult = (facts, caseId) => (facts.run.hand?.results ?? []).find((r) => r.caseId === caseId) ?? null

const evidenceOf = (kase, extra) => [`cases/${slug(kase.caseId)}.json`, ...extra]

const judgeEvidence = (dispatches) => dispatches.map((d) => d.output).filter(Boolean)

const requestForAttempt = (requests, attempt) => requests.find((request) => request.stage === attempt.kind)
const attemptSteps = (attempts, requests) => attempts.map((attempt) => {
  const request = requestForAttempt(requests, attempt)
  const usage = request ? requestUsage(request) : ['rule', 'not-judged'].includes(attempt.kind) ? { tokens: 0, aiSeconds: 0 } : null
  return stepOf(attempt, usage, request ? 'subagent' : 'agent')
})

const requestsUsage = (requests) => sumUsage(...requests.map(requestUsage))

const triageOf = ({ common, facts, now, att, kase, fieldsCompleteOf }) => {
  const mine = att.requests.filter(forCase(kase.caseId))
  const runRequests = mine.filter((d) => d.stage.startsWith('judge'))
  const run = runAttempts({ kase, run: facts.run, dispatches: runRequests })
  const result = handResult(facts, kase.caseId)
  const handRequests = mine.filter((d) => d.stage.startsWith('hand'))
  const hand = result ? handAttempts({ run: facts.run, result, dispatches: handRequests }) : []
  const extra = [...judgeEvidence(mine.filter((d) => d.stage.startsWith('judge'))), ...(result ? [`hand/${result.slug}.json`] : []), ...(result ? [`hand/${result.slug}/REPRO.md`] : [])]
  const record = withSteps(failureTriageRecord({
    common, kase, attempts: [...run, ...hand], evidence: evidenceOf(kase, extra), minutes: minutesOf(facts, kase.caseId), now,
  }), [...attemptSteps(run, runRequests), ...attemptSteps(hand, handRequests)])
  const settlement = settle({ caseId: kase.caseId, call: kase.decision.class, decidedBy: kase.decision.decidedBy, fieldsComplete: fieldsCompleteOf(kase), outcomes: facts.outcomes, handResult: result })
  return { record: withSettlement(record, settlement), caseId: kase.caseId }
}

const reviewRunOf = ({ common, facts, now, att }) => {
  const { run } = facts
  const orphan = att.requests.filter((r) => r.caseIds.length === 0).reduce((s, r) => s + (r.usd ?? 0), 0)
  const start = run.phases?.[0]?.startedAt
  const end = phaseOf(run, 'handoff').endedAt ?? run.phases?.at(-1)?.endedAt
  const review = attemptOf({
    kind: 'review', startedAt: start, endedAt: end, outcome: run.state, elapsed: secondsBetween(start, end),
    cost: att.runRemainder === null ? null : att.runRemainder + orphan, effort: att.efforts.run, model: att.models.run,
  })
  const hand = run.hand?.endedAt ? [attemptOf({
    kind: 'hand-stage', startedAt: run.hand.startedAt, endedAt: run.hand.endedAt, outcome: run.state, elapsed: secondsBetween(run.hand.startedAt, run.hand.endedAt),
    cost: att.handRemainder === null ? null : att.handRemainder, effort: att.efforts.hand, model: att.models.hand,
  })] : []
  const files = att.files.filter((file) => file.endedAt).map((file) => attemptOf({
    kind: 'file', startedAt: file.startedAt, endedAt: file.endedAt, outcome: 'completed', model: file.model,
    elapsed: secondsBetween(file.startedAt, file.endedAt), cost: file.usd, effort: file.effort,
  }))
  const orphans = att.requests.filter((request) => request.caseIds.length === 0)
  const reviewUsage = sumUsage(att.runUsage, requestsUsage(orphans))
  const fileSteps = files.map((attempt, i) => stepOf(attempt, att.files.filter((file) => file.endedAt)[i]))
  const steps = [stepOf(review, reviewUsage), ...hand.map((attempt) => stepOf(attempt, att.handUsage)), ...fileSteps]
  return withSteps(reviewRunRecord({ common, cases: facts.cases, attempts: [review, ...hand, ...files], evidence: ['run.json'], now }), steps)
}

const fixOf = ({ common, facts, now, att, fix }) => {
  const kase = facts.cases.find((c) => c.caseId === fix.caseId)
  const open = fix.stamps.some((s) => !s.endedAt)
  if (!kase || !fix.result || open) return null
  const mine = att.requests.filter((r) => r.stage === 'fix' && r.caseIds.includes(fix.caseId))
  const own = att.source === 'unavailable' ? null : sum(mine.map((r) => r.usd ?? 0)) + (att.fixRemainder[fix.caseId] ?? 0)
  const attempt = attemptOf({
    kind: 'fix', startedAt: fix.session.startedAt, endedAt: fix.result.at, outcome: fix.result.status,
    model: mine[0]?.model ?? att.models.fix[fix.caseId], elapsed: secondsBetween(fix.session.startedAt, fix.result.at), cost: own,
    effort: joinEfforts([...mine.map((r) => r.effort), att.efforts.fix[fix.caseId]]),
  })
  const files = [`handoff/fix/${slug(fix.caseId)}.result.json`]
  const usage = sumUsage(att.fixUsage[fix.caseId], requestsUsage(mine))
  return withSteps(scriptFixRecord({ common, kase, status: fix.result.status, attempts: [attempt], evidence: files, now }), [stepOf(attempt, usage)])
}

// A --no-judge case renders NOT ASSESSED "pending judgment" with no decision: still a triage task (T16).
export const NOT_JUDGED = Object.freeze({ class: 'NOT ASSESSED', decidedBy: null, llm: null })
const withDecision = (kase) => (kase.decision ? kase : { ...kase, decision: NOT_JUDGED })

const parentBuildOf = (round) => (round?.parents ?? []).map((p) => `${p.project}#${p.build}`)[0]

/**
 * Every record the run's facts support: a triage record per case (an undecided --no-judge case as NOT ASSESSED),
 * one review_run (also for a clean round with no case), a script_fix per
 * fix with a result. The writer merges with disk, so calling it at every end step only appends what is new.
 * @param {{ facts, sessions: object[], now: Date }} input facts from factsIo
 * @returns {{ id: string, taskType: string, record: object }[]}
 */
export const assembleRecords = ({ facts, sessions, now }) => {
  const cases = facts.cases.map(withDecision)
  const common = { run: facts.run, round: roundOf(facts.run, facts.cases), harnessVersion: facts.version, parentBuild: parentBuildOf(facts.run.round) }
  const att = attributeCosts({ sessions, requests: requestsOf(facts) })
  const complete = (kase) => facts.fieldsComplete(kase)
  const triage = cases.map((kase) => ({ taskType: 'failure_triage', ...triageOf({ common, facts, now, att, kase, fieldsCompleteOf: complete }) }))
  const runRecord = [{ taskType: 'review_run', record: reviewRunOf({ common, facts, now, att }) }]
  const fixes = facts.fixes.map((fix) => fixOf({ common, facts, now, att, fix })).filter(Boolean).map((record) => ({ taskType: 'script_fix', record }))
  return [...triage, ...runRecord, ...fixes].map(({ taskType, record }) => ({ id: record.task_id, taskType, record }))
}
