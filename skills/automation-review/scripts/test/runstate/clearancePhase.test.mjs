// clearancePhase over a temp data root (real outcomes.jsonl) with a fake git boundary.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { clearancePhase } from '../../lib/runstate/clearancePhase.mjs'
import { newRun } from '../../lib/runstate/state.mjs'

const RUN_1 = 'reporteditor:2026-11-18'
const RUN_2 = 'reporteditor:2026-11-19'
const SPEC = 'tests/wdio/specs/regression/reportEditor/ReportEditor_menubar.spec.js'
const A = '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e'
const B = '1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e'

const call = { origin: 'areview', id: `${RUN_1}:wdio-jenkins:Menubar:TC85654`, runId: RUN_1, caseKey: 'wdio-jenkins:Menubar:TC85654', job: 'Menubar', tcId: 'TC85654',
  reviewDate: '2026-11-18', class: 'SCRIPT', build: 1031, spec: SPEC, paths: [SPEC], commit: A, libraryVersion: '11.6.1' }
const obs = { job: 'Menubar', build: 1040, result: 'SUCCESS', completed: true, uncertain: false, specs: [{ path: SPEC, status: 'PASSED' }], failedTcIds: [], failedSpecs: [], commit: B, libraryVersion: '11.6.1' }
const input = (over = {}) => ({ openCalls: [call], observations: [obs], grok: { available: false, reason: 'ledger missing', calls: 0 }, notes: ['GROK_OPEN_CALLS_UNAVAILABLE'], warnings: [], consoles: [], ...over })

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-clearphase-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const run = () => newRun({ runId: RUN_2, profile: 'reporteditor', reviewDate: '2026-11-19', timeZone: 'Asia/Shanghai', at: '2026-11-19T05:00:00Z' })
const ctx = (git) => ({ dataRoot: root, runDir: join(root, 'run'), runId: RUN_2, profile: { testRepo: { branch: 'm2021' } }, clock: () => new Date('2026-11-19T05:00:00Z'), io: git ? { git } : {} })
const lines = () => readFileSync(outcomesPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))

describe('clearancePhase', () => {
  it('no stored clearance input (an older gathered.json) → nothing happens', async () => {
    const r = run()
    expect(await clearancePhase(ctx(null), r, null)).toEqual({ run: r, report: null })
  })

  it('a missing commit locally is fetched once before the read-only log; a test-changed-only SCRIPT call is recorded', async () => {
    const calls = []
    const git = {
      hasCommit: async (sha) => { calls.push(['hasCommit', sha]); return sha === A },
      fetchBranch: async (branch) => { calls.push(['fetch', branch]); return { ok: true } },
      logPaths: async (from, to, paths) => { calls.push(['log', from, to, paths]); return [SPEC] },
    }
    const out = await clearancePhase(ctx(git), run(), input())
    expect(calls).toEqual([['hasCommit', A], ['hasCommit', B], ['fetch', 'm2021'], ['log', A, B, [SPEC]]])
    expect(lines().map((e) => [e.value.attribution, e.value.callClass])).toEqual([['test-changed-only', 'SCRIPT']])
    expect(out.report).toMatchObject({ openCalls: 1, passesSeen: 1, planned: 1, eventsWritten: 1, eventsThisRun: 1, grokUnavailable: true, byAttribution: { 'test-changed-only': 1 } })
    expect(out.run.clearance).toEqual(out.report)
  })

  it('no git io → the spec change is unknown: the event records null attribution (never guessed)', async () => {
    await clearancePhase(ctx(null), run(), input())
    expect(lines()[0].value).toMatchObject({ specChanged: null, attribution: null })
  })

  it('a log answering null (refused or unknown) is unknown: null attribution, never "spec unchanged"', async () => {
    const git = { hasCommit: async () => true, logPaths: async () => null }
    await clearancePhase(ctx(git), run(), input())
    expect(lines()[0].value).toMatchObject({ specChanged: null, attribution: null })
  })

  it('an invalid outcomes.jsonl writes nothing and is a run warning', async () => {
    mkdirSync(dirname(outcomesPath(root)), { recursive: true })
    writeFileSync(outcomesPath(root), 'nope\n')
    const out = await clearancePhase(ctx(null), run(), input())
    expect(readFileSync(outcomesPath(root), 'utf8')).toBe('nope\n')
    expect(out.report).toMatchObject({ eventsWritten: 0, error: 'outcomes.jsonl invalid: nothing written' })
    expect(out.run.errors).toEqual([expect.stringMatching(/^clearance: outcomes\.jsonl invalid/)])
  })

  it('no open call passing → no event, no file', async () => {
    const out = await clearancePhase(ctx(null), run(), input({ observations: [] }))
    expect(existsSync(outcomesPath(root))).toBe(false)
    expect(out.report).toMatchObject({ passesSeen: 0, eventsWritten: 0 })
  })
})

// T22b (SPEC-outcomes "Baseline updated"): when an areview IMAGE call's pass is seen, the phase reads
// GET /baselines/<key>.json for each shot (read-only, through io.spectre) and records value.baseline.
describe('clearancePhase: baseline of an IMAGE call (T22b)', () => {
  const shotUrl = (id) => `http://10.23.33.4:3000/projects/wdio_ci/suites/reset/runs/11473#test_${id}`
  const facts = { name: 'TC1 - Grid', browser: 'linux chrome', size: '1000*800px' }
  const KEY = 'wdio_ci-reset-tc1-grid-linux-chrome-1000-800px'
  const image = (shots) => ({ ...call, class: 'IMAGE', shots })
  const spectre = (records) => {
    const asked = []
    return { asked, fetchPage: async (url) => { asked.push(url); if (!(url in records)) throw new Error('spectre page: HTTP 404'); return JSON.stringify(records[url]) } }
  }
  const withSpectre = (io) => ({ ...ctx(null), io: { spectre: io } })
  const baselineUrl = `http://10.23.33.4:3000/baselines/${KEY}.json`

  it('a baseline set after the failure → updated true, in the event and the run.json counts', async () => {
    const io = spectre({ [baselineUrl]: { id: 1, key: KEY, test_id: 8130000, updated_at: '2026-11-18T10:00:00.123Z' } })
    const out = await clearancePhase(withSpectre(io), run(), input({ openCalls: [image([{ url: shotUrl(8129783), facts }])] }))
    expect(io.asked).toEqual([baselineUrl])
    expect(lines()[0].value.baseline).toEqual({ updated: true, shots: [{ key: KEY, failTestId: 8129783, baselineTestId: 8130000, baselineUpdatedAt: '2026-11-18T10:00:00Z' }] })
    expect(out.report.byBaseline).toEqual({ true: 1 })
  })

  it('an older baseline → false; an unreadable record → null and a run warning', async () => {
    const old = spectre({ [baselineUrl]: { test_id: 4018327, updated_at: '2025-07-15T07:34:07Z' } })
    await clearancePhase(withSpectre(old), run(), input({ openCalls: [image([{ url: shotUrl(8129783), facts }])] }))
    expect(lines()[0].value.baseline.updated).toBe(false)
    rmSync(outcomesPath(root))
    const out = await clearancePhase(withSpectre(spectre({})), run(), input({ openCalls: [image([{ url: shotUrl(8129783), facts }])] }))
    expect(lines()[0].value.baseline).toEqual({ updated: null, shots: [{ key: KEY, failTestId: 8129783, baselineTestId: null, baselineUpdatedAt: null }] })
    expect(out.run.errors).toEqual([expect.stringMatching(/^clearance: baseline of .*TC85654 shot 8129783 not read \(spectre page: HTTP 404\)/)])
  })

  it('no row facts or no Spectre io → nothing fetched, the baseline unknown; no shots or a bad URL → empty and unknown', async () => {
    const io = spectre({})
    await clearancePhase(withSpectre(io), run(), input({ openCalls: [image([{ url: shotUrl(8129783), facts: null }])] }))
    expect(lines()[0].value.baseline).toEqual({ updated: null, shots: [{ key: null, failTestId: 8129783, baselineTestId: null, baselineUpdatedAt: null }] })
    expect(io.asked).toEqual([])
    const variants = [[{ url: shotUrl(8129783), facts }], [], [{ url: 'http://elsewhere/x', facts }]]
    const results = []
    for (const shots of variants) {
      rmSync(outcomesPath(root))
      await clearancePhase(ctx(null), run(), input({ openCalls: [image(shots)] }))
      results.push(lines()[0].value.baseline)
    }
    expect(results).toEqual([
      { updated: null, shots: [{ key: KEY, failTestId: 8129783, baselineTestId: null, baselineUpdatedAt: null }] },
      { updated: null, shots: [] },
      { updated: null, shots: [] },
    ])
  })

  it('other classes and Grok calls carry no baseline and fetch nothing', async () => {
    const io = spectre({})
    await clearancePhase(withSpectre(io), run(), input({ openCalls: [{ ...call, shots: [{ url: shotUrl(1), facts }] }] }))
    expect(lines()[0].value).not.toHaveProperty('baseline')
    expect(io.asked).toEqual([])
  })
})
