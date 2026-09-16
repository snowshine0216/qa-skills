// leftovers-after-dashboard-enhancements.md §1's own proof, and the reason this
// file exists rather than one more case inside stageDeclaredIo.test.mjs: that
// suite asks the pure table what it would declare, this one drives the real
// bracket and reads what actually landed in trace.jsonl. The defect it pins was
// invisible to the table's unit tests — the table answered honestly for the three
// stages it had entries for, and the dashboard rendered "no input files declared"
// for the other ten because nothing ever asked the other ten.
//
// The shape is #493's proof for qa-plan-orchestrator's fourteen phases, repeated
// for qa-browser-test's fourteen stages: every stage the dispatcher can serve,
// through the real beginStageTrace, against a temp run dir.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beginStageTrace } from '../../lib/trace/stageTrace.mjs'
import { STAGE_HANDLERS } from '../../lib/pipeline/stageDispatch.mjs'

const STAGES = Object.keys(STAGE_HANDLERS)

const readTrace = (runDir) => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const inputRows = (records, stage) => records
  .filter((record) => record.kind === 'io' && record.direction === 'in' && record.stage === stage)

describe('beginStageTrace — declared inputs, every stage', () => {
  let runDir

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-declared-inputs-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  const openEveryStage = async () => {
    for (const stage of STAGES) await beginStageTrace(runDir, stage, { run_id: 'BCIN-8194' })
    return readTrace(runDir)
  }

  it('declares at least one input for all fourteen stages, not one of fourteen', async () => {
    const records = await openEveryStage()

    const withInputs = STAGES.filter((stage) => inputRows(records, stage).length > 0)
    expect(withInputs).toEqual(STAGES)
    expect(withInputs).toHaveLength(14)
  })

  it('gives every stage the two state files loadState reads', async () => {
    const records = await openEveryStage()

    for (const stage of STAGES) {
      const paths = inputRows(records, stage).map((row) => row.path)
      expect(paths, stage).toContain(join(runDir, 'task.json'))
      expect(paths, stage).toContain(join(runDir, 'run.json'))
    }
  })

  // An absent declared input is recorded as absent — `present: false` with null
  // bytes, never `bytes: 0`, which would claim a real empty file.
  it('records an absent input as absent rather than as empty', async () => {
    const records = await openEveryStage()

    const absent = inputRows(records, 'execution').find((row) => row.path.endsWith('coverage_execution_manifest.json'))
    expect(absent.present).toBe(false)
    expect(absent.bytes).toBeNull()
    expect(absent.sha256).toBeNull()
  })

  it('hashes an input that is really there', async () => {
    writeFileSync(join(runDir, 'task.json'), '{}\n')
    const records = await openEveryStage()

    const present = inputRows(records, 'execution').find((row) => row.path === join(runDir, 'task.json'))
    expect(present.present).toBe(true)
    expect(present.bytes).toBe(3)
    expect(present.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  // Both flags reach the trace, per stage. init is the one stage that CREATES the
  // state files, so it reads them optionally; every other stage requires them.
  it('carries the required-or-optional flag per stage, not one constant', async () => {
    const records = await openEveryStage()

    const initState = inputRows(records, 'init').filter((row) => row.path === join(runDir, 'task.json'))
    const executionState = inputRows(records, 'execution').filter((row) => row.path === join(runDir, 'task.json'))

    expect(initState.map((row) => row.declared)).toEqual([false])
    expect(executionState.map((row) => row.declared)).toEqual([true])
  })
})
