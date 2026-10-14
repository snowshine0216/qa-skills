// Stage 2: generator-selected sequence. comprehensive stays today's PHASE_ORDER;
// simplified omits 3/4a/4c/4b/5a/6 and inserts the four v5 gates. v5 handlers
// fail closed on a missing required family until a live snapshot can be bound.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PHASE_ORDER,
  PHASE_ORDER_COMPREHENSIVE,
  PHASE_ORDER_SIMPLIFIED,
  PHASE_ORDER_UNION,
  isPhasePast,
  phaseOrderFor,
} from '../../lib/workflowState/phaseOrder.mjs'
import {
  PHASE_TO_GATE,
  TRACE_PIPELINE,
  tracePipelineFor,
} from '../../lib/workflowState/phasePipeline.mjs'
import { dispatchPhase } from '../../lib/cli/phaseDispatch.mjs'
import { runPhaseV5Generate } from '../../lib/generator/runPhaseV5Generate.mjs'

const OMITTED_GATES = [
  'phase_3_coverage_mapping',
  'phase_4a_subcategory_draft',
  'phase_4c_compress',
  'phase_4b_top_category_draft',
  'phase_5a_review_refactor',
  'phase_6_quality_refactor',
]

const V5_GATES = [
  'phase_v5_analyze',
  'phase_v5_outline',
  'phase_v5_draft',
  'phase_v5_review',
  'phase_v5_refactor',
]

const V5_PHASE_IDS = [
  'phase_v5_analyze',
  'phase_v5_draft',
  'phase_v5_review',
  'phase_v5_refactor',
]

const SIMPLIFIED_ORDER = [
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_clarification',
  ...V5_GATES,
  'phase_4_5_xf_audit',
  'phase_5b_checkpoint_refactor',
  'phase_7_finalization',
]

describe('phaseOrderFor', () => {
  it('comprehensive equals today\'s PHASE_ORDER', () => {
    expect(phaseOrderFor('comprehensive')).toEqual([...PHASE_ORDER])
    expect(PHASE_ORDER_COMPREHENSIVE).toEqual([...PHASE_ORDER])
  })

  it('unknown or missing generator is comprehensive, never inferred simplified', () => {
    expect(phaseOrderFor(undefined)).toEqual([...PHASE_ORDER])
    expect(phaseOrderFor(null)).toEqual([...PHASE_ORDER])
    expect(phaseOrderFor('')).toEqual([...PHASE_ORDER])
    expect(phaseOrderFor('legacy')).toEqual([...PHASE_ORDER])
  })

  it('simplified omits 3/4a/4c/4b/5a/6 and includes the four v5 gates + 4.5 + 5b + 7', () => {
    const order = phaseOrderFor('simplified')
    expect(order).toEqual(SIMPLIFIED_ORDER)
    expect(PHASE_ORDER_SIMPLIFIED).toEqual(SIMPLIFIED_ORDER)
    for (const gate of OMITTED_GATES) expect(order).not.toContain(gate)
    for (const gate of V5_GATES) expect(order).toContain(gate)
  })
})

describe('isPhasePast across generator orders', () => {
  it('does not treat v5_refactor as past 4.5 — jumping would skip the XF audit', () => {
    expect(isPhasePast('phase_v5_refactor', 'phase_4_5_xf_audit')).toBe(false)
    expect(isPhasePast('phase_v5_refactor', 'phase_4_5_xf_audit', PHASE_ORDER_SIMPLIFIED)).toBe(false)
  })

  it('resume after 4.5 treats v5 generate as already past so --resume does not re-open it', () => {
    expect(PHASE_ORDER_UNION).toHaveLength(20)
    expect(PHASE_ORDER_UNION.slice(4, 11)).toEqual([
      'phase_2_5_coverage_spine',
      'phase_clarification',
      ...V5_GATES,
    ])
    expect(isPhasePast('phase_4_5_xf_audit', 'phase_v5_analyze')).toBe(true)
    expect(isPhasePast('phase_7_finalization', 'phase_v5_draft')).toBe(true)
  })

  it('still sees 4b as past 4c on the comprehensive default', () => {
    expect(isPhasePast('phase_4b_top_category_draft', 'phase_4c_compress')).toBe(true)
  })
})

describe('tracePipelineFor', () => {
  it('comprehensive reserved set stays length 15 and matches TRACE_PIPELINE', () => {
    expect(TRACE_PIPELINE).toHaveLength(15)
    expect(tracePipelineFor('comprehensive')).toEqual(TRACE_PIPELINE)
  })

  it('simplified reserved set matches the replacement-boundary sequence', () => {
    const pipeline = tracePipelineFor('simplified')
    expect(pipeline.map((entry) => entry.gate)).toEqual(SIMPLIFIED_ORDER)
    expect(pipeline.map((entry) => entry.stage)).toEqual([
      'phase0',
      'phase0_5',
      'phase1',
      'phase2',
      'phase2_5',
      'phase_clarification',
      'phase_v5_analyze',
      'phase_v5_outline',
      ...V5_PHASE_IDS.slice(1),
      'phase4_5',
      'phase5b',
      'phase7',
    ])
    for (const omitted of ['phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase6']) {
      expect(pipeline.map((entry) => entry.stage)).not.toContain(omitted)
    }
  })

  it('maps each v5 phase id onto a joinable gate', () => {
    for (const phaseId of V5_PHASE_IDS) {
      expect(PHASE_TO_GATE[phaseId]).toBe(phaseId)
    }
  })
})

describe('v5 generate fail-closed before wrap outputs', () => {
  it('empty unprepared runDir fails closed on missing required family', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fqpo-v5-empty-'))
    try {
      await expect(runPhaseV5Generate('phase_v5_analyze', 'FEAT', runDir)).rejects.toThrow(
        /missing required source family: jira/,
      )
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it.each(V5_PHASE_IDS)('dispatchPhase(%s) fails closed on missing required family', async (phaseId) => {
    const runDir = mkdtempSync(join(tmpdir(), 'fqpo-v5-halt-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    try {
      await expect(dispatchPhase(phaseId, 'FEAT-V5', runDir, false)).rejects.toThrow(
        /missing required source family: jira/,
      )
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
