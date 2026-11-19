// Builders for history tests: earlier run folders (review-summary.json + case files +
// hand results) written under a temp data root, all contract-valid.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolved, slug } from '../../../../../lib/qa-review/index.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'

export const PROFILE = Object.freeze({ id: 'reporteditor', timeZone: 'Asia/Shanghai' })
export const JOB = 'Cluster_WDIO'
export const SPEC = 'tests/wdio/specs/a.spec.js'
export const HELPER = 'tests/wdio/pageObjects/P.js'

/** A Case of `runId` for `tcId` at `commit` (versions overridable), spec + one helper as spec-source evidence. */
export const caseAt = ({ runId, tcId, commit, signature = 'aaaa1111', library = '11.6.1200.01281', iServer = '11.6.1200.0104', decision = null }) => {
  const base = makeCase({ job: JOB, n: 12, tcId, title: 'Grid renders', signature })
  return {
    ...base,
    caseId: `${runId}:${base.caseKey}`,
    spec: resolved(SPEC, 'console:L9'),
    server: { libraryVersion: resolved(library, 'console:L3'), iServerVersion: resolved(iServer, 'console:L4') },
    testRepo: { ...base.testRepo, commit: commit ? resolved(commit, 'console:L2') : base.testRepo.commit },
    evidence: [
      { kind: 'spec-source', path: `evidence/_spec/${(commit ?? '0').slice(0, 8)}/${SPEC}`, url: null, sha256: 'a'.repeat(64) },
      { kind: 'spec-source', path: `evidence/_spec/${(commit ?? '0').slice(0, 8)}/${HELPER}`, url: null, sha256: 'b'.repeat(64) },
    ],
    decision,
    prose: decision ? { notes: 'n', steps: [], expect: '', actual: '', authoredBy: 'rule:R-X' } : null,
  }
}

const job = (name) => ({
  kind: 'JobSnapshot', source: 'ReportEditor', job: name, url: `http://j.test/job/${name}/`, state: 'failed',
  lastBuild: null, assessedBuild: null, olderCompleted: false, notAssessedReason: null,
})

const entryOf = (kase, cls, decidedBy, knownRef = null) => ({
  caseId: kase.caseId, caseKey: kase.caseKey, tcId: kase.tcId, job: kase.job, build: kase.build.number,
  class: cls, knownRef, decidedBy, card: 'c1', handTo: null,
})

/** A valid RunSummary listing `calls` ([{ kase, cls, decidedBy, knownRef }]). */
export const summaryOf = (runId, calls) => {
  const [profile, rest] = runId.split(':')
  return {
    apiVersion: 'qa-review/v1', kind: 'RunSummary', runId, profile, adapter: 'wdio-jenkins', reviewDate: rest.slice(0, 10),
    timeZone: 'Asia/Shanghai', generatedAt: `${rest.slice(0, 10)}T02:00:00Z`, sources: [], environment: {},
    counts: { overall: 1, passed: 0, failed: 1, unstable: 0, notAssessed: 0, running: 0 }, jobs: [job(JOB)],
    cases: calls.map((c) => entryOf(c.kase, c.cls, c.decidedBy, c.knownRef)), patternNotes: [], quality: {}, phases: [],
    handoff: { qaTest: [], fix: [], diagnose: [], jira: [] }, rendered: { html: 'report.html', sha256: 'c'.repeat(64) },
  }
}

const writeJson = (path, value) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** Writes one earlier run folder: summary, the calls' case files, and hand results. */
export const writeRun = (dataRoot, folder, { summary, cases = [], hand = [] }) => {
  const dir = join(dataRoot, 'output', 'automation-review', PROFILE.id, folder)
  if (summary) writeJson(join(dir, 'review-summary.json'), summary)
  cases.forEach((c) => writeJson(join(dir, 'cases', `${slug(c.caseId)}.json`), c))
  hand.forEach((h) => writeJson(join(dir, 'hand', `${slug(h.caseId)}.json`), h))
  return dir
}

export const writeOutcomes = (dataRoot, lines) => {
  const path = join(dataRoot, 'output', 'automation-review', 'registry', 'outcomes.jsonl')
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
}

/** A final hand record as hand-resume writes it (kind HandResult). */
export const handFile = (caseId, verdict, when, extra = {}) => ({
  apiVersion: 'automation-review/v1', kind: 'HandResult', caseId, verdict, class: verdict.startsWith('FAIL') ? verdict.slice(5) : null, attempts: [], actionsPerformed: [], notes: '', when, ...extra,
})
