// SPEC-review-run success criterion 2: a run killed at any state and continued with `resume`
// gives a review-summary.json byte-identical to an uninterrupted run, time fields aside.
// The crash is the `afterStateSaved` test seam throwing right after run.json is saved in that
// state (so the next phase never starts, as when the process dies there). Dispatches are the
// materialized stubs (TEST_SPAWN_OUTPUT_MODE=materialize). A ticking clock makes every time differ.
import { describe, it, expect, afterAll } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resumeCommand } from '../../lib/cli/resumeCommand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { writeMaterializedOutputs } from '../../lib/judgment/outputIo.mjs'
import { writeMaterializedSynth } from '../../lib/judgment/synthIo.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const roots = []
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })))

const freshRoot = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-crash-')))
  roots.push(root)
  return root
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const BASE = Date.parse('2026-11-18T05:00:00Z')
const tickingClock = (start) => { let t = 0; return () => new Date(start + 1000 * t++) }

const deps = (root, extra = {}) => ({
  ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), now: tickingClock(BASE), packPath: packWithPriors(root), ...extra,
})

class SimulatedCrash extends Error {}
const crashAt = (state) => {
  let crashed = false
  return (run) => {
    if (crashed || run.state !== state) return
    crashed = true
    throw new SimulatedCrash(`simulated crash after ${state} was saved`)
  }
}

// Time fields only: when the summary was generated and when each phase ran.
const normalized = (summary) => ({ ...summary, generatedAt: null, phases: summary.phases.map((p) => ({ ...p, startedAt: null, endedAt: null })) })

// Resume (later: a different process and a later clock) until handed-off; dispatches materialized.
const drive = async (root, dir, rounds = 0) => {
  const run = readJson(join(dir, 'run.json'))
  if (run.state === 'handed-off' || rounds > 6) return run
  if (run.state === 'awaiting-judgment') await writeMaterializedOutputs(dir, readJson(join(dir, 'judgment/manifest.json')))
  if (run.state === 'awaiting-synthesis') await writeMaterializedSynth(dir)
  const later = { ...pipelineDeps(root), now: tickingClock(BASE + 3_600_000 * (rounds + 1)), packPath: join(root, 'pack.json') }
  const out = await resumeCommand(['--run', dir], later)
  expect(out.exitCode, JSON.stringify(out)).toBe(0)
  return drive(root, dir, rounds + 1)
}

const reference = async () => {
  const root = freshRoot()
  const out = await runCommand(['--profile', 'reporteditor'], deps(root))
  expect(out.state).toBe('handed-off')
  return readFileSync(join(runDirOf(root), 'review-summary.json'), 'utf8')
}

const CRASH_STATES = ['gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'judged', 'awaiting-synthesis', 'rendered']

describe('crash at each state, then resume', () => {
  let uninterrupted
  it.each(CRASH_STATES)('crash after %s → resume completes with the same review-summary.json (time fields aside)', async (state) => {
    uninterrupted ??= await reference()
    const root = freshRoot()
    const dir = runDirOf(root)
    await expect(runCommand(['--profile', 'reporteditor'], deps(root, { afterStateSaved: crashAt(state) }))).rejects.toThrow(SimulatedCrash)
    expect(readJson(join(dir, 'run.json')).state).toBe(state)
    const run = await drive(root, dir)
    expect(run.state).toBe('handed-off')
    expect(existsSync(join(dir, 'handoff', 'QUEUE.md'))).toBe(true)
    const text = readFileSync(join(dir, 'review-summary.json'), 'utf8')
    expect(normalized(JSON.parse(text))).toEqual(normalized(JSON.parse(uninterrupted)))
    expect(JSON.stringify(normalized(JSON.parse(text)))).toBe(JSON.stringify(normalized(JSON.parse(uninterrupted))))
    // A crash after rendered keeps its summary (written before the crash); every earlier crash re-renders it.
    if (state !== 'rendered') expect(JSON.parse(text).generatedAt).not.toBe(JSON.parse(uninterrupted).generatedAt)
    // Every phase still has exactly one open and one close in the trace.
    const records = stageRecordsOf(readFileSync(traceFile(dir), 'utf8'))
    for (const phase of ['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'handoff']) {
      expect(records.filter((r) => r.stage === phase).map((r) => r.lifecycle), `${state}: ${phase}`).toEqual(['open', 'close'])
    }
  })
})

describe('resume from an early state re-validates the stored files', () => {
  it('a gathered run whose saved console is gone is reported (exit 1), never silently redone', async () => {
    const root = freshRoot()
    const dir = runDirOf(root)
    await expect(runCommand(['--profile', 'reporteditor'], deps(root, { afterStateSaved: crashAt('gathered') }))).rejects.toThrow(SimulatedCrash)
    const gathered = readJson(join(dir, 'gathered.json'))
    const consolePath = gathered.raws.find((r) => r.consolePath).consolePath
    rmSync(join(dir, consolePath))
    const out = await resumeCommand(['--run', dir], { ...pipelineDeps(root), packPath: join(root, 'pack.json') })
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES', state: 'gathered' })
    expect(out.errors.join('\n')).toContain(consolePath)
    expect(readJson(join(dir, 'run.json')).state).toBe('gathered')
  })

  it('run.json records the rule pack sha; resuming with another pack is refused (exit 1 PACK_CHANGED)', async () => {
    const root = freshRoot()
    const dir = runDirOf(root)
    await expect(runCommand(['--profile', 'reporteditor'], deps(root, { afterStateSaved: crashAt('extracted') }))).rejects.toThrow(SimulatedCrash)
    expect(readJson(join(dir, 'run.json')).versions.pack).toMatch(/^[0-9a-f]{8,}$/)
    const out = await resumeCommand(['--run', dir], pipelineDeps(root))
    expect(out).toMatchObject({ exitCode: 1, error: 'PACK_CHANGED', state: 'extracted' })
    expect(readJson(join(dir, 'run.json')).state).toBe('extracted')
  })
})
