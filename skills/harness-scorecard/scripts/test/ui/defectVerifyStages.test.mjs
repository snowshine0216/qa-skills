// Defect verify stages (SPEC defect-verify-auto-mode C5): a step with no recorded phase takes its phase from the
// defect-verify step name, so each stage gets its own colour; '(between steps)' and unknown names stay unphased. Pure.
import { describe, expect, it } from 'vitest'
import { stagesOf } from '../../lib/ui/defectVerifyStages.mjs'

const step = (name, extra = {}) => ({ name, group: 'agent', llm_cost_usd: 0.1, ai_seconds: 3, ...extra })

describe('stagesOf: phase fallback for records written before phases (C5)', () => {
  it('maps every defect-verify step name to its owner phase when phase is missing', () => {
    const names = ['read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm', 'verdict', 'approve-verdict', 'comment', 'apply']
    expect(stagesOf({ steps: names.map((n) => step(n)) }).map((s) => s.phase)).toEqual([
      'Jira read', 'Build inclusion', 'Case plan', 'Case plan', 'Case verify', 'Verdict', 'Verdict', 'Comment post', 'Apply',
    ])
  })

  it('keeps a recorded phase over the name mapping', () => {
    expect(stagesOf({ steps: [step('read-ticket', { phase: 'Build inclusion' })] })[0].phase).toBe('Build inclusion')
  })

  it('leaves (between steps) and an unknown name unphased', () => {
    expect(stagesOf({ steps: [step('(between steps)'), step('mystery')] }).map((s) => s.phase)).toEqual([null, null])
  })
})

describe('stagesOf: model and thinking effort per stage', () => {
  it('carries the step model and effort', () => {
    const [s] = stagesOf({ steps: [step('read-ticket', { model: 'claude-opus-5-5', effort: 'high' })] })
    expect(s).toMatchObject({ model: 'claude-opus-5-5', effort: 'high' })
  })
  it('is null when the step records neither', () => {
    expect(stagesOf({ steps: [step('read-ticket')] })[0]).toMatchObject({ model: null, effort: null })
  })
})
