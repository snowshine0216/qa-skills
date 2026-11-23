// buildHistory: integration over a temp data root (earlier run folders, outcomes.jsonl) and a
// temp git repo for logPaths; plus the pure assembly edge cases.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateCase, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { createGitIo } from '../../lib/io/gitIo.mjs'
import { buildHistory, historyRecord } from '../../lib/runstate/history.mjs'
import { HELPER, PROFILE, SPEC, caseAt, handFile, summaryOf, writeOutcomes, writeRun } from './historyFixtures.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()
const commitFile = (repo, path, text) => {
  mkdirSync(join(repo, path, '..'), { recursive: true })
  writeFileSync(join(repo, path), text)
  git(repo, 'add', '-A')
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', path)
  return git(repo, 'rev-parse', 'HEAD')
}

const CURRENT = 'reporteditor:2026-11-18-3'
const RUN_A = 'reporteditor:2026-11-10'
const RUN_B = 'reporteditor:2026-11-18'
let root, repo, c1, c2, c3

const decidedBy = (cls) => ({
  class: cls, knownRef: null, decidedBy: 'rule:R-X', prior: null, rulesFired: ['R-X'], llm: null, guardrails: [], handTo: null,
  couldBeProduct: false, doubt: null, versions: { pack: '0a1b2c3d', judge: null, synth: null, model: null }, decidedAt: '2026-11-10T02:00:00Z',
})

// 10 bounded git calls (SMALL_BINARY_TIMEOUT_MS each) plus setup headroom (spawn-timeout-budget gate).
const SETUP_BUDGET_MS = 60000

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'ar-history-'))
  repo = join(root, 'repo')
  mkdirSync(repo)
  git(repo, 'init', '-q', '-b', 'm2021')
  c1 = commitFile(repo, SPEC, 'it("[BCIN-1_01] a", () => {})\n')
  c2 = commitFile(repo, HELPER, 'export const p = 1\n')
  c3 = commitFile(repo, 'tests/wdio/other.js', 'x\n')

  const a1 = caseAt({ runId: RUN_A, tcId: 'BCIN-1_01', commit: c1, decision: decidedBy('SCRIPT') })
  writeRun(root, '2026-11-10', {
    summary: summaryOf(RUN_A, [{ kase: a1, cls: 'SCRIPT', decidedBy: 'rule:R-X' }]),
    cases: [a1],
    hand: [handFile(a1.caseId, 'FAIL SCRIPT', '2026-11-11'), handFile(`${RUN_A}:wdio-jenkins:Cluster_WDIO:BCIN-1_09`, 'MAYBE', '2026-11-11')],
  })
  const b1 = caseAt({ runId: RUN_B, tcId: 'BCIN-1_01', commit: c2 })
  writeRun(root, '2026-11-18', { summary: summaryOf(RUN_B, [{ kase: b1, cls: 'NOT ASSESSED', decidedBy: null }]), cases: [b1] })
  writeRun(root, '2026-11-18-2', { summary: { ...summaryOf('reporteditor:2026-11-18-2', []), counts: { overall: 9 } } })
  writeRun(root, '2026-11-18-4', { summary: summaryOf('reporteditor:2026-11-18-4', [{ kase: caseAt({ runId: 'reporteditor:2026-11-18-4', tcId: 'BCIN-1_01', commit: c3 }), cls: 'SCRIPT', decidedBy: 'rule:R-X' }]) })
  writeRun(root, '2026-11-17', {}) // a run that never rendered: no summary, skipped silently
  writeOutcomes(root, [
    { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:BCIN-1_02', settles: null, event: 'hand-verdict',
      value: { verdict: 'FAIL PRODUCT', jira: 'BCIN-9' }, observedAt: '2026-11-17T08:00:00Z', source: { kind: 'person', ref: 'qe' } },
    { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:BCIN-1_02', settles: null, event: 'clearance', value: {}, observedAt: '2026-11-17T08:00:00Z', source: {} },
    'not json',
    { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:BCIN-1_01', settles: a1.caseId, event: 'clearance',
      value: { call: a1.caseId, callClass: 'SCRIPT', failRun: RUN_A, passRun: 'reporteditor:2026-11-12', failCommit: c1, passCommit: c2, specChanged: [HELPER],
        productVersion: { from: '11.6.1200.01281', to: '11.6.1200.01281' }, attribution: 'test-changed-only' },
      observedAt: '2026-11-12T05:00:00Z', source: { kind: 'review-run', ref: 'reporteditor:2026-11-12' } },
  ])
}, SETUP_BUDGET_MS)

afterAll(() => rmSync(root, { recursive: true, force: true }))

const currentCases = () => [
  caseAt({ runId: CURRENT, tcId: 'BCIN-1_01', commit: c3 }),
  caseAt({ runId: CURRENT, tcId: 'BCIN-1_02', commit: c3 }),
]

describe('fixtures', () => {
  it('earlier run files are contract-valid', () => {
    const a1 = caseAt({ runId: RUN_A, tcId: 'BCIN-1_01', commit: c1, decision: decidedBy('SCRIPT') })
    expect(validateRunSummary(summaryOf(RUN_A, [{ kase: a1, cls: 'SCRIPT', decidedBy: 'rule:R-X' }])).errors).toEqual([])
    expect(validateCase(a1).errors).toEqual([])
    expect(validateCase(currentCases()[0]).errors).toEqual([])
  })
})

describe('buildHistory (temp data root + temp git repo)', () => {
  const build = (io) => buildHistory({ cases: currentCases(), dataRoot: root, profile: PROFILE, runId: CURRENT, io })

  it('collects the earlier calls of this profile, latest first, with their facts', async () => {
    const h = await build({ git: createGitIo({ repoPath: repo }) })
    const e = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01']
    expect(e.calls.map((c) => c.runId)).toEqual([RUN_B, RUN_A])
    expect(e.calls[1]).toMatchObject({
      caseId: `${RUN_A}:wdio-jenkins:Cluster_WDIO:BCIN-1_01`, reviewDate: '2026-11-10', class: 'SCRIPT', knownRef: null, decidedBy: 'rule:R-X',
      signature: 'aaaa1111', build: 12, commit: c1, libraryVersion: '11.6.1200.01281', iServerVersion: '11.6.1200.0104',
      settlement: { by: 'hand', verdict: 'FAIL SCRIPT', when: '2026-11-11', ref: RUN_A },
    })
    expect(e.calls[0]).toMatchObject({ class: 'NOT ASSESSED', decidedBy: null, commit: c2, settlement: null })
    expect(h.runsRead).toEqual([RUN_B, RUN_A])
  })

  it('specChangedSince per call via git log over the spec + saved helper paths; the entry carries the latest call\'s', async () => {
    const h = await build({ git: createGitIo({ repoPath: repo }) })
    const e = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01']
    expect(e.calls[1].specChangedSince).toEqual([HELPER])
    expect(e.calls[0].specChangedSince).toEqual([])
    expect(e.specChangedSince).toEqual([])
    expect(e.productVersionSince).toEqual({ library: { from: '11.6.1200.01281', to: '11.6.1200.01281' }, iServer: { from: '11.6.1200.0104', to: '11.6.1200.0104' } })
  })

  it('hand results from earlier hand/*.json and outcomes.jsonl hand-verdict events', async () => {
    const h = await build({})
    expect(h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01'].hand).toEqual([
      { verdict: 'FAIL SCRIPT', when: '2026-11-11', class: 'SCRIPT', jira: null, knownRef: null, caseId: `${RUN_A}:wdio-jenkins:Cluster_WDIO:BCIN-1_01`, runId: RUN_A, source: 'hand-file' },
    ])
    expect(h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_02'].hand).toEqual([
      { verdict: 'FAIL PRODUCT', when: '2026-11-17', class: null, jira: 'BCIN-9', knownRef: null, caseId: null, runId: null, source: 'outcome', settles: null },
    ])
  })

  it('clearance events reach the history: on the call they name, with what they settle; the call is no longer open (T16)', async () => {
    const h = await build({})
    const e = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01']
    const a = e.calls.find((c) => c.runId === RUN_A)
    expect(a.clearance).toEqual({ attribution: 'test-changed-only', passRun: 'reporteditor:2026-11-12', observedAt: '2026-11-12T05:00:00Z', settles: 'correct-call' })
    expect(e.calls.find((c) => c.runId === RUN_B).clearance).toBeNull()
    expect(e.openCalls).toEqual([])
    expect(e.suspendedCalls).toEqual([])
    expect(e.ownerDecision).toBeNull()
    expect(h.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/^history: outcomes\.jsonl line 2 skipped: /)]))
  })

  it('missing data is null: no git → specChangedSince null; no earlier call → null facts; owner answers empty', async () => {
    const h = await build({})
    const e1 = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01']
    expect(e1.calls.every((c) => c.specChangedSince === null)).toBe(true)
    expect(e1.specChangedSince).toBeNull()
    const e2 = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_02']
    expect(e2).toMatchObject({ calls: [], owner: [], specChangedSince: null, productVersionSince: null })
  })

  it('an unknown commit gives null, never [] (git log fails)', async () => {
    const cases = [caseAt({ runId: CURRENT, tcId: 'BCIN-1_01', commit: 'f'.repeat(40) })]
    const h = await buildHistory({ cases, dataRoot: root, profile: PROFILE, runId: CURRENT, io: { git: createGitIo({ repoPath: repo }) } })
    expect(h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01'].calls.map((c) => c.specChangedSince)).toEqual([null, null])
  })

  it('skips an earlier run whose summary fails validation, an invalid hand file, and bad outcome lines, with warnings', async () => {
    const h = await build({})
    expect(h.runsRead).not.toContain('reporteditor:2026-11-18-2')
    expect(h.warnings).toEqual(expect.arrayContaining([
      expect.stringMatching(/^history: skipped reporteditor:2026-11-18-2: review-summary\.json invalid/),
      expect.stringMatching(/^history: hand result .*BCIN-1_09.* skipped: invalid verdict/),
      expect.stringMatching(/^history: outcomes\.jsonl line 3 skipped/),
    ]))
    expect(h.runsRead).not.toContain('reporteditor:2026-11-18-4')
  })

  it('skips an earlier run whose case file fails validation', async () => {
    const bad = { ...caseAt({ runId: 'reporteditor:2026-11-09', tcId: 'BCIN-1_01', commit: c1 }), tcId: 'BCIN-1_*' }
    const dir = mkdtempSync(join(tmpdir(), 'ar-history-bad-'))
    writeRun(dir, '2026-11-09', { summary: summaryOf('reporteditor:2026-11-09', [{ kase: { ...bad, tcId: 'BCIN-1_01' }, cls: 'SCRIPT', decidedBy: 'rule:R-X' }]), cases: [bad] })
    const h = await buildHistory({ cases: currentCases(), dataRoot: dir, profile: PROFILE, runId: CURRENT, io: {} })
    rmSync(dir, { recursive: true, force: true })
    expect(h.runsRead).toEqual([])
    expect(h.warnings).toEqual([expect.stringMatching(/^history: skipped reporteditor:2026-11-09: case file .*BCIN-1_01.* invalid/)])
  })

  it('an empty data root gives entries with no calls and no warnings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ar-history-empty-'))
    const h = await buildHistory({ cases: currentCases(), dataRoot: dir, profile: PROFILE, runId: CURRENT, io: {} })
    rmSync(dir, { recursive: true, force: true })
    expect(h.warnings).toEqual([])
    expect(Object.values(h.entries).every((e) => e.calls.length === 0 && e.hand.length === 0)).toBe(true)
  })
})

describe('historyRecord (history.json)', () => {
  it('summarizes per caseKey: call count, latest call, hand results, spec/product facts', async () => {
    const h = await buildHistory({ cases: currentCases(), dataRoot: root, profile: PROFILE, runId: CURRENT, io: { git: createGitIo({ repoPath: repo }) } })
    const record = historyRecord(CURRENT, h)
    expect(record).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'History', runId: CURRENT, runsRead: [RUN_B, RUN_A], warnings: h.warnings })
    expect(record.cases['wdio-jenkins:Cluster_WDIO:BCIN-1_01']).toMatchObject({
      calls: [{ runId: RUN_B, class: 'NOT ASSESSED' }, { runId: RUN_A, class: 'SCRIPT', settlement: { by: 'hand' } }],
      hand: [{ verdict: 'FAIL SCRIPT', when: '2026-11-11' }], specChangedSince: [], productVersionSince: { library: { from: '11.6.1200.01281' } },
    })
    expect(record.stats).toEqual({ caseKeys: 2, withCalls: 1, withHand: 2, specChanged: { empty: 1, changed: 0, unknown: 1 } })
  })
})

describe('buildHistory windowDays (review R-DUP 3)', () => {
  it('reads every call within windowDays of the review date into windowCalls; calls stays the shown five', async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), 'ar-history-window-'))
    try {
      const folders = ['2026-11-17', '2026-11-16', '2026-11-15', '2026-11-14', '2026-11-13', '2026-11-12']
      for (const folder of folders) {
        const kase = caseAt({ runId: `reporteditor:${folder}`, tcId: 'BCIN-1_01', commit: 'a'.repeat(40) })
        writeRun(dataRoot, folder, { summary: summaryOf(`reporteditor:${folder}`, [{ kase, cls: 'POSSIBLE PROD', decidedBy: 'rule:R-HAND' }]), cases: [kase] })
      }
      const cases = [caseAt({ runId: CURRENT, tcId: 'BCIN-1_01', commit: 'b'.repeat(40) })]
      const h = await buildHistory({ cases, dataRoot, profile: PROFILE, runId: CURRENT, windowDays: 7 })
      const e = h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01']
      expect(e.calls.map((c) => c.reviewDate)).toEqual(folders.slice(0, 5))
      expect(e.windowCalls.map((c) => c.reviewDate)).toEqual(folders)
      const plain = await buildHistory({ cases, dataRoot, profile: PROFILE, runId: CURRENT })
      expect(plain.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01'].windowCalls).toHaveLength(5)
    } finally {
      rmSync(dataRoot, { recursive: true, force: true })
    }
  })
})

describe('hand files written by hand-resume (T18)', () => {
  it('buildHistory skips the hand files of a run still at awaiting-hand (agent outputs, not final records)', async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), 'ar-history-awaiting-'))
    try {
      const kase = caseAt({ runId: RUN_A, tcId: 'BCIN-1_01', commit: 'a'.repeat(40), decision: decidedBy('SCRIPT') })
      const dir = writeRun(dataRoot, '2026-11-10', { summary: summaryOf(RUN_A, [{ kase, cls: 'SCRIPT', decidedBy: 'rule:R-X' }]), cases: [kase], hand: [handFile(kase.caseId, 'PASS', '2026-11-11')] })
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: RUN_A, state: 'awaiting-hand' }))
      const h = await buildHistory({ cases: [caseAt({ runId: CURRENT, tcId: 'BCIN-1_01', commit: 'b'.repeat(40) })], dataRoot, profile: PROFILE, runId: CURRENT })
      expect(h.entries['wdio-jenkins:Cluster_WDIO:BCIN-1_01'].hand).toEqual([])
      expect(h.warnings).toEqual([])
    } finally {
      rmSync(dataRoot, { recursive: true, force: true })
    }
  })

  // Batches (2026-11-22): every hand spawn manifest (batch, retry) is skipped, not only hand/manifest.json.
  it('buildHistory reads no hand spawn manifest (batch 1, batch n, retries) as a hand result (no warning)', async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), 'ar-history-manifest-'))
    try {
      const kase = caseAt({ runId: RUN_A, tcId: 'BCIN-1_01', commit: 'a'.repeat(40), decision: decidedBy('SCRIPT') })
      const dir = writeRun(dataRoot, '2026-11-10', { summary: summaryOf(RUN_A, [{ kase, cls: 'SCRIPT', decidedBy: 'rule:R-X' }]), cases: [kase] })
      mkdirSync(join(dir, 'hand'), { recursive: true })
      for (const name of ['manifest.json', 'manifest-retry.json', 'manifest-batch-2.json', 'manifest-batch-2-retry.json']) {
        writeFileSync(join(dir, 'hand', name), JSON.stringify({ kind: 'HandManifest', requests: [] }))
      }
      const h = await buildHistory({ cases: [caseAt({ runId: CURRENT, tcId: 'BCIN-1_01', commit: 'b'.repeat(40) })], dataRoot, profile: PROFILE, runId: CURRENT })
      expect(h.warnings).toEqual([])
    } finally {
      rmSync(dataRoot, { recursive: true, force: true })
    }
  })
})
