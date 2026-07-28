// B1 — qa-browser-test's TRACE_PIPELINE: the reserved row set the shared
// completeness gate and stage rollup take their expectations from.
import { describe, it, expect } from 'vitest'
import { STAGE_ORDER } from '../../lib/run-context/workflowState.mjs'
import { TRACE_PIPELINE, POST_COMPLETION_STAGES } from '../../lib/run-context/stagePipeline.mjs'
import { STAGE_HANDLERS } from '../../lib/pipeline/stageDispatch.mjs'

describe('TRACE_PIPELINE', () => {
  it('opens with STAGE_ORDER, in STAGE_ORDER order', () => {
    expect(TRACE_PIPELINE.slice(0, STAGE_ORDER.length).map((entry) => entry.stage)).toEqual([...STAGE_ORDER])
  })

  it('appends the post-completion stages after them', () => {
    expect(TRACE_PIPELINE.slice(STAGE_ORDER.length).map((entry) => entry.stage)).toEqual([...POST_COMPLETION_STAGES])
  })

  it('flags exactly the post-completion stages', () => {
    const flagged = TRACE_PIPELINE.filter((entry) => entry.post_completion).map((entry) => entry.stage)
    expect(flagged).toEqual([...POST_COMPLETION_STAGES])
  })

  it('numbers index densely from 0 in pipeline order', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.index)).toEqual(TRACE_PIPELINE.map((_, index) => index))
  })

  // qa-plan-orchestrator has TWO vocabularies (phase ids and gate ids) and needs
  // a join table. qa-browser-test has one name per stage, so `gate` repeats it
  // rather than being null — a null gate would render every violation and every
  // workbook row with a blank stage column.
  it('uses the stage name as its own gate id', () => {
    for (const entry of TRACE_PIPELINE) expect(entry.gate).toBe(entry.stage)
  })

  // The gate reads this list as the set of stages that CAN run. A stage the
  // dispatcher can serve but the pipeline never lists is invisible to every
  // report; one the pipeline lists but no handler serves is a permanent
  // not_run row nothing can ever satisfy.
  it('names exactly the stages the dispatcher can serve', () => {
    expect([...TRACE_PIPELINE.map((entry) => entry.stage)].sort())
      .toEqual(Object.keys(STAGE_HANDLERS).sort())
  })

  it('is frozen, entries included', () => {
    expect(Object.isFrozen(TRACE_PIPELINE)).toBe(true)
    for (const entry of TRACE_PIPELINE) expect(Object.isFrozen(entry)).toBe(true)
  })
})
