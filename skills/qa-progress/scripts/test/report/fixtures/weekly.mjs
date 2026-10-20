import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runQaProgressCli } from '../../../lib/core/cli.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'

// Synthetic fix sessions for the week of 2026-10-12 (Asia/Shanghai). Nothing here is real data.
const OWNER = 'qa-wdio-fix-jobs'
const CLEAN_RUN = { result: 'pass', retries: 0, visibleFailures: 0 }
export const SOURCES = [{ sourceId: 'customer-rca' }]

const event = (taskKey, eventId, kind, now, fields = {}) =>
  ({ now, actor: 'grok-fix-session', owner: OWNER, taskKey, eventId, kind, ...fields })
const start = (taskKey, now) => event(taskKey, 'start', 'task-start', now,
  { obligation: { kind: 'wdio-job-failure', job: `${taskKey}_WDIO`, failedTc: 'TC1001', build: '812' } })
const attempt = (taskKey, now) => event(taskKey, 'attempt-1', 'attempt-start', now, { attempt: 1, cause: 'initial' })
const usage = (taskKey, now, category, amount) => event(taskKey, `usage-${category}`, 'usage', now,
  { meterId: 'fix-session', usageId: `${taskKey}-${category}`, allocation: { task: taskKey }, category, amount,
    status: 'reported', cumulative: false, unit: category })

const at = (day, minute) => `2026-10-${day}T10:0${minute}:00+08:00`

// A fix with a candidate that still waits for its rerun batch.
export const candidateFix = (taskKey, day) => [start(taskKey, at(day, 0)), attempt(taskKey, at(day, 1)),
  event(taskKey, 'candidate-1', 'candidate', at(day, 2), { attempt: 1, candidateRevision: `${taskKey}-c1` })]

// A clean 3/3 batch on the candidate; eventTime may differ from the recording time.
export const rerunBatch = (taskKey, now, eventTime = now) => ({ ...event(taskKey, 'batch-1', 'rerun-batch', now,
  { candidateRevision: `${taskKey}-c1`, configuration: { tests: ['TC1001'], build: 'web-dossier@c1', environment: 'library-qa-1' },
    runs: [CLEAN_RUN, CLEAN_RUN, CLEAN_RUN], siblingResult: 'pass', receiptRef: `rerun:${taskKey}:1` }), eventTime })

// The diff scan of the first candidate (T11-02); 'none' is an explicit clean scan.
export const safetyScan = (taskKey, day) => event(taskKey, 'scan-1', 'safety-scan', at(day, 3),
  { candidateRevision: `${taskKey}-c1`, flags: 'none', scannerVersion: 'diff-scan/fixture', patchDigest: `sha256:${taskKey}-1` })

// A fix that reached 3/3 with turns and tokens reported, but no reported cost.
export const gatedFix = (taskKey, day) => [...candidateFix(taskKey, day), rerunBatch(taskKey, at(day, 3)),
  usage(taskKey, at(day, 4), 'turns', 12), usage(taskKey, at(day, 4), 'input-tokens', 90000),
  usage(taskKey, at(day, 4), 'output-tokens', 4000)]

// The same fix with the rest of what `grok usage` reports: turnCount as user-turns and the reported cost.
export const meteredFix = (taskKey, day) => [...gatedFix(taskKey, day), usage(taskKey, at(day, 4), 'user-turns', 3),
  { ...usage(taskKey, at(day, 4), 'cost-usd', 0.42), unit: 'USD', costSource: 'reported', costModel: 'grok-fixture-model' }]

// A fix still in progress: started, one attempt, no candidate and no usage.
export const openFix = (taskKey, day) => [start(taskKey, `2026-10-${day}T11:00:00+08:00`),
  attempt(taskKey, `2026-10-${day}T11:01:00+08:00`)]

export const lateStart = (taskKey, eventTime, now) => ({ ...start(taskKey, now), eventTime })

// The owner's answer through review-fix. The approved reviewer is a synthetic id injected here, never the machine's own config.
export const REVIEWER = 'synthetic-reviewer'
const reviewerConfig = () => ({ env: { ...process.env, QA_PROGRESS_APPROVED_REVIEWER: REVIEWER }, localConfig: () => ({}) })
export const verdict = (taskKey, day, fields = {}) => ({ now: at(day, 5), actor: REVIEWER, owner: OWNER, taskKey,
  candidateRevision: `${taskKey}-c1`, expectedRevision: null, reviewer: REVIEWER, verdict: 'accepted', rootCause: 'locator',
  fixQuality: 'same_as_i_would', reviewSeconds: 40, sourceRef: 'chat:synthetic-thread/message-1', ...fields })

// A newer candidate after a review: the review chain resets and the fix waits for a verdict again.
export const secondCandidate = (taskKey, day) => event(taskKey, 'candidate-2', 'candidate', at(day, 6),
  { attempt: 1, candidateRevision: `${taskKey}-c2` })

export function reportSpace() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'qa-progress-report-'))
  const store = join(root, 'store')
  let sequence = 0
  const file = value => { sequence += 1; const path = join(root, `input-${sequence}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  async function record(events) {
    for (const item of events) {
      const result = await runQaProgressCli(['record', '--input', file(item), '--fixture-root', store])
      if (result.exitCode !== 0) throw new Error(`fixture event refused: ${item.taskKey}/${item.eventId}`)
    }
  }
  async function review(answers) {
    for (const answer of answers) {
      const result = await runQaProgressCli(['review-fix', '--input', file(answer), '--fixture-root', store], reviewerConfig())
      if (result.exitCode !== 0) throw new Error(`fixture review refused: ${answer.taskKey} ${result.error}`)
    }
  }
  const report = (asOf, { now = '2026-10-19T09:00:00+08:00', period = 'week', sources = SOURCES } = {}) =>
    runQaProgressCli(['report', '--input', file({ actor: 'qa-progress-reporter', now, sources }), '--fixture-root', store,
      '--period', period, '--as-of', asOf])
  const collect = (request, sourcePackage) => runQaProgressCli(['collect', '--input', file(request), '--fixture-root', store,
    '--source-package', file(sourcePackage)])
  const cli = argv => runQaProgressCli(argv.map(value => (typeof value === 'object' ? file(value) : value)))
  const evidenceStore = () => createEvidenceStore({ fixtureRoot: store, env: process.env, collection: 'progress' })
  // Test-only tampering: a later revision of a stored record, to prove readers pin revisions.
  async function appendRevision(id, change) {
    const current = await evidenceStore().read(id)
    await evidenceStore().append({ id, kind: current.kind, sourceKey: `${current.sourceKey}:tampered`, payload: change(current.snapshot),
      expectedRevision: current.revisionId, actor: 'test-tamper', recordedAt: '2026-10-17T08:00:00+08:00' })
  }
  const readStored = id => evidenceStore().read(id)
  return { root, store, record, review, report, collect, cli, readStored, appendRevision, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
