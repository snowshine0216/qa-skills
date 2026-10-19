import { event, start } from '../../recorder/fixtures/events.mjs'

// Real-shaped repair evidence for one start cohort. Every receipt is synthetic.
const CONFIG = { tests: ['TC1001'], build: 'web-dossier@c1', environment: 'library-qa-1' }
const CLEAN_RUN = { result: 'pass', retries: 0, visibleFailures: 0 }
const CLEAN_BATCH = [CLEAN_RUN, CLEAN_RUN, CLEAN_RUN]
export const runsWith = changes => CLEAN_BATCH.map((run, index) => ({ ...run, ...changes[index] }))

export const localRun = (task, id, minute, fields = {}) => event(task, id, 'local-execution', minute,
  { attempt: 1, candidateRevision: `${task}-c1`, configuration: CONFIG, result: 'pass', retries: 0, visibleFailures: 0,
    receiptRef: `local:${task}:${id}`, ...fields })
export const rerunBatch = (task, id, minute, fields = {}) => event(task, id, 'rerun-batch', minute,
  { candidateRevision: `${task}-c1`, configuration: CONFIG, runs: CLEAN_BATCH, siblingResult: 'pass',
    receiptRef: `rerun:${task}:${id}`, ...fields })
const candidate = (task, minute, revision = `${task}-c1`, attempt = 1) =>
  event(task, `candidate-${revision}`, 'candidate', minute, { attempt, candidateRevision: revision })
const attempt = (task, minute, number = 1, cause = 'initial') => event(task, `attempt-${number}`, 'attempt-start', minute, { attempt: number, cause })
const completeSession = (task, minute) => event(task, 'session', 'session', minute,
  { sessionId: `s-${task}`, parentSessionId: null, relation: 'root', historyComplete: true })

const candidateTask = (task, minute) => [start(task, minute), completeSession(task, minute), attempt(task, minute), candidate(task, minute)]
export const verifiedTask = (task, minute) => [...candidateTask(task, minute), rerunBatch(task, 'batch-1', minute)]

const ended = (task, minute, disposition) => [start(task, minute), attempt(task, minute), event(task, 'end', 'task-end', minute, { disposition })]
const pending = (task, minute) => [start(task, minute), attempt(task, minute), candidate(task, minute)]

export const tenStartCohort = [
  ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6'].flatMap((task, index) => verifiedTask(task, index)),
  ...ended('U1', 10, 'failed'), ...ended('U2', 11, 'no-pr'),
  ...pending('P1', 12),
  start('P2', 13), attempt('P2', 13), event('P2', 'blocked', 'blocked', 13, { reason: 'library environment unavailable' }),
]

const batchTask = (task, minute, fields) => [...candidateTask(task, minute), rerunBatch(task, 'batch-1', minute, fields)]

export const rerunGateCases = [
  ...batchTask('Flaky', 20, { runs: runsWith([{}, {}, { result: 'fail', visibleFailures: 1 }]) }),
  ...batchTask('Retried', 21, { runs: runsWith([{ retries: 1 }]) }),
  ...batchTask('VisibleFailure', 22, { runs: runsWith([{}, { visibleFailures: 1 }]) }),
  ...batchTask('Failed', 23, { runs: runsWith([{ result: 'fail', visibleFailures: 1 }, { result: 'fail', visibleFailures: 2 }]) }),
  ...batchTask('SiblingBroken', 24, { siblingResult: 'fail' }),
  ...verifiedTask('Stale', 25), candidate('Stale', 26, 'Stale-c2', 1),
  ...candidateTask('TwoLocalRuns', 27), localRun('TwoLocalRuns', 'local-1', 27), localRun('TwoLocalRuns', 'local-2', 27),
  ...batchTask('WrongTests', 28, { configuration: { ...CONFIG, tests: ['TC2002'] } }),
]

const withObligation = (events, obligation) =>
  events.map(item => (item.kind === 'task-start' ? { ...item, obligation } : item))
const specFailure = { kind: 'wdio-spec-failure', job: 'Spec_WDIO', build: '812' }
const jobFailure = failedTcs => ({ kind: 'wdio-job-failure', job: 'Job_WDIO', failedTcs, build: '812' })
const batchOn = tests => ({ configuration: { ...CONFIG, tests } })

export const failedTestCases = [
  ...withObligation(batchTask('NoFailedTest', 40, batchOn(['TC2002'])), specFailure),
  ...withObligation(batchTask('MisspelledFailedTest', 41, batchOn(['TC2002'])), { ...specFailure, failedTC: 'TC1001' }),
  ...withObligation(batchTask('AllListed', 42, batchOn(['TC1001', 'TC1002', 'TC3003'])), jobFailure(['TC1001', 'TC1002'])),
  ...withObligation(batchTask('OneListedMissing', 43, batchOn(['TC1001'])), jobFailure(['TC1001', 'TC1002'])),
]

const bothFields = { ...jobFailure(['TC1001']), failedTc: 'TC9' }

// Both fields set and disagreeing: the batch must rerun their union (M4).
export const failedTestUnionCases = [
  ...withObligation(batchTask('DisagreeOneRerun', 44, batchOn(['TC1001'])), bothFields),
  ...withObligation(batchTask('DisagreeBothRerun', 45, batchOn(['TC1001', 'TC9'])), bothFields),
  ...withObligation(batchTask('LegacyNullFailedTest', 46, batchOn(['TC2002'])), { ...specFailure, failedTc: null }),
]

export const gateCases = [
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
