import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'

const laterStages = STAGE_ORDER.filter((stage) => stage !== 'init' && stage !== 'inputs')

function readJsonl(path) {
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-wdio-author', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}

describe('runSkill mint + inputs halt', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-author-mint-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  const envFor = () => ({ ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot })

  it('mints run.json and task.json, leaves later stages not started, and exits 5', async () => {
    const result = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toContain('HALT_REASON: inputs-unconfirmed')
    expect(result.haltText).toContain('NEXT_ACTION:')

    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const mintedId = basename(runDir)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

    expect(run.run_id).toBe(mintedId)
    expect(task.run_id).toBe(mintedId)
    expect(run.feature).toBe('BCED-5250')
    expect(task.feature).toBe('BCED-5250')
    expect(run.workflow.profile).toBe('generic-v2')
    expect(run.contract_schema_version).toBe('wdio-author-contract/v1')
    expect(task.stages.analyze.status).toBe('pending')
    expect(run.run_key).toMatch(/^[0-9a-f-]{36}$/i)
    expect(run.started_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(run.finalized_at).toBeNull()
    expect(run).toHaveProperty('version_at_start')
    expect(run).toHaveProperty('git_sha')
    expect(run).toHaveProperty('flags')
    expect(run.operator_request_capture.captured).toBe(false)
    expect(task.overall_status).toBe('blocked')
    expect(task.stages.init.status).toBe('completed')
    expect(task.stages.inputs.status).toBe('halted')
    for (const stage of laterStages) {
      expect(task.stages[stage].status).toBe('pending')
    }
    expect(task).not.toHaveProperty('password')
    expect(run).not.toHaveProperty('password')
    expect(task.role_env).toEqual({})
    expect(JSON.stringify({ run, task })).not.toMatch(/password/i)
  })

  it('writes init start+end and inputs start without end; later stages have no cost start', async () => {
    await runSkill({ argv: ['BCED-5250'], env: envFor() })
    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const events = readJsonl(join(runDir, COST_EVENTS_FILENAME))
    const lifecycle = events.filter((event) => event.kind === 'start' || event.kind === 'end')
    expect(lifecycle.map((event) => `${event.stage}:${event.kind}:${event.lifecycle}`)).toEqual([
      'init:start:open',
      'init:end:close',
      'inputs:start:open',
    ])
    for (const stage of laterStages) {
      expect(lifecycle.some((event) => event.stage === stage)).toBe(false)
    }
  })

  it('writes halt_inputs.md and a phase_halt step, without closing inputs', async () => {
    const result = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    const runDir = soleRunDir(mainRoot, 'BCED-5250')
    const haltFile = readFileSync(join(runDir, 'halt_inputs.md'), 'utf8')
    expect(haltFile).toContain('HALT_REASON: inputs-unconfirmed')
    expect(haltFile).toContain('NEXT_ACTION:')
    expect(haltFile).toContain(`--run-id ${result.runId}`)

    const trace = readJsonl(join(runDir, 'trace.jsonl'))
    const haltStep = trace.find((record) => record.kind === 'step' && record.name === 'phase_halt')
    expect(haltStep.status).toBe('halted')
    expect(haltStep.stage).toBe('inputs')
    expect(trace.some((record) => record.kind === 'stage' && record.stage === 'inputs' && record.lifecycle === 'close')).toBe(false)
    expect(trace.some((record) => record.kind === 'stage' && record.stage === 'inputs' && record.lifecycle === 'fail')).toBe(false)
  })

  it('refuses a second fresh start over the unfinalized run', async () => {
    const first = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    expect(first.exitCode).toBe(5)
    const second = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    expect(second.exitCode).toBe(3)
    expect(second.stderr).toMatch(/--resume/)
    expect(readdirSync(join(mainRoot, 'output', 'qa-wdio-author', 'BCED-5250', 'runs'))).toHaveLength(1)
  })

  it('reuses the unique unfinalized run on --resume and still halts inputs', async () => {
    const first = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    const second = await runSkill({ argv: ['BCED-5250', '--resume'], env: envFor() })
    expect(second.exitCode).toBe(5)
    expect(second.runDir).toBe(first.runDir)
    expect(readdirSync(join(mainRoot, 'output', 'qa-wdio-author', 'BCED-5250', 'runs'))).toHaveLength(1)
    const events = readJsonl(join(first.runDir, COST_EVENTS_FILENAME))
    expect(events.filter((event) => event.stage === 'inputs' && event.kind === 'start')).toHaveLength(1)
    expect(events.some((event) => event.stage === 'inputs' && event.kind === 'end')).toBe(false)
  })

  it('captures --request-file into operator_request', async () => {
    const requestFile = join(mainRoot, 'request.txt')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(requestFile, 'author the tracer suite\n', 'utf8')
    await runSkill({ argv: ['BCED-5250', '--request-file', requestFile], env: envFor() })
    const run = JSON.parse(readFileSync(join(soleRunDir(mainRoot, 'BCED-5250'), 'run.json'), 'utf8'))
    expect(run.operator_request.text).toBe('author the tracer suite')
    expect(run).not.toHaveProperty('operator_request_capture')
  })
})
