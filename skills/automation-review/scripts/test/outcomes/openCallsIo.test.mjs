// loadOpenCalls over a temp data root: earlier run folders of the profile (summary + case files),
// outcomes.jsonl, and the scorecard ledger (missing here, or a real one written by its store).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../../../harness-scorecard/scripts/lib/ledger/store.mjs'
import { loadOpenCalls } from '../../lib/outcomes/openCallsIo.mjs'
import { HELPER, JOB, PROFILE, SPEC, caseAt, summaryOf, writeOutcomes, writeRun } from '../runstate/historyFixtures.mjs'

const CURRENT = 'reporteditor:2026-11-19'
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-opencalls-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const earlier = (date, tcId, cls) => {
  const runId = `reporteditor:${date}`
  const kase = caseAt({ runId, tcId, commit: SHA })
  writeRun(root, date, { summary: summaryOf(runId, [{ kase, cls, decidedBy: 'rule:R-X' }]), cases: [kase] })
  return kase
}

const load = () => loadOpenCalls({ dataRoot: root, profile: PROFILE, runId: CURRENT })

describe('loadOpenCalls', () => {
  it("this skill's earlier calls (≤ 30 days, judged classes) with commit, Library, spec and helpers; Grok unavailable when the ledger is missing", async () => {
    const a = earlier('2026-11-18', 'BCIN-1_01', 'POSSIBLE PROD')
    earlier('2026-11-17', 'BCIN-1_02', 'KNOWN')
    earlier('2026-10-01', 'BCIN-1_03', 'SCRIPT')
    const out = await load()
    expect(out.calls).toEqual([{
      origin: 'areview', id: a.caseId, runId: 'reporteditor:2026-11-18', caseKey: a.caseKey, job: JOB, tcId: 'BCIN-1_01', reviewDate: '2026-11-18',
      class: 'POSSIBLE PROD', build: 12, spec: SPEC, paths: [HELPER, SPEC], commit: SHA, libraryVersion: '11.6.1200.01281',
    }])
    expect(out.grok).toEqual({ available: false, reason: 'ledger missing', calls: 0 })
    expect(out.notes).toEqual(['GROK_OPEN_CALLS_UNAVAILABLE'])
  })

  it('drops calls already settled by outcomes.jsonl', async () => {
    const a = earlier('2026-11-18', 'BCIN-1_01', 'SCRIPT')
    writeOutcomes(root, [{ apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: a.caseKey, settles: a.caseId, event: 'hand-verdict', value: { verdict: 'PASS', when: '2026-11-18' }, observedAt: '2026-11-18T08:00:00Z', source: { kind: 'person', ref: 'qe' } }])
    expect((await load()).calls).toEqual([])
  })

  it('lists a suspended call (IMAGE + test-changed-only clearance) apart from the open calls (owner, 2026-11-19)', async () => {
    const a = earlier('2026-11-18', 'BCIN-1_01', 'IMAGE')
    writeOutcomes(root, [{ apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: a.caseKey, settles: a.caseId, event: 'clearance', value: { call: a.caseId, callClass: 'IMAGE', failRun: 'reporteditor:2026-11-18', passRun: CURRENT, failCommit: SHA, passCommit: SHA, specChanged: [SPEC], productVersion: { from: '11.6.1200.01281', to: '11.6.1200.01281' }, attribution: 'test-changed-only' }, observedAt: '2026-11-19T05:00:00Z', source: { kind: 'review-run', ref: CURRENT } }])
    const out = await load()
    expect(out.calls).toEqual([])
    expect(out.suspended.map((c) => [c.id, c.class, c.suspendedBy])).toEqual([[a.caseId, 'IMAGE', 'clearance']])
  })

  it('adds Grok open calls from the ledger (read-only), with no note', async () => {
    const store = openStore(dataPaths(root).store)
    store.appendRows([{
      id: 'pipeline-tc:2026-11-17:Menubar:TC85654', lane: 'pipeline-tc', date: '2026-11-17', project: null, view: null, job: 'Menubar', model: null,
      facts: { tc: 'TC85654', triage: 'script', hand: null, known: false, build: 1030, spec: null, inSummary: true },
      source: { kind: 'grok-summary-json', ref: 'r', hash: null, readAt: '2026-11-17T09:00:00Z' },
    }], '2026-11-18T00:00:00Z')
    store.close()
    const out = await load()
    expect(out.calls.map((c) => [c.origin, c.id])).toEqual([['grok', 'pipeline-tc:2026-11-17:Menubar:TC85654']])
    expect(out.grok).toEqual({ available: true, reason: null, calls: 1 })
    expect(out.notes).toEqual([])
  })

  it('an earlier run with an invalid summary is skipped with a warning; a missing case file leaves the facts null', async () => {
    writeRun(root, '2026-11-17', { summary: { kind: 'RunSummary' } })
    const runId = 'reporteditor:2026-11-18'
    const kase = caseAt({ runId, tcId: 'BCIN-1_01', commit: SHA })
    writeRun(root, '2026-11-18', { summary: summaryOf(runId, [{ kase, cls: 'SCRIPT', decidedBy: 'rule:R-X' }]) })
    const out = await load()
    expect(out.calls).toEqual([expect.objectContaining({ id: kase.caseId, spec: null, paths: null, commit: null, libraryVersion: null })])
    expect(out.warnings).toEqual([expect.stringMatching(/^open calls: skipped reporteditor:2026-11-17: review-summary\.json invalid/)])
  })
})

describe('loadOpenCalls: reads (Checkpoint D 13)', () => {
  const caseFile = (kase) => join(root, 'output', 'automation-review', PROFILE.id, '2026-11-18', 'cases', `${slug(kase.caseId)}.json`)

  it('an unreadable case file (not ENOENT) is a warning; the call stays with unknown facts', async () => {
    const a = earlier('2026-11-18', 'BCIN-1_01', 'POSSIBLE PROD')
    writeFileSync(caseFile(a), '{ broken')
    const out = await load()
    expect(out.calls).toEqual([expect.objectContaining({ id: a.caseId, commit: null })])
    expect(out.warnings).toEqual([expect.stringMatching(new RegExp(`^open calls: case file of ${a.caseId} unreadable`))])
  })

  it('a missing case file is no warning', async () => {
    const a = earlier('2026-11-18', 'BCIN-1_01', 'POSSIBLE PROD')
    rmSync(caseFile(a))
    expect((await load()).warnings).toEqual([])
  })

  it('reads with at most 8 files in flight', async () => {
    const runId = 'reporteditor:2026-11-18'
    const kases = Array.from({ length: 20 }, (_, i) => caseAt({ runId, tcId: `BCIN-1_${i + 10}`, commit: SHA }))
    writeRun(root, '2026-11-18', { summary: summaryOf(runId, kases.map((kase) => ({ kase, cls: 'SCRIPT', decidedBy: 'rule:R-X' }))), cases: kases })
    const flight = { now: 0, max: 0, reads: 0 }
    const readText = async (path) => {
      flight.now += 1
      flight.reads += 1
      flight.max = Math.max(flight.max, flight.now)
      await new Promise((r) => setTimeout(r, 2))
      flight.now -= 1
      return readFileSync(path, 'utf8')
    }
    const out = await loadOpenCalls({ dataRoot: root, profile: PROFILE, runId: CURRENT, io: { readText } })
    expect(out.calls).toHaveLength(20)
    expect(flight.reads).toBe(21)
    expect(flight.max).toBeLessThanOrEqual(8)
  })
})

// T22b (SPEC-outcomes "Baseline updated"): an IMAGE call carries its Spectre shots, each with the row
// facts of the saved run page (the run itself may be gone from Spectre by the time its pass is seen).
describe('loadOpenCalls: Spectre shots of IMAGE calls (T22b)', () => {
  const PAGE = 'evidence/_spectre/run-11473.html'
  const shotUrl = (id) => `http://10.23.33.4:3000/projects/wdio_ci/suites/reset/runs/11473#test_${id}`
  const row = (id, name) => `<tr id="test_${id}" class="test test--fail"><th><span class="test__name">${name}</span><p><small class="text-muted">Browser: linux chrome</small></p><p><small class="text-muted">Size: 1000*800px</small></p></th></tr>`
  const withShots = (kase, ids) => ({ ...kase, evidence: [...kase.evidence, ...ids.map((id) => ({ kind: 'spectre-run', path: PAGE, url: shotUrl(id), sha256: 'c'.repeat(64) }))] })
  const imageRun = (cls, ids, page) => {
    const runId = 'reporteditor:2026-11-18'
    const kase = withShots(caseAt({ runId, tcId: 'BCIN-1_01', commit: SHA }), ids)
    writeRun(root, '2026-11-18', { summary: summaryOf(runId, [{ kase, cls, decidedBy: 'rule:R-X' }]), cases: [kase] })
    const pagePath = join(root, 'output', 'automation-review', PROFILE.id, '2026-11-18', PAGE)
    if (page) { mkdirSync(dirname(pagePath), { recursive: true }); writeFileSync(pagePath, page) }
    return kase
  }

  it('each shot: its URL and the saved row facts; one page read for shots on the same run', async () => {
    imageRun('IMAGE', [11, 12], `<table>${row(11, 'TC1 - Grid')}${row(12, 'TC1 - Chart')}</table>`)
    const reads = []
    const readText = async (path) => { reads.push(path); return readFileSync(path, 'utf8') }
    const out = await loadOpenCalls({ dataRoot: root, profile: PROFILE, runId: CURRENT, io: { readText } })
    expect(out.calls[0].shots).toEqual([
      { url: shotUrl(11), facts: { name: 'TC1 - Grid', browser: 'linux chrome', size: '1000*800px' } },
      { url: shotUrl(12), facts: { name: 'TC1 - Chart', browser: 'linux chrome', size: '1000*800px' } },
    ])
    expect(reads.filter((p) => p.endsWith('run-11473.html'))).toHaveLength(1)
  })

  it('a missing saved page leaves the facts null; other classes carry no shots', async () => {
    imageRun('IMAGE', [11], null)
    expect((await load()).calls[0].shots).toEqual([{ url: shotUrl(11), facts: null }])
    rmSync(join(root, 'output'), { recursive: true, force: true })
    imageRun('SCRIPT', [11], `<table>${row(11, 'TC1 - Grid')}</table>`)
    expect((await load()).calls[0]).not.toHaveProperty('shots')
  })
})
