// qa-wdio-author's TRACE_PIPELINE: the reserved row set the shared
// completeness gate and stage rollup take their expectations from.
import { describe, it, expect } from 'vitest'
import {
  STAGE_ORDER,
  TRACE_PIPELINE,
  pipelineForProfile,
  pipelineForRun,
} from '../../lib/pipeline/stagePipeline.mjs'

const LEGACY = [
  'init', 'inputs', 'bind', 'plan', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]
const GENERIC_V2 = [
  'init', 'inputs', 'analyze', 'plan', 'bind', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]

describe('TRACE_PIPELINE', () => {
  it('reserves ten stages in order', () => {
    expect(TRACE_PIPELINE.map((entry) => entry.stage)).toEqual(LEGACY)
    expect(STAGE_ORDER).toEqual(LEGACY)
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

describe('pipelineForProfile', () => {
  it('returns the original ten rows for legacy-v1', () => {
    expect(pipelineForProfile('legacy-v1').map((entry) => entry.stage)).toEqual(LEGACY)
  })

  it('returns eleven generic-v2 rows with analyze after inputs and bind after plan', () => {
    expect(pipelineForProfile('generic-v2').map((entry) => entry.stage)).toEqual(GENERIC_V2)
  })

  it('throws on an unknown profile', () => {
    expect(() => pipelineForProfile('nope')).toThrow(/unknown workflow profile/)
  })
})

describe('pipelineForRun', () => {
  it('selects legacy-v1 when workflow.profile is missing or blank', () => {
    expect(pipelineForRun({}).map((entry) => entry.stage)).toEqual(LEGACY)
    expect(pipelineForRun({ workflow: { profile: '  ' } }).map((entry) => entry.stage)).toEqual(LEGACY)
  })

  it('selects generic-v2 from workflow.profile', () => {
    expect(pipelineForRun({ workflow: { profile: 'generic-v2' } }).map((entry) => entry.stage))
      .toEqual(GENERIC_V2)
  })

  it('treats an unknown profile as legacy-v1 so the dashboard never throws', () => {
    expect(pipelineForRun({ workflow: { profile: 'nope' } }).map((entry) => entry.stage))
      .toEqual(LEGACY)
  })
})
