import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { buildJudgeManifest } from '../../lib/judgment/manifest.mjs'

let runDir
const put = (rel, value) => {
  mkdirSync(dirname(join(runDir, rel)), { recursive: true })
  writeFileSync(join(runDir, rel), typeof value === 'string' ? value : JSON.stringify(value))
}
const runJson = (state) => ({ apiVersion: 'automation-review/v1', runId: 'reporteditor:2026-11-18', profile: 'reporteditor', state, history: [], errors: [] })
const CLUSTERS = [
  { id: 'A_WDIO#1:aaaa1111', slug: 'A_WDIO_1_aaaa1111', cases: 2, images: 0 },
  { id: 'B_WDIO#2:bbbb2222', slug: 'B_WDIO_2_bbbb2222', cases: 1, images: 3 },
]

beforeEach(() => { runDir = realpathSync(mkdtempSync(join(tmpdir(), 'ar-resume-'))) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('resume --run <dir> (T11 stub)', () => {
  it('reports which judge outputs are present and missing, and states its limits', async () => {
    put('run.json', runJson('awaiting-judgment'))
    put('judgment/manifest.json', buildJudgeManifest({ runId: 'reporteditor:2026-11-18', runDir, clusters: CLUSTERS }))
    put('judgment/out/B_WDIO_2_bbbb2222.json', '{}')
    const out = await resumeCommand(['--run', runDir])
    expect(out).toMatchObject({
      exitCode: 0, command: 'resume', stub: true, runDir, runId: 'reporteditor:2026-11-18', state: 'awaiting-judgment',
      requests: 2, present: ['B_WDIO#2:bbbb2222'], missing: ['A_WDIO#1:aaaa1111'],
    })
    expect(out.limits).toMatch(/stub/i)
    expect(out.limits).toMatch(/T12/)
    expect(out.limits).toMatch(/nothing was validated, decided or rendered/)
  })

  it('a folder without run.json is not a run (exit 1)', async () => {
    expect(await resumeCommand(['--run', runDir])).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
  })

  it('a run that is not awaiting judgment exits 1 with its state', async () => {
    put('run.json', runJson('rendered'))
    expect(await resumeCommand(['--run', runDir])).toMatchObject({ exitCode: 1, error: 'NOT_AWAITING_JUDGMENT', state: 'rendered' })
  })

  it('an awaiting run without a manifest exits 1', async () => {
    put('run.json', runJson('awaiting-judgment'))
    expect(await resumeCommand(['--run', runDir])).toMatchObject({ exitCode: 1, error: 'NO_MANIFEST' })
  })

  it('an unreadable run.json exits 1', async () => {
    put('run.json', '{ not json')
    expect(await resumeCommand(['--run', runDir])).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
  })

  it('a missing --run is a usage error', async () => {
    expect(await resumeCommand([])).toMatchObject({ exitCode: 1, error: 'USAGE', errors: ['--run is required'] })
  })

  it('ignores a manifest output path that leaves the run folder', async () => {
    put('run.json', runJson('awaiting-judgment'))
    const manifest = buildJudgeManifest({ runId: 'reporteditor:2026-11-18', runDir, clusters: CLUSTERS.slice(0, 1) })
    put('judgment/manifest.json', { ...manifest, requests: [{ ...manifest.requests[0], output: '../escape.json' }] })
    expect(await resumeCommand(['--run', runDir])).toMatchObject({ exitCode: 0, present: [], missing: ['A_WDIO#1:aaaa1111'] })
  })
})
