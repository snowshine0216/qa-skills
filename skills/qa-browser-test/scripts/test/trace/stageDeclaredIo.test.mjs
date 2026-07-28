// B1 — what each qa-browser-test stage declares it reads and writes.
//
// The discipline this file pins is the same one qa-plan-orchestrator's
// phaseDeclaredIo states in its header: a GUESSED path is strictly worse than no
// declaration, because the completeness gate turns "declared but absent" into a
// violation, and a path no branch was ever going to write becomes a permanent
// false one. So the table is short, every entry is grounded in the write site
// that produces it, and a stage with no run-dir artifact of its own is expected
// to declare nothing.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { declaredStageIo } from '../../lib/trace/stageDeclaredIo.mjs'
import { TRACE_PIPELINE } from '../../lib/run-context/stagePipeline.mjs'

const RUN_DIR = '/runs/BCIN-8194'

describe('declaredStageIo', () => {
  it('declares init’s three run-dir writes', () => {
    expect(declaredStageIo('init', RUN_DIR)).toEqual([
      { direction: 'out', path: join(RUN_DIR, 'task.json') },
      { direction: 'out', path: join(RUN_DIR, 'run.json') },
      { direction: 'out', path: join(RUN_DIR, 'context', 'environment.json') },
    ])
  })

  it('declares what dependency_classification reads', () => {
    expect(declaredStageIo('dependency_classification', RUN_DIR)).toEqual([
      { direction: 'in', path: join(RUN_DIR, 'context', 'qa_plan_input.md') },
      { direction: 'in', path: join(RUN_DIR, 'context', 'environment.json') },
    ])
  })

  it('declares final_report’s one output', () => {
    expect(declaredStageIo('final_report', RUN_DIR)).toEqual([
      { direction: 'out', path: join(RUN_DIR, 'final_report.md') },
    ])
  })

  it('answers an empty list for a stage with no grounded run-dir artifact', () => {
    expect(declaredStageIo('profile_collection', RUN_DIR)).toEqual([])
    expect(declaredStageIo('user_plan_approval', RUN_DIR)).toEqual([])
  })

  it('answers an empty list for a name that is not a stage at all', () => {
    expect(declaredStageIo('not_a_stage', RUN_DIR)).toEqual([])
    expect(declaredStageIo(undefined, RUN_DIR)).toEqual([])
  })

  // Object.prototype pollution, the same trap stageHandlerFor's Object.hasOwn
  // guard exists for: an inherited member is truthy and would be called.
  it('answers an empty list for an inherited Object member', () => {
    expect(declaredStageIo('constructor', RUN_DIR)).toEqual([])
    expect(declaredStageIo('toString', RUN_DIR)).toEqual([])
  })

  it('declares nothing for a stage the pipeline does not list', () => {
    const known = new Set(TRACE_PIPELINE.map((entry) => entry.stage))
    for (const stage of ['prep-batch', 'dispatch-batch', 'commit-batch']) {
      expect(known.has(stage)).toBe(false)
      expect(declaredStageIo(stage, RUN_DIR)).toEqual([])
    }
  })

  it('emits inputs before outputs, and absolute paths under the run dir', () => {
    for (const entry of TRACE_PIPELINE) {
      const io = declaredStageIo(entry.stage, RUN_DIR)
      const firstOut = io.findIndex((row) => row.direction === 'out')
      const lastIn = io.map((row) => row.direction).lastIndexOf('in')
      if (firstOut !== -1 && lastIn !== -1) expect(lastIn).toBeLessThan(firstOut)
      for (const row of io) expect(row.path.startsWith(RUN_DIR)).toBe(true)
    }
  })
})
