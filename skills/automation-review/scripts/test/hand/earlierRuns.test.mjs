// hand-resume re-renders the earlier runs whose calls its hand check settled (#1265): the runs of `origin: earlier`
// groups and of siblings of another run. A real temp data root: the 2026-11-18 run handed off, then the 2026-11-19
// run, whose TC85654 check carries the 2026-11-18 TC85654 call as an inherited sibling.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { earlierRunIds } from '../../lib/hand/earlierRuns.mjs'
import { fakeJenkins, pipelineDeps } from '../cli/pipelineFixture.mjs'
import { PNG, PROD, RUN, createHandRun } from './handRun.mjs'

const LATER = 'reporteditor:2026-11-19'
const LATER_PROD = `${LATER}:wdio-jenkins:Menubar:TC85654`
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')

// The hand agent's FAIL PRODUCT output for a run's TC85654 check, with its evidence on disk.
const failProductAt = (runDir, caseId) => {
  const s = slug(caseId)
  const at = join(runDir, 'hand', s)
  mkdirSync(at, { recursive: true })
  for (const n of [1, 2, 3]) {
    writeFileSync(join(at, `attempt-${n}.png`), PNG)
    writeFileSync(join(at, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(at, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(at, `attempt-${n}.png`) }))
  writeFileSync(join(runDir, 'hand', `${s}.json`), JSON.stringify({
    caseId, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

describe('earlierRunIds (pure)', () => {
  const result = (caseId, origin, siblings = []) => ({ caseId, origin, siblings: siblings.map((s) => ({ caseId: s })) })

  it('the distinct runs of earlier groups and of siblings of another run, in first-seen order; never the current run', () => {
    const results = [
      result(`${LATER}:a:J:TC1`, 'run', [`${LATER}:a:J:TC2`, 'reporteditor:2026-11-17:a:J:TC1']),
      result('reporteditor:2026-11-16:a:J:TC9', 'earlier', ['reporteditor:2026-11-16:a:J:TC8']),
      result('reporteditor:2026-11-17:a:J:TC5', 'earlier'),
    ]
    expect(earlierRunIds(results, LATER)).toEqual(['reporteditor:2026-11-17', 'reporteditor:2026-11-16'])
    expect(earlierRunIds([result(`${LATER}:a:J:TC1`, 'run')], LATER)).toEqual([])
  })
})

describe('hand-resume on a later run re-renders the earlier run of a settled call', () => {
  let t
  let laterDir
  const deps = () => t.deps()
  const earlierRow = (tc) => readFileSync(join(t.dir, 'report.html'), 'utf8').split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))
  const failProduct = () => failProductAt(laterDir, LATER_PROD)

  beforeEach(async () => {
    t = await createHandRun()
    const later = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-19'], { ...pipelineDeps(t.root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(t.root, 'pack.json') })
    expect(later.state).toBe('handed-off')
    laterDir = later.runDir
    expect((await handCommand(['--run', laterDir], deps())).state).toBe('awaiting-hand')
    const run = JSON.parse(readFileSync(join(laterDir, 'run.json'), 'utf8'))
    expect(run.hand.selection.selected.find((g) => g.caseId === LATER_PROD).siblings).toContain(PROD)
    failProduct()
  })
  afterEach(() => t.cleanup())

  it('the earlier run page shows the new verdict, its previous page is in versions/, and the JSON names the run', async () => {
    const before = readFileSync(join(t.dir, 'report.html'), 'utf8')
    expect(earlierRow('TC85654')).not.toContain('FAIL PRODUCT (hand check of')
    const out = await handResumeCli(['--run', laterDir], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(out.rerenderedRuns).toEqual([{
      runId: 'reporteditor:2026-11-18', render: expect.objectContaining({ action: 'versioned', reportPath: join(t.dir, 'report.html') }),
      publish: expect.objectContaining({ action: 'replaced' }),
    }])
    expect(earlierRow('TC85654')).toContain(`<td>2026-11-19 FAIL PRODUCT (hand check of ${LATER})</td>`)
    expect(readFileSync(join(t.dir, out.rerenderedRuns[0].render.previous), 'utf8')).toBe(before)
    expect(JSON.parse(readFileSync(join(t.dir, 'run.json'), 'utf8')).state).toBe('handed-off')
  })

  it('a failed re-render of the earlier run is a warning; the current run still finishes', async () => {
    writeFileSync(join(t.dir, 'snapshot.json'), 'not json')
    const out = await handResumeCli(['--run', laterDir], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered', rerenderedRuns: [{ runId: 'reporteditor:2026-11-18', error: 'RENDER_FAILED' }] })
    expect(out.warnings).toEqual(expect.arrayContaining([expect.stringContaining('reporteditor:2026-11-18')]))
    expect(existsSync(join(t.dir, 'versions'))).toBe(false)
  })

  // Crash safety (#1265): a re-rendered run is a hand-resume no-op, so the earlier runs are re-rendered while the
  // current run is still hand-done; a kill before the re-rendered state is saved is redone by the next hand-resume.
  const killAt = (state) => (run) => { if (run.state === state) throw new Error(`killed at ${state}`) }

  it('a kill right after the re-rendered state is saved leaves no stale earlier page (hand-resume is then a no-op)', async () => {
    await expect(handResumeCli(['--run', laterDir], { ...deps(), afterStateSaved: killAt('re-rendered') })).rejects.toThrow('killed')
    expect(earlierRow('TC85654')).toContain(`FAIL PRODUCT (hand check of ${LATER})`)
    expect(await handResumeCli(['--run', laterDir], deps())).toMatchObject({ exitCode: 0, noop: true })
  })

  it('a kill while the run is hand-done: the next hand-resume re-renders the current and the earlier page', async () => {
    await expect(handResumeCli(['--run', laterDir], { ...deps(), afterStateSaved: killAt('hand-done') })).rejects.toThrow('killed')
    expect(earlierRow('TC85654')).not.toContain('FAIL PRODUCT (hand check of')
    const out = await handResumeCli(['--run', laterDir], deps())
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered', rerenderedRuns: [expect.objectContaining({ runId: 'reporteditor:2026-11-18' })] })
    expect(earlierRow('TC85654')).toContain(`FAIL PRODUCT (hand check of ${LATER})`)
  })
})

// A same-day rerun shares the publish copy areview-<profile>-<reviewDate>.html (#1265/#1266): the newest run of the
// date owns it, so re-rendering the earlier run of that date keeps the rerun's page as the copy.
describe('hand-resume on a same-day rerun settling a call of the first run of the date', () => {
  const RERUN = 'reporteditor:2026-11-18-2'
  const RERUN_PROD = `${RERUN}:wdio-jenkins:Menubar:TC85654`
  const copyPath = () => join(t.root, 'publish', 'areview-reporteditor-2026-11-18.html')
  let t
  let rerunDir

  beforeEach(async () => {
    t = await createHandRun()
    const rerun = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-18'], { ...pipelineDeps(t.root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(t.root, 'pack.json') })
    expect(rerun).toMatchObject({ state: 'handed-off', runId: RERUN })
    rerunDir = rerun.runDir
    expect((await handCommand(['--run', rerunDir], t.deps())).state).toBe('awaiting-hand')
    const run = JSON.parse(readFileSync(join(rerunDir, 'run.json'), 'utf8'))
    expect(run.hand.selection.selected.find((g) => g.caseId === RERUN_PROD).siblings).toContain(PROD)
    failProductAt(rerunDir, RERUN_PROD)
  })
  afterEach(() => t.cleanup())

  it('re-renders the first run page but skips its publish: the rerun page stays the publish copy', async () => {
    const out = await handResumeCli(['--run', rerunDir], t.deps())
    expect(out).toMatchObject({ exitCode: 0, state: 're-rendered', publish: { action: 'replaced' } })
    expect(out.rerenderedRuns).toEqual([{
      runId: RUN, render: expect.objectContaining({ action: 'versioned' }),
      publish: { action: 'skipped', reason: `a later run of 2026-11-18 owns the publish copy (${RERUN})` },
    }])
    expect(sha(copyPath())).toBe(sha(join(rerunDir, 'report.html')))
  })
})
