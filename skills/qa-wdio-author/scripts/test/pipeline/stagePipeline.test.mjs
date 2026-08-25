// qa-wdio-author's TRACE_PIPELINE: the reserved row set the shared
// completeness gate and stage rollup take their expectations from.
import { describe, it, expect } from 'vitest'
import { STAGE_ORDER, TRACE_PIPELINE } from '../../lib/pipeline/stagePipeline.mjs'

const EXPECTED = [
  'init', 'inputs', 'bind', 'plan', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]

describe('TRACE_PIPELINE', () => {
  it('reserves ten stages in order', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.stage)).toEqual(EXPECTED)
    expect(STAGE_ORDER).toEqual(EXPECTED)
  })

  it('numbers index densely from 0 in pipeline order', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.index)).toEqual(
      TRACE_PIPELINE.map((_, index) => index),
    )
  })

  it('uses the stage name as its own gate id', () => {
    for (const entry of TRACE_PIPELINE) expect(entry.gate).toBe(entry.stage)
  })

  it('does not flag any stage as post_completion', () => {
    const flagged = TRACE_PIPELINE.filter((entry) => entry.post_completion).map((entry) => entry.stage)
    expect(flagged).toEqual([])
  })

  it('is frozen, entries included', () => {
    expect(Object.isFrozen(TRACE_PIPELINE)).toBe(true)
    for (const entry of TRACE_PIPELINE) expect(Object.isFrozen(entry)).toBe(true)
  })
})
