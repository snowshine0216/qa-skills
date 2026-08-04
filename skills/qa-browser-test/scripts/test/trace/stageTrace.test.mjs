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
import { runStageTraced, beginStageTrace, endStageTrace } from '../../lib/trace/stageTrace.mjs'
import { inspectPath } from '../../lib/trace/stageIoRecords.mjs'
import { spawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { recordManifestDispatch } from '../../lib/trace/llmTrace.mjs'

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const kinds = (records, kind) => records.filter((record) => record.kind === kind)

describe('inspectPath', () => {
  it('derives byte count and hash from the same immutable read', () => {
    const bytes = Buffer.from('one coherent snapshot')
    const result = inspectPath('/path/need-not-exist', () => bytes)

    expect(result).toEqual({
      present: true,
      bytes: bytes.length,
      sha256: '897f44d53c22a6534a2f9ad2d61a25f42cc877b90c3f0f891c70b1b680be12bd',
    })
  })

  it('distinguishes a measurement failure from a missing path', () => {
    const failure = Object.assign(new Error('device read failed'), { code: 'EIO' })
    expect(() => inspectPath('/broken', () => { throw failure })).toThrow(/device read failed/)
  })
})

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

  it('declares a dynamically named nested artifact produced by any stage', async () => {
    const ctx = await beginStageTrace(runDir, 'execution')
    const output = join(runDir, 'scenarios', 'dynamic-unit', 'screenshots', 'result.png')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(output, '..'), { recursive: true })
    writeFileSync(output, 'image bytes')
    await endStageTrace(ctx)

    expect(kinds(readTrace(runDir), 'io').find((row) => row.path === output)).toMatchObject({
      stage: 'execution', direction: 'out', declared: true, present: true,
    })
  })

  it('records complete applicability for an omitted init seed input', async () => {
    await invoke(async (state) => state, 'init')

    const seed = kinds(readTrace(runDir), 'io')
      .find((record) => record.direction === 'in' && record.path.endsWith('objects_to_create.seed.json'))
    expect(seed).toMatchObject({
      artifact_state: 'not_supplied',
      applicability_reason: expect.any(String),
      activation_condition: expect.any(String),
      impact: expect.any(String),
    })
  })

  it('uses the loaded task to explain an omitted seed before task.json exists on disk', async () => {
    rmSync(join(runDir, 'task.json'))
    await beginStageTrace(runDir, 'init', { inputs: {} })

    const seed = kinds(readTrace(runDir), 'io')
      .find((record) => record.direction === 'in' && record.path.endsWith('objects_to_create.seed.json'))
    expect(seed).toMatchObject({ artifact_state: 'not_supplied', applicability_reason: expect.any(String) })
  })

  it('uses the manifest version present at close to keep v2 outputs out of a v3 trace', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 3 }))
    await invoke(async (state) => state, 'test_plan')

    const outputs = kinds(readTrace(runDir), 'io')
      .filter((record) => record.direction === 'out')
      .map((record) => record.path)
    expect(outputs).toContain(join(runDir, 'coverage_execution_manifest.json'))
    expect(outputs).not.toContain(join(runDir, 'test_progress', 'manifest.json'))
  })

  it('preserves structured v3 feedback applicability on a skipped approval exit', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 3 }))
    await invoke(async (state) => ({
      ...state,
      task: {
        ...state.task,
        flags: { skip_confirm: true },
        stages: { user_plan_approval: { status: 'skipped' } },
      },
    }), 'user_plan_approval')

    const skipped = kinds(readTrace(runDir), 'io')
      .find((record) => record.direction === 'out' && record.path.endsWith('v3_user_feedback.md'))
    expect(skipped).toMatchObject({
      artifact_state: 'skipped',
      declared: false,
      applicability_reason: 'no feedback was solicited because --skip-confirm accepted the frozen manifest',
    })
  })

  it('preserves structured v3 feedback applicability on a normal approval exit', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 3 }))
    await invoke(async (state) => state, 'user_plan_approval')
    const normal = kinds(readTrace(runDir), 'io')
      .find((record) => record.direction === 'out' && record.path.endsWith('v3_user_feedback.md'))
    expect(normal).toMatchObject({
      artifact_state: 'not_supplied',
      declared: false,
      applicability_reason: 'feedback is produced only when the operator rejects the frozen manifest',
    })
  })

  // A required input and an optional read are different claims, and the io row
  // is where the difference is recorded. Passing `declared: true` for every row
  // — which this module did until the input tables were filled in — reports the
  // normal absence of a v1 run's frozen manifest as a missing required input.
  it('carries each declared input’s own required-or-optional flag', async () => {
    await invoke(async (state) => state, 'final_report')

    const inputs = kinds(readTrace(runDir), 'io').filter((record) => record.direction === 'in')
    const state = inputs.find((record) => record.path.endsWith('task.json'))
    const optional = inputs.find((record) => record.path.endsWith('coverage_execution_manifest.json'))

    expect(state.declared).toBe(true)
    expect(state.present).toBe(true)
    expect(optional.declared).toBe(false)
    expect(optional.present).toBe(false)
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

  // The negative contract, at the io table rather than at the writer. Filling in
  // the input tables put a `join(runDir, …)` in every stage's path where ten of
  // the thirteen previously had none, so a caller with no runDir went from a
  // harmless empty declaration to a TypeError out of a function documented as
  // "never throws" — an instrumentation defect turned into a dead stage, which is
  // exactly what appendInvocation already wraps its params builder to prevent.
  it('never throws when the run dir itself is unusable, whichever stage it is', async () => {
    for (const stage of ['init', 'execution', 'repro_report', 'github_issues']) {
      const ctx = await beginStageTrace(undefined, stage)
      expect(ctx, stage).toMatchObject({ stage })
    }
  })

  // A table bug on a HEALTHY run dir is a different case: there the trace can be
  // written, so the failure is recorded in it rather than swallowed.
  it('records an unresolvable io declaration as a failed step instead of silently declaring nothing', async () => {
    await beginStageTrace(runDir, 'execution', null, { resolveIo: () => { throw new Error('table exploded') } })

    const step = kinds(readTrace(runDir), 'step').find((record) => record.name === 'declared_io_unresolved')
    expect(step).toBeTruthy()
    expect(step.status).toBe('failed')
    expect(step.reason).toContain('table exploded')
    // And the stage still opened.
    expect(kinds(readTrace(runDir), 'stage').map((record) => record.lifecycle)).toEqual(['open'])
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

// The llm channel, wired at the two exits of the stage bracket.
//
// A spawning stage's manifest path arrives here and nowhere else — a dozen sites
// write manifests, one site knows the stage and attempt alongside the path — and a
// stage that CLOSES after a resume is the only moment "did the dispatched output
// land" is answerable.
describe('endStageTrace — the llm channel', () => {
  let runDir

  const manifestFor = (output, name = 'spawn_manifest_x.json') => {
    const path = join(runDir, name)
    writeFileSync(path, JSON.stringify({
      requests: [{ openclaw: { agentName: 'qa-dep-classifier', args: { label: 'dep', task: 'do it', output_file: output } } }],
    }), 'utf8')
    return path
  }

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-stage-llm-'))  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('records the dispatch when a stage pauses for a subagent', async () => {
    const ctx = await beginStageTrace(runDir, 'dependency_classification')
    await endStageTrace(ctx, { paused: true, manifestPath: manifestFor(join(runDir, 'out.json')) })

    const [call] = kinds(readTrace(runDir), 'llm')
    expect(call.lifecycle).toBe('dispatched')
    expect(call.agent_name).toBe('qa-dep-classifier')
    expect(existsSync(call.prompt_path)).toBe(true)
  })

  it('completes that dispatch when a later close finds the output on disk', async () => {
    const output = join(runDir, 'out.json')
    const paused = await beginStageTrace(runDir, 'dependency_classification')
    await endStageTrace(paused, { paused: true, manifestPath: manifestFor(output) })

    writeFileSync(output, '{"ok":true}', 'utf8')
    const resumed = await beginStageTrace(runDir, 'dependency_classification')
    await endStageTrace(resumed, {})

    const lifecycles = kinds(readTrace(runDir), 'llm').map((row) => row.lifecycle)
    expect(lifecycles).toEqual(['dispatched', 'completed'])
  })

  it('fails the dispatch when the stage closes and the output is absent', async () => {
    const paused = await beginStageTrace(runDir, 'dependency_classification')
    await endStageTrace(paused, { paused: true, manifestPath: manifestFor(join(runDir, 'never.json')) })

    const resumed = await beginStageTrace(runDir, 'dependency_classification')
    await endStageTrace(resumed, {})

    const terminal = kinds(readTrace(runDir), 'llm').at(-1)
    expect(terminal.lifecycle).toBe('failed')
    expect(terminal.reason).toContain('never.json')
  })

  it('sweeps a post-completion stage when its resumed invocation closes', async () => {
    const ctx = await beginStageTrace(runDir, 'repro_report')
    const outputPath = join(runDir, 'repro.md')
    await recordManifestDispatch(runDir, { stage: 'repro_report', attempt: ctx.attempt, manifestPath: manifestFor(outputPath) })
    writeFileSync(outputPath, '# report', 'utf8')
    await endStageTrace(ctx, {})

    const calls = kinds(readTrace(runDir), 'llm')
    expect(calls).toHaveLength(2)
    expect(calls.at(-1).lifecycle).toBe('completed')
  })

  it('leaves a stage that dispatched nothing with no llm rows at all', async () => {
    const ctx = await beginStageTrace(runDir, 'init')
    await endStageTrace(ctx, {})
    expect(kinds(readTrace(runDir), 'llm')).toHaveLength(0)
  })
})
