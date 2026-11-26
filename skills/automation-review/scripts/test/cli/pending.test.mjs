// `pending --run <run folder>` (#1268): read-only view of the manifest a run awaits outputs for.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main } from '../../run.mjs'
import { pendingCommand } from '../../lib/cli/pending.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

let root
beforeAll(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-pending-cli-'))) })
afterAll(() => rmSync(root, { recursive: true, force: true }))

const mtimes = (dir) => readdirSync(dir, { recursive: true }).map((f) => `${f}:${statSync(join(dir, f)).mtimeMs}`).sort()

describe('pendingCommand: usage and run checks', () => {
  it('no --run: exit 1 USAGE with the usage line', async () => {
    expect(await pendingCommand([])).toEqual({ exitCode: 1, command: 'pending', error: 'USAGE', errors: ['--run is required'], usage: 'run.sh pending --run <run folder>' })
  })

  it('a folder that is no run: exit 1 NOT_A_RUN', async () => {
    expect(await pendingCommand(['--run', root])).toMatchObject({ exitCode: 1, command: 'pending', error: 'NOT_A_RUN', runDir: root })
  })

  it('an awaiting run whose manifest is gone: exit 1 INVALID_RUN_FILES naming the file', async () => {
    const dir = join(root, 'broken')
    mkdirSync(dir)
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'reporteditor:2026-11-24', state: 'awaiting-synthesis', synthesis: { preparedAt: '2026-11-24T10:00:00Z' } }))
    expect(await pendingCommand(['--run', dir])).toEqual({
      exitCode: 1, command: 'pending', runDir: dir, runId: 'reporteditor:2026-11-24', state: 'awaiting-synthesis',
      error: 'INVALID_RUN_FILES', errors: ['judgment/synth-manifest.json is missing or not a manifest (no requests list)'],
    })
  })

  it('a run awaiting nothing: exit 0, no manifest, ready', async () => {
    const dir = join(root, 'done')
    mkdirSync(dir)
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ apiVersion: 'automation-review/v1', runId: 'reporteditor:2026-11-23', state: 'handed-off' }))
    expect(await pendingCommand(['--run', dir])).toEqual({
      exitCode: 0, command: 'pending', runDir: dir, runId: 'reporteditor:2026-11-23', state: 'handed-off',
      stage: null, manifest: null, requests: [], summary: { total: 0, missing: 0, written: 0, stale: 0, ready: true },
    })
  })
})

describe('pending on a real run stopped at awaiting-judgment', () => {
  it('every judge output missing, each with its input size and images; nothing written; one JSON line through run.mjs', async () => {
    const data = join(root, 'data')
    mkdirSync(data)
    const run = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(data), packPath: packWithPriors(data) })
    expect(run.state).toBe('awaiting-judgment')
    const runDir = runDirOf(data)
    const before = mtimes(runDir)

    const out = await pendingCommand(['--run', runDir])

    expect(out).toMatchObject({
      exitCode: 0, command: 'pending', runDir, state: 'awaiting-judgment', stage: 'judge',
      manifest: join(runDir, 'judgment/manifest.json'), dispatchedAtSource: 'run.json judgment.preparedAt', dispatchedAt: '2026-11-18T05:00:00Z',
    })
    expect(out.requests.length).toBeGreaterThan(0)
    for (const r of out.requests) {
      expect(r).toMatchObject({ status: 'missing', output_file: expect.stringContaining(join(runDir, 'judgment/out/')), cluster: expect.any(String), label: expect.stringMatching(/^judge:/) })
      expect(r.input.bytes).toBe(statSync(join(runDir, r.input.file)).size)
      expect(r.input.images).toEqual(expect.any(Number))
    }
    expect(out.summary).toEqual({ total: out.requests.length, missing: out.requests.length, written: 0, stale: 0, ready: false })
    expect(mtimes(runDir)).toEqual(before)

    const chunks = []
    const code = await main(['pending', '--run', runDir], {}, (s) => chunks.push(s))
    const lines = chunks.join('').trim().split('\n')
    expect(code).toBe(0)
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0])).toMatchObject({ apiVersion: 'automation-review/v1', command: 'pending', stage: 'judge' })
  })
})
