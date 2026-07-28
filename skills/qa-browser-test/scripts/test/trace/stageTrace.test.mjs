// B1 — the stage half of qa-browser-test's run trace.
//
// The contract is NEGATIVE first: instrumentation may not change what a stage
// computes, what it returns, or how it fails. Every assertion about a written
// record here is paired with one about the caller's own behaviour being
// untouched.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStageTraced } from '../../lib/trace/stageTrace.mjs'
import { spawnSignal } from '../../lib/pipeline/spawnSignal.mjs'

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const kinds = (records, kind) => records.filter((record) => record.kind === kind)

describe('runStageTraced', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qbt-stage-trace-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-1', stages: {} }))
  })

  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  // runStageHandler persists whatever the handler returns, so a state that can
  // be saved is part of the fixture rather than an implementation detail.
  const saveableState = () => ({
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: { run_id: 'BCIN-1' },
    run: {},
  })

  const invoke = (handler, stage = 'init') => runStageTraced({
    handler,
    state: saveableState(),
    stageOpts: {},
    opts: { runDir, stage },
  })

  it('brackets a completed stage with open and close', async () => {
    await invoke(async (state) => state)

    const stages = kinds(readTrace(runDir), 'stage')
    expect(stages.map((record) => record.lifecycle)).toEqual(['open', 'close'])
    expect(stages.every((record) => record.stage === 'init')).toBe(true)
    expect(stages.every((record) => record.attempt === 1)).toBe(true)
  })

  it('records fail and rethrows the handler error unchanged', async () => {
    await expect(invoke(async () => { throw new Error('handler exploded') })).rejects.toThrow('handler exploded')

    const stages = kinds(readTrace(runDir), 'stage')
    expect(stages.map((record) => record.lifecycle)).toEqual(['open', 'fail'])
    expect(stages[1].error).toContain('handler exploded')
  })

  // run.sh exits 0 on SPAWN_MANIFEST without ending the stage, so a spawning
  // stage legitimately has an open with no terminal row in BOTH channels.
  // Terminating it in the trace would make the two disagree and every spawn
  // read as an unclosed stage.
  it('leaves a spawning stage open and names the manifest in a step record', async () => {
    const logged = []
    const original = console.log
    console.log = (line) => logged.push(line)
    try {
      await invoke(async () => { throw spawnSignal('/tmp/manifest.json') })
    } finally {
      console.log = original
    }

    // Caller behaviour, unchanged: the handoff line still reaches stdout.
    expect(logged).toContain('SPAWN_MANIFEST: /tmp/manifest.json')

    const records = readTrace(runDir)
    expect(kinds(records, 'stage').map((record) => record.lifecycle)).toEqual(['open'])
    const pause = kinds(records, 'step').find((record) => record.name === 'spawn_pause')
    expect(pause).toBeTruthy()
    expect(pause.status).toBe('ok')
    expect(pause.reason).toContain('/tmp/manifest.json')
  })

  it('returns what the handler-runner returned', async () => {
    const outcome = await invoke(async (state) => state)
    expect(outcome).toMatchObject({ outcome: 'closed' })
  })

  it('declares the stage inputs on open and its outputs on close', async () => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    await invoke(async (state) => state, 'final_report')

    const io = kinds(readTrace(runDir), 'io')
    const out = io.find((record) => record.direction === 'out' && record.path.endsWith('final_report.md'))
    expect(out).toBeTruthy()
    expect(out.declared).toBe(true)
    expect(out.present).toBe(true)
    expect(out.bytes).toBe(9)
  })

  it('records a declared output that never landed as absent, not as empty', async () => {
    await invoke(async (state) => state, 'final_report')

    const out = kinds(readTrace(runDir), 'io').find((record) => record.direction === 'out')
    expect(out.present).toBe(false)
    expect(out.bytes).toBeNull()
  })

  it('declares no outputs on a pause — the stage has not ended', async () => {
    const original = console.log
    console.log = () => {}
    try {
      await invoke(async () => { throw spawnSignal('/tmp/m.json') }, 'final_report')
    } finally {
      console.log = original
    }

    expect(kinds(readTrace(runDir), 'io').filter((record) => record.direction === 'out')).toEqual([])
  })

  // The one thing instrumentation must never do. A run directory that cannot be
  // written to (here: one that does not exist) makes every append fail, and the
  // stage still has to run and still has to return what it returned.
  it('runs the stage and returns normally when the trace channel is dead', async () => {
    const missing = join(runDir, 'gone')
    const result = await runStageTraced({
      handler: async (state) => state,
      state: saveableState(),
      stageOpts: {},
      opts: { runDir: missing, stage: 'init' },
    })
    expect(result).toMatchObject({ outcome: 'closed' })
    expect(existsSync(join(missing, 'trace.jsonl'))).toBe(false)
  })
})
