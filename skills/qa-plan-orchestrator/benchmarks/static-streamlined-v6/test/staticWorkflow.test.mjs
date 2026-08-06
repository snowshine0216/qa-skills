import { describe, expect, it } from 'vitest'
import { CALL_SEQUENCES } from '../lib/profileContract.mjs'

const loadSubject = async () => import('../lib/staticWorkflow.mjs').catch(() => ({
  initialWorkflowState: () => ({ completed_calls: [] }),
  nextStaticCall: () => ({ responsibility: 'module_missing' }),
  recordStaticCompletion: () => { throw new Error('module missing') },
  validateStaticWorkflow: () => ['module missing'],
}))

const profile = (profileId = 'static-s4') => ({
  profile_id: profileId,
  call_sequence: CALL_SEQUENCES[profileId],
  call_budget: CALL_SEQUENCES[profileId].length,
})

describe('static workflow', () => {
  it('advances only through the pinned profile sequence', async () => {
    const { initialWorkflowState, nextStaticCall, recordStaticCompletion } = await loadSubject()
    let state = initialWorkflowState(profile())

    for (const [sequenceIndex, responsibility] of CALL_SEQUENCES['static-s4'].entries()) {
      expect(nextStaticCall(profile(), state)).toMatchObject({ responsibility, sequence_index: sequenceIndex, complete: false })
      state = recordStaticCompletion(profile(), state, { responsibility, sequence_index: sequenceIndex })
    }

    expect(nextStaticCall(profile(), state)).toEqual({ complete: true, calls_used: 4, calls_remaining: 0 })
  })

  it.each([
    ['reorder', { responsibility: 'coverage_package', sequence_index: 1 }],
    ['skip', { responsibility: 'unified_audit', sequence_index: 2 }],
    ['add', { responsibility: 'invented_review', sequence_index: 0 }],
  ])('rejects an attempted %s', async (_name, completion) => {
    const { initialWorkflowState, recordStaticCompletion } = await loadSubject()
    expect(() => recordStaticCompletion(profile(), initialWorkflowState(profile()), completion)).toThrow(/expected coverage_spine/)
  })

  it('rejects retry and ignores generated routing content', async () => {
    const { initialWorkflowState, nextStaticCall, recordStaticCompletion, validateStaticWorkflow } = await loadSubject()
    const first = recordStaticCompletion(profile(), initialWorkflowState(profile()), {
      responsibility: 'coverage_spine', sequence_index: 0, generated_content: { next_action: 'final_refactor' },
    })

    expect(nextStaticCall(profile(), first).responsibility).toBe('coverage_package')
    expect(() => recordStaticCompletion(profile(), first, { responsibility: 'coverage_spine', sequence_index: 0 })).toThrow(/retry|expected coverage_package/)
    expect(validateStaticWorkflow(profile(), {
      completed_calls: [...first.completed_calls, { responsibility: 'invented_review', sequence_index: 1 }],
    })).toContain('completed calls do not match the pinned profile prefix')
  })
})
