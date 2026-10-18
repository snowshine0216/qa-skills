import { event, start } from '../../recorder/fixtures/events.mjs'

// Real-shaped repair evidence for one start cohort. Every receipt is synthetic.
const CONFIG = { tests: ['TC1001'], build: 'web-dossier@c1', environment: 'library-qa-1' }
export const localRun = (task, id, minute, fields = {}) => event(task, id, 'local-execution', minute,
  { attempt: 1, candidateRevision: `${task}-c1`, configuration: CONFIG, result: 'pass', retries: 0, visibleFailures: 0,
    receiptRef: `local:${task}:${id}`, ...fields })
const candidate = (task, minute, revision = `${task}-c1`, attempt = 1) =>
  event(task, `candidate-${revision}`, 'candidate', minute, { attempt, candidateRevision: revision })
const attempt = (task, minute, number = 1, cause = 'initial') => event(task, `attempt-${number}`, 'attempt-start', minute, { attempt: number, cause })
const completeSession = (task, minute) => event(task, 'session', 'session', minute,
  { sessionId: `s-${task}`, parentSessionId: null, relation: 'root', historyComplete: true })

export function verifiedTask(task, minute) {
  return [start(task, minute), completeSession(task, minute), attempt(task, minute), candidate(task, minute),
    localRun(task, 'local-1', minute), localRun(task, 'local-2', minute)]
}

const ended = (task, minute, disposition) => [start(task, minute), attempt(task, minute), event(task, 'end', 'task-end', minute, { disposition })]
const pending = (task, minute) => [start(task, minute), attempt(task, minute), candidate(task, minute), localRun(task, 'local-1', minute)]

export const tenStartCohort = [
  ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].flatMap((task, index) => verifiedTask(task, index)),
  ...ended('U1', 10, 'failed'), ...ended('U2', 11, 'no-pr'),
  ...pending('P1', 12),
  start('P2', 13), attempt('P2', 13), event('P2', 'blocked', 'blocked', 13, { reason: 'library environment unavailable' }),
]

export const gateCases = [
  ...verifiedTask('Retried', 20).slice(0, 5), localRun('Retried', 'local-2', 20, { retries: 1 }),
  ...verifiedTask('Stale', 21), candidate('Stale', 25, 'Stale-c2', 1),
  ...verifiedTask('Exception', 22), event('Exception', 'exception', 'semantic-exception', 22,
    { candidateRevision: 'Exception-c1', state: 'unresolved', reviewRef: 'review:assertion-change' }),
  ...verifiedTask('Shared', 23).map(item => item.kind === 'task-start' ? { ...item, obligation: { ...item.obligation, sharedChange: true } } : item),
  event('Shared', 'premerge', 'premerge-evidence', 23, { candidateRevision: 'Shared-c1', result: 'pass', association: 'status-only',
    scope: 'complete', receiptRef: 'ci:status:only' }),
]

export const falseFix = [
  ...verifiedTask('FalseFix', 30),
  event('FalseFix', 'review-1', 'false-fix-review', 31, { finding: 'weakened-assertion', reviewed: true, reviewRef: 'review:weakened' }),
  event('FalseFix', 'review-0', 'false-fix-review', 31, { finding: 'suspicion', reviewed: false, reviewRef: 'chat:maybe' }),
]

export const usage = [
  event('V1', 'usage-shared', 'usage', 40, { meterId: 'm-1', usageId: 'u-shared', allocation: { sharedBucket: 'b-1', tasks: ['V1', 'V2'] },
    category: 'input-tokens', amount: 10, status: 'reported', cumulative: false, unit: 'tokens' }),
  event('V1', 'usage-cum-1', 'usage', 41, { meterId: 'm-2', usageId: 'u-c1', allocation: { task: 'V1' }, category: 'output-tokens',
    amount: 40, status: 'reported', cumulative: true, unit: 'tokens' }),
  event('V1', 'usage-cum-2', 'usage', 42, { meterId: 'm-2', usageId: 'u-c2', allocation: { task: 'V1' }, category: 'output-tokens',
    amount: 70, status: 'reported', cumulative: true, unit: 'tokens' }),
  event('V1', 'usage-tools', 'usage', 43, { meterId: 'm-3', usageId: 'u-t', allocation: { task: 'V1' }, category: 'tool-calls',
    amount: 9, status: 'reported', cumulative: false, unit: 'calls' }),
  event('V1', 'usage-turns', 'usage', 44, { meterId: 'm-3', usageId: 'u-turn', allocation: { task: 'V1' }, category: 'turns',
    amount: 3, status: 'reported', cumulative: false, unit: 'turns' }),
]
