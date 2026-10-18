import { SUBSTANTIVE_ACTIVITIES } from './contract.mjs'

// Pure task projection from recorder events (AC10-AC12).
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const byTime = (left, right) => Date.parse(left.eventTime) - Date.parse(right.eventTime)

function lifecycle(events) {
  const end = ofKind(events, 'task-end').at(-1)
  if (end) return { state: 'ended', disposition: end.disposition }
  const last = [...ofKind(events, 'interruption'), ...ofKind(events, 'resume')].sort(byTime).at(-1)
  return { state: last?.kind === 'interruption' ? 'interrupted' : 'in-progress', disposition: null }
}

function contributionMode(events) {
  const contributions = ofKind(events, 'contribution').map(event => ({ activity: event.activity, contributor: event.contributor,
    substantive: SUBSTANTIVE_ACTIVITIES.includes(event.activity), summary: event.summary, evidenceRef: event.evidenceRef,
    attempt: event.attempt, sessionId: event.sessionId, eventTime: event.eventTime }))
  const sessions = ofKind(events, 'session')
  if (contributions.some(item => item.substantive && ['human', 'joint'].includes(item.contributor))) {
    return { mode: 'co-work', modeReason: 'substantive-human-input', contributions }
  }
  if (sessions.length === 0 || sessions.some(session => !session.historyComplete)) {
    return { mode: 'unknown', modeReason: 'incomplete-session-history', contributions }
  }
  return { mode: 'autonomous', modeReason: 'complete-session-history-without-substantive-human-input', contributions }
}

export function taskView(events) {
  const sorted = [...events].sort(byTime)
  const start = ofKind(sorted, 'task-start')[0]
  const attempts = ofKind(sorted, 'attempt-start')
  return { owner: start.owner, taskKey: start.taskKey, obligation: start.obligation, startedAt: start.eventTime,
    ...lifecycle(sorted), attempts: { count: attempts.length, causes: attempts.map(event => event.cause) },
    candidates: ofKind(sorted, 'candidate').map(({ attempt, candidateRevision }) => ({ attempt, candidateRevision })),
    interruptions: ofKind(sorted, 'interruption').length,
    prs: ofKind(sorted, 'pr-link').map(({ repository, number, relation }) => ({ repository, number, relation })),
    ...contributionMode(sorted) }
}

const STATES = ['ended', 'interrupted', 'in-progress']

export function repairTasksView(tasks) {
  return { tasks, started: { count: tasks.length,
    byState: Object.fromEntries(STATES.map(state => [state, tasks.filter(item => item.state === state).length])) },
  limits: 'Starts are recorded owner invocations; PR discovery never adds a start.' }
}
