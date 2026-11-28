// reRenderRunAt (runstate/reRenderRun.mjs): which runs it re-renders and how a failure before the render reads.
// The re-render itself (page, versions/, canonical verification) is covered end to end by cli/outcomeRerender.test.mjs and
// hand/earlierRuns.test.mjs.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RENDER_STATES, reRenderRunAt } from '../../lib/runstate/reRenderRun.mjs'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rerender-run-')) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const writeRun = (state) => writeFileSync(join(runDir, 'run.json'), JSON.stringify({ runId: 'reporteditor:2026-11-18', profile: 'reporteditor', state }))
const base = (profileOf) => ({ dataRoot: runDir, clock: () => new Date('2026-11-19T00:00:00Z'), env: {}, home: runDir, profileOf })
const never = async () => { throw new Error('profileOf must not be called') }

describe('reRenderRunAt', () => {
  it('re-renders only handed-off, awaiting-hand and re-rendered runs', () => {
    expect(RENDER_STATES).toEqual(['handed-off', 'awaiting-hand', 're-rendered'])
  })

  it('skips a folder without run.json, naming the folder', async () => {
    const out = await reRenderRunAt(base(never), runDir)
    expect(out.skipped).toMatch(/is missing: report not re-rendered$/)
  })

  it('skips a run in another state, naming the run and its state', async () => {
    writeRun('awaiting-judgment')
    expect(await reRenderRunAt(base(never), runDir)).toEqual({ skipped: 'run reporteditor:2026-11-18 is awaiting-judgment: report not re-rendered' })
  })

  it('an unloadable profile is RENDER_FAILED with its errors', async () => {
    writeRun('handed-off')
    const out = await reRenderRunAt(base(async () => ({ ok: false, errors: ['profile reporteditor: bad field'] })), runDir)
    expect(out).toEqual({ error: { exitCode: 1, error: 'RENDER_FAILED', errors: ['profile reporteditor: bad field'] } })
  })

  it('a throw is RENDER_FAILED, never a rejection', async () => {
    writeRun('re-rendered')
    const out = await reRenderRunAt(base(async () => { throw new Error('disk gone') }), runDir)
    expect(out).toEqual({ error: { exitCode: 1, error: 'RENDER_FAILED', errors: ['disk gone'] } })
  })
})
