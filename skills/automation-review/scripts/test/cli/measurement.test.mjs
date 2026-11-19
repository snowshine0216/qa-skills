// Measurement on real runs (temp data root, fake Jenkins): session stamps from `run` and `resume`,
// and one run-trace open/close per phase that agrees with review-summary.json `phases`.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { writeMaterializedOutputs } from '../../lib/judgment/outputIo.mjs'
import { writeMaterializedSynth } from '../../lib/judgment/synthIo.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { pipelineDeps, runDirOf } from './pipelineFixture.mjs'

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-measure-run-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const dir = () => runDirOf(root)
const stages = () => stageRecordsOf(readFileSync(traceFile(dir()), 'utf8'))
const stamp = (session) => readJson(join(dir(), 'receipts', `session-claude-${session}.json`))
const session = (id, extra = {}) => pipelineDeps(root, { CLAUDE_CODE_SESSION_ID: id, ...extra })

describe('phase trace records', () => {
  it('a judged run has one open and one close per phase, at the summary phase times, plus publish', async () => {
    const out = await runCommand(['--profile', 'reporteditor'], session('A', { TEST_SPAWN_OUTPUT_MODE: 'materialize' }))
    expect(out.state).toBe('handed-off')
    const summary = readJson(join(dir(), 'review-summary.json'))
    expect(summary.phases.map((p) => p.name)).toEqual(['gather', 'extract', 'rules', 'judge', 'synth', 'render'])
    const records = stages()
    for (const phase of summary.phases) {
      const own = records.filter((r) => r.stage === phase.name)
      expect(own.map((r) => [r.lifecycle, r.ts, r.attempt]), phase.name).toEqual([['open', phase.startedAt, 1], ['close', phase.endedAt, 1]])
    }
    expect(records.filter((r) => r.stage === 'publish').map((r) => r.lifecycle)).toEqual(['open', 'close'])
    expect(records.every((r) => r.run_id === 'reporteditor:2026-11-18')).toBe(true)
    // handoff runs after the summary is written: recorded in run.json and the trace only (T15).
    const runPhases = readJson(join(dir(), 'run.json')).phases
    expect(runPhases.slice(0, -1)).toEqual(summary.phases)
    const handoff = runPhases.at(-1)
    expect(handoff.name).toBe('handoff')
    expect(records.filter((r) => r.stage === 'handoff').map((r) => [r.lifecycle, r.ts])).toEqual([['open', handoff.startedAt], ['close', handoff.endedAt]])
  })

  it('a dry run records publish as skipped with the reason', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--dry-run', '--no-judge'], session('A'))
    const records = stageRecordsOf(readFileSync(traceFile(out.runDir), 'utf8'))
    expect(records.filter((r) => r.stage === 'publish')).toEqual([expect.objectContaining({ lifecycle: 'skip', reason: 'dry-run' })])
    expect(records.filter((r) => r.lifecycle === 'open').map((r) => r.stage)).toEqual(['gather', 'extract', 'rules', 'render', 'handoff'])
    rmSync(out.dataRoot, { recursive: true, force: true })
  })

  it('a gather that fails on the network records the gather phase as failed', async () => {
    const deps = { ...session('A'), makeJenkinsIo: () => ({ viewSnapshot: async () => { throw new Error('proxy refused') } }) }
    const out = await runCommand(['--profile', 'reporteditor'], deps)
    expect(out.exitCode).toBe(2)
    expect(stages().map((r) => [r.stage, r.lifecycle])).toEqual([['gather', 'open'], ['gather', 'fail']])
    expect(stages()[1].error ?? stages()[1].reason).toMatch(/proxy refused/)
  })
})

describe('session stamps', () => {
  it('run stamps start as soon as the folder exists; reaching handed-off stamps end (same session)', async () => {
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], session('A'))
    expect(out.state).toBe('handed-off')
    expect(stamp('A')).toMatchObject({ skill: 'automation-review', runtime: 'claude', sessionId: 'A', startedAt: expect.any(String) })
    expect(stamp('A').endedAt).toEqual(expect.any(String))
  })

  it('a run stopped for dispatch has only a start; a resume in another session stamps its own start and end', async () => {
    expect((await runCommand(['--profile', 'reporteditor'], session('A'))).state).toBe('awaiting-judgment')
    expect(stamp('A').endedAt).toBeNull()
    await writeMaterializedOutputs(dir(), readJson(join(dir(), 'judgment/manifest.json')))
    expect((await resumeCommand(['--run', dir()], session('B'))).state).toBe('awaiting-synthesis')
    expect(stamp('B')).toMatchObject({ sessionId: 'B', startedAt: expect.any(String), endedAt: null })
    await writeMaterializedSynth(dir())
    expect((await resumeCommand(['--run', dir()], session('B'))).state).toBe('handed-off')
    expect(stamp('B').endedAt).toEqual(expect.any(String))
    expect(stamp('A').endedAt).toBeNull()
  })

  it('a stamp failure is a run warning: the run still hands off, run.json and the line carry the warning', async () => {
    const stampIo = { stamp: async ({ phase }) => ({ ok: false, warning: `stamp ${phase}: timed out after 10000 ms` }), hasSessionStamp: () => false }
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], { ...session('A'), stampIo })
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off' })
    expect(out.warnings).toEqual(['stamp start: timed out after 10000 ms', 'stamp end: timed out after 10000 ms'])
    const errors = readJson(join(dir(), 'run.json')).errors
    expect(errors).toEqual(expect.arrayContaining(['stamp start: timed out after 10000 ms', 'stamp end: timed out after 10000 ms']))
    expect(existsSync(join(dir(), 'receipts'))).toBe(false)
  })

  it('a stamp that throws is a warning too', async () => {
    const stampIo = { stamp: async () => { throw new Error('boom') }, hasSessionStamp: () => { throw new Error('boom') } }
    const out = await runCommand(['--profile', 'reporteditor', '--no-judge'], { ...session('A'), stampIo })
    expect(out).toMatchObject({ exitCode: 0, state: 'handed-off' })
    expect(out.warnings).toEqual(['stamp start: boom', 'stamp end: boom'])
  })
})
