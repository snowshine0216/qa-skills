import { costPerVerified } from './cost.mjs'
import { taskOutcome } from './disposition.mjs'
import { firstAttemptRate, outcomeSummary } from './outcomes.mjs'
import { countedUsage, resourceTotals } from './resources.mjs'

// Track A start-cohort view (spec R07/R08, 3/3 gate per R-T11-02). Read-only: it never launches CI or repairs.
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const inCohort = (task, cohort) => Date.parse(task.startedAt) >= Date.parse(cohort.start) && Date.parse(task.startedAt) < Date.parse(cohort.end)

function attemptBound(events) {
  const sessions = ofKind(events, 'session')
  return { count: ofKind(events, 'attempt-start').length,
    bound: sessions.length > 0 && sessions.every(session => session.historyComplete) ? 'exact' : 'at-least' }
}

function milestones(events, outcome) {
  return { start: ofKind(events, 'task-start')[0].eventTime, firstPr: ofKind(events, 'pr-link')[0]?.eventTime ?? null,
    firstVerification: outcome.priorClaims[0]?.verifiedAt ?? outcome.gate.verifiedAt ?? null,
    termination: ofKind(events, 'task-end')[0]?.eventTime ?? null }
}

function trackATask({ task, events }) {
  const outcome = taskOutcome(events, task.obligation)
  return { taskKey: task.taskKey, owner: task.owner, startedAt: task.startedAt, ...outcome,
    attempts: attemptBound(events), milestones: milestones(events, outcome) }
}

const percent = share => (share.state === 'available' ? `${Math.round(share.value * 100)}%` : 'unavailable')

function card(outcomes) {
  return [`S ${outcomes.S} · V ${outcomes.V} · U ${outcomes.U} · P ${outcomes.P} · V/S ${percent(outcomes.verifiedShare)}`,
    `pending: blocked ${outcomes.pending.blocked}, flaky ${outcomes.pending.flaky}, ` +
      `rerun failed ${outcomes.pending.rerunFailed}, no failed test ${outcomes.pending.noFailedTest}, ` +
      `unknown ${outcomes.pending.unknown}; ` +
      'results among recorded tasks only'].join('\n')
}

function falseFixes(tasks) {
  return { confirmedTasks: tasks.filter(task => task.falseFix.confirmed).length,
    everVerified: tasks.filter(task => task.disposition === 'V' || task.priorClaims.length > 0).length,
    ignored: tasks.flatMap(task => task.falseFix.ignored) }
}

export function trackAView(taskEvents, cohort) {
  const members = taskEvents.filter(({ task }) => inCohort(task, cohort))
  const tasks = members.map(trackATask)
  const outcomes = outcomeSummary(tasks)
  const usage = countedUsage(members.flatMap(({ events }) => ofKind(events, 'usage')))
  const totals = resourceTotals(usage)
  return { cohort, tasks, outcomes, firstAttemptRate: firstAttemptRate(tasks), falseFixes: falseFixes(tasks),
    resources: { totals, humanMinutes: totals['human-minutes'] ?? { state: 'unknown' },
      costPerVerified: costPerVerified({ verified: outcomes.V, usage, complete: cohort.usageComplete === true }) },
    effects: { ci: 0, repairs: 0 }, card: card(outcomes) }
}
