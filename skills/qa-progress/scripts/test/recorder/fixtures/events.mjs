// Recorder events as the repair owner would emit them. Times are synthetic.
const at = minute => `2026-10-15T10:${String(minute).padStart(2, '0')}:00+08:00`
export const OWNER = 'qa-wdio-fix-jobs'

export const event = (taskKey, eventId, kind, minute, fields = {}) =>
  ({ now: at(minute), actor: 'grok-fix-session', owner: OWNER, taskKey, eventId, kind, ...fields })

export const start = (taskKey, minute) => event(taskKey, 'start', 'task-start', minute,
  { obligation: { kind: 'wdio-job-failure', job: `${taskKey}_WDIO`, failedTc: 'TC1001', build: '812' } })

export const threeTaskDay = [
  start('LibraryHomePage', 0), start('ColorThemeDark', 1), start('GlobalSearch', 2),
  event('LibraryHomePage', 'session-root', 'session', 3, { sessionId: 's-1', parentSessionId: null, relation: 'root', historyComplete: true }),
  event('LibraryHomePage', 'attempt-1', 'attempt-start', 4, { attempt: 1, cause: 'initial', sessionId: 's-1' }),
  event('LibraryHomePage', 'diagnosis-1', 'contribution', 5, { attempt: 1, sessionId: 's-1', activity: 'diagnosis', contributor: 'human',
    summary: 'Human explained the grid leaks the previous test object.', evidenceRef: 'session:s-1:message:14' }),
  event('LibraryHomePage', 'commit-1', 'commit', 6, { attempt: 1, revision: 'c0ffee1' }),
  event('LibraryHomePage', 'ci-rerun-1', 'ci-rerun', 7, { attempt: 1 }),
  event('LibraryHomePage', 'candidate-1', 'candidate', 8, { attempt: 1, candidateRevision: 'c0ffee1' }),
  event('LibraryHomePage', 'attempt-2', 'attempt-start', 9, { attempt: 2, cause: 'evaluation-feedback', sessionId: 's-1' }),
  event('LibraryHomePage', 'candidate-2', 'candidate', 10, { attempt: 2, candidateRevision: 'c0ffee2' }),
  event('LibraryHomePage', 'pr-1', 'pr-link', 11, { repository: 'mstr-kiai/web-dossier', number: 201, relation: 'delivers' }),
  event('ColorThemeDark', 'session-root', 'session', 12, { sessionId: 's-2', parentSessionId: null, relation: 'root', historyComplete: true }),
  event('ColorThemeDark', 'attempt-1', 'attempt-start', 13, { attempt: 1, cause: 'initial', sessionId: 's-2' }),
  event('ColorThemeDark', 'interrupted-1', 'interruption', 14, { attempt: 1, reason: 'session-ended-before-pr' }),
  event('ColorThemeDark', 'session-resume', 'session', 15, { sessionId: 's-3', parentSessionId: 's-2', relation: 'resume', historyComplete: false }),
  event('ColorThemeDark', 'resume-1', 'resume', 16, { attempt: 1, sessionId: 's-3' }),
  event('ColorThemeDark', 'assignment', 'contribution', 17, { attempt: 1, sessionId: 's-3', activity: 'assignment', contributor: 'human',
    summary: 'Human asked to continue.', evidenceRef: 'session:s-3:message:1' }),
  event('GlobalSearch', 'session-root', 'session', 18, { sessionId: 's-4', parentSessionId: null, relation: 'root', historyComplete: true }),
  event('GlobalSearch', 'attempt-1', 'attempt-start', 19, { attempt: 1, cause: 'initial', sessionId: 's-4' }),
  event('GlobalSearch', 'end', 'task-end', 20, { disposition: 'no-code' }),
]

// One fix in roadmap shape (spec R-T11-01): roadmap fields ride on the existing kinds.
const CLEAN_RUN = { result: 'pass', retries: 0, visibleFailures: 0 }
export const roadmapStart = (taskKey, minute) => ({ ...start(taskKey, minute), specFile: 'specs/library/home.spec.js',
  errorType: 'locator', errorExcerpt: 'element (".share-btn") not displayed after 10000ms', automationCommit: 'a1b2c3d',
  productBuild: '11.5.0100', jenkinsBuildUrl: `<jenkins>/job/${taskKey}_WDIO/812` })
export const roadmapAttempt = (taskKey, minute, attempt = 1) => event(taskKey, `attempt-${attempt}`, 'attempt-start', minute,
  { attempt, cause: attempt === 1 ? 'initial' : 'evaluation-feedback', model: 'model-x', effort: 'high' })
export const roadmapCandidate = (taskKey, minute, attempt = 1) => event(taskKey, `candidate-${attempt}`, 'candidate', minute,
  { attempt, candidateRevision: `${taskKey}-c${attempt}`, filesTouched: 1, linesAdded: 2, linesRemoved: 2, patchDigest: `sha256:${taskKey}-${attempt}` })
export const roadmapBatch = (taskKey, minute, attempt = 1, fields = {}) => event(taskKey, `batch-${attempt}`, 'rerun-batch', minute,
  { candidateRevision: `${taskKey}-c${attempt}`, configuration: { tests: ['TC1001'], build: '11.5.0100', environment: 'library-qa-1' },
    runs: [CLEAN_RUN, CLEAN_RUN, CLEAN_RUN], siblingResult: 'pass', receiptRef: `rerun:${taskKey}:${attempt}`, ...fields })
export const roadmapScan = (taskKey, minute, attempt = 1, fields = {}) => event(taskKey, `scan-${attempt}`, 'safety-scan', minute,
  { candidateRevision: `${taskKey}-c${attempt}`, flags: ['test_skipped'], scannerVersion: 'diff-scan/fixture',
    patchDigest: `sha256:${taskKey}-${attempt}`, ...fields })
export const roadmapUsage = (taskKey, minute, category, amount, fields = {}) => event(taskKey, `usage-${category}`, 'usage', minute,
  { meterId: 'fix-session', usageId: `${taskKey}-${category}`, allocation: { task: taskKey }, category, amount, status: 'reported',
    cumulative: false, unit: category, ...fields })
