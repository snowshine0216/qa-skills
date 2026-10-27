import { describe, it, expect } from 'vitest'
import { skillProfile } from '../skillRegistry.mjs'

const LEGACY = [
  'init', 'inputs', 'bind', 'plan', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]
const GENERIC_V2 = [
  'init', 'inputs', 'analyze', 'plan', 'bind', 'author',
  'local_run', 'pr', 'ci_job', 'ci_run', 'finalize',
]

describe('qa-wdio-author pipelineForRun', () => {
  const profile = skillProfile('qa-wdio-author')

  it('keeps a legacy fixture on the original ten rows, bind before plan, no analyze', () => {
    const stages = profile.pipelineForRun({}).map((row) => row.stage)
    expect(stages).toEqual(LEGACY)
    expect(stages.indexOf('bind')).toBeLessThan(stages.indexOf('plan'))
    expect(stages).not.toContain('analyze')
  })

  it('reserves eleven generic-v2 rows with analyze after inputs and bind after plan', () => {
    const stages = profile.pipelineForRun({ workflow: { profile: 'generic-v2' } }).map((row) => row.stage)
    expect(stages).toEqual(GENERIC_V2)
    expect(stages.indexOf('analyze')).toBe(stages.indexOf('inputs') + 1)
    expect(stages.indexOf('bind')).toBe(stages.indexOf('plan') + 1)
  })

  it('labels analyze so a reserved v2 row is not mute', () => {
    expect(profile.phaseNotes.analyze.label).toMatch(/\S/)
    expect(profile.phaseNotes.analyze.note).toMatch(/\S/)
  })

  it('documents plan-feedback revision and generic-plan intake on reserved notes', () => {
    expect(profile.phaseNotes.plan.note).toMatch(/--plan-feedback/)
    expect(profile.phaseNotes.plan.note).toMatch(/never approves/)
    expect(profile.phaseNotes.inputs.note).toMatch(/freezes the whole supplied plan/)
    expect(profile.phaseNotes.inputs.note).toMatch(/arbitrary filenames and layouts are accepted/i)
    expect(profile.phaseNotes.inputs.note).toMatch(/optional QPO metadata enriches scope/i)
  })
})
