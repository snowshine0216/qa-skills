// A small synthetic run: a MultiJob parent with a gathered child, a cluster of three TCs
// sharing a signature, an unstable job, a passed, a disabled and a running job. Cases are
// undecided (decision null), as T4 extract leaves them.
import { jobLevelTcId, resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'

const J = 'http://jenkins.test:8080'
const TS = Date.parse('2026-11-18T01:00:00Z')
export const RUN_ID = 'synth:2026-11-18'

export const syntheticProfile = Object.freeze({
  id: 'synth',
  title: 'Synth',
  adapter: 'wdio-jenkins',
  timeZone: 'Asia/Shanghai',
  sources: [{ kind: 'jenkins-view', name: 'ViewA' }],
  testRepo: { branch: 'm2021' },
  spectre: { baseUrl: 'http://spectre.test:3000' },
})

const buildOf = (job, n, result) => ({ number: n, url: `${J}/job/${job}/${n}/`, timestamp: TS, result })

const snap = (job, state, n, result, extra = {}) => ({
  kind: 'JobSnapshot', source: 'ViewA', job, url: `${J}/job/${job}/`, state,
  lastBuild: n ? { ...buildOf(job, n, result), building: false } : null,
  assessedBuild: n ? buildOf(job, n, result) : null,
  olderCompleted: false, notAssessedReason: null, ...extra,
})

export const syntheticSnapshots = () => [
  snap('Parent_MultiJob', 'failed', 9, 'FAILURE'),
  snap('Cluster_WDIO', 'failed', 12, 'FAILURE'),
  snap('Unstable_WDIO', 'unstable', 5, 'UNSTABLE'),
  snap('Green_WDIO', 'passed', 3, 'SUCCESS'),
  snap('Off_WDIO', 'disabled', null, null, { notAssessedReason: 'disabled' }),
  { ...snap('Busy_WDIO', 'running', null, null, { notAssessedReason: 'no completed build' }),
    lastBuild: { ...buildOf('Busy_WDIO', 1, null), building: true } },
]

const SPEC = 'tests/wdio/specs/a.spec.js'
const pw = (value) => (value === undefined ? unresolved('no password', { secret: true }) : resolved(value, 'console:L5', { secret: true }))

/** A valid, undecided Case. `over` replaces top-level keys. */
export const makeCase = ({ job, n, tcId, title, signature, excerpt = '[0-0] Error: boom', over = {} }) => {
  const url = `${J}/job/${job}/${n}/`
  const key = `wdio-jenkins:${job}:${tcId}`
  const reason = 'need spec source (not read yet)'
  return {
    apiVersion: 'qa-review/v1', kind: 'Case', caseId: `${RUN_ID}:${key}`, caseKey: key, tcId, job, source: 'ViewA',
    build: { number: n, url, consoleUrl: `${url}console`, consoleTextUrl: `${url}consoleText`, timestamp: '2026-11-18T01:00:00Z' },
    title: title === undefined ? unresolved('no Failed Detail entry for this TC') : resolved(title, 'console:L10'),
    spec: resolved(SPEC, 'console:L9'),
    account: { user: unresolved(reason), password: pw(''), ciUser: resolved('ci', 'console:L5'), webServerUser: resolved('admin', 'console:L5') },
    baseUrl: resolved('https://lib.test/MicroStrategyLibrary/', 'console:L5'),
    project: { name: unresolved(reason), guid: unresolved(reason) },
    object: { name: unresolved(reason), guid: unresolved(reason) },
    openUrl: unresolved('need project.guid, object.guid'),
    server: { libraryVersion: resolved('11.6.1200.01281', 'console:L3'), iServerVersion: resolved('11.6.1200.0104', 'console:L4') },
    testRepo: { repo: unresolved('test repo remote not parsed yet'), commit: resolved('0123456789abcdef0123456789abcdef01234567', 'console:L2') },
    actions: unresolved(reason), expected: unresolved(reason), actual: unresolved('not extracted yet (judgment)'),
    excerpt,
    attempts: [{ n: 1, outcome: 'failed', message: 'Error: boom' }, { n: 2, outcome: 'failed', message: 'Error: boom' }],
    signals: [], signature, cluster: `${job}#${n}:${signature}`, evidence: [],
    decision: null, prose: null, hand: null,
    ...over,
  }
}

const parentReason = 'MultiJob parent: failed children Child_WDIO #40, Other_WDIO #7, Cluster_WDIO #12'

export const syntheticCases = () => [
  makeCase({ job: 'Parent_MultiJob', n: 9, tcId: jobLevelTcId('Parent_MultiJob'), signature: 'e0e0e0e0', excerpt: 'Build Child_WDIO #40 completed: FAILURE',
    over: { title: unresolved(parentReason), spec: unresolved(parentReason) } }),
  makeCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_01', title: 'Grid renders', signature: 'aaaa1111' }),
  makeCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_02', title: 'Grid renders again', signature: 'aaaa1111' }),
  makeCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_03', title: 'Grid renders thrice', signature: 'aaaa1111' }),
  makeCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1002', title: 'Menu opens', signature: 'bbbb2222',
    excerpt: '[0-0] Error: expected <div> at <Jasmine>\n    at UserContext.<anonymous> (a.spec.js:12)' }),
  makeCase({ job: 'Unstable_WDIO', n: 5, tcId: 'BCIN-5_01', title: 'Panel docks', signature: 'cccc3333' }),
  makeCase({ job: 'Child_WDIO', n: 40, tcId: 'TC2001', title: 'Child check', signature: 'dddd4444' }),
]

export const syntheticRun = () => ({
  runId: RUN_ID,
  reviewDate: '2026-11-18',
  timeZone: 'Asia/Shanghai',
  phases: [
    { name: 'gather', startedAt: '2026-11-18T02:00:00Z', endedAt: '2026-11-18T02:01:00Z' },
    { name: 'extract', startedAt: '2026-11-18T02:01:00Z', endedAt: '2026-11-18T02:01:05Z' },
  ],
  gather: {
    children: [
      { job: 'Child_WDIO', number: 40, parent: 'Parent_MultiJob#9', gathered: true },
      { job: 'Other_WDIO', number: 7, parent: 'Parent_MultiJob#9', gathered: false, skipped: 'reviewed in profile reporteditor' },
      { job: 'Cluster_WDIO', number: 12, parent: 'Parent_MultiJob#9', gathered: false, skipped: 'job is in a source view' },
    ],
    childBuilds: [{ job: 'Child_WDIO', source: 'ViewA', parent: 'Parent_MultiJob#9', build: buildOf('Child_WDIO', 40, 'FAILURE') }],
  },
})

export const syntheticInput = (extra = {}) => ({
  profile: syntheticProfile,
  run: syntheticRun(),
  snapshots: syntheticSnapshots(),
  cases: syntheticCases(),
  qe: undefined,
  times: { startedAt: '2026-11-18T02:01:05Z', endedAt: '2026-11-18T02:01:06Z' },
  ...extra,
})
