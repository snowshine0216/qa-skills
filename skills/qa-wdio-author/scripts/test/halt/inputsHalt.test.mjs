import { describe, it, expect } from 'vitest'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { E2E_ZERO_LIBRARY } from '../../lib/inputs/e2eSuggestions.mjs'
import { missingInputFields } from '../../lib/inputs/missingFields.mjs'
import { formatInputsHalt, resumeCommand } from '../../lib/halt/inputsHalt.mjs'

describe('missingInputFields', () => {
  it('lists --qa-plan and --automation-user and not --ineligible-user', () => {
    expect(missingInputFields({})).toEqual([
      '--qa-plan is required (basename qa_plan_final.md; no default)',
      '--automation-user is required (no default)',
    ])
  })

  it('omits a supplied field', () => {
    expect(missingInputFields({ qaPlan: '/tmp/qa_plan_final.md' })).toEqual([
      '--automation-user is required (no default)',
    ])
  })

  it('does not treat omitted --env as missing', () => {
    expect(missingInputFields({ env: 'u6btx' }).join('\n')).not.toMatch(/--env/)
  })
})

describe('formatInputsHalt', () => {
  const halt = formatInputsHalt({
    feature: 'BCED-5250',
    runId: '20260824T000000Z-abcd1234',
    missing: missingInputFields({}),
  })

  it('emits the packed inputs-unconfirmed structured block', () => {
    expect(halt).toContain('HALT_REASON: inputs-unconfirmed')
    expect(halt).toContain('PHASE: inputs')
    expect(halt).toMatch(/EXPECTED_INPUT:/)
    expect(halt).toMatch(/EXPECTED_OUTPUT:/)
    expect(halt).toContain('NEXT_ACTION:')
    expect(halt).toContain('--qa-plan')
    expect(halt).toContain('--automation-user')
    expect(halt).toContain('--resume')
    expect(halt).toContain('--run-id 20260824T000000Z-abcd1234')
    expect(halt).toContain('bash skills/qa-wdio-author/scripts/run.sh BCED-5250')
  })

  it('lists every missing field and does not require --ineligible-user', () => {
    expect(halt).toMatch(/--qa-plan is required/)
    expect(halt).toMatch(/--automation-user is required/)
    expect(halt).not.toMatch(/--ineligible-user/)
    expect(halt).not.toMatch(/password/i)
  })

  it('is classified as an operator-ask halt', () => {
    expect(isOperatorAskHalt(halt)).toBe(true)
  })
})

describe('resumeCommand ineligible and qa-plan hint', () => {
  const base = { feature: 'BCED-5250', runId: '20260824T000000Z-abcd1234' }

  it('includes --ineligible-user when required and missing', () => {
    const command = resumeCommand({ ...base, requireIneligibleUser: true })
    expect(command).toContain('--ineligible-user <name>')
    expect(command).toContain('--resume')
    expect(command).toContain('--run-id 20260824T000000Z-abcd1234')
  })

  it('uses the supplied ineligible name when required', () => {
    const command = resumeCommand({
      ...base,
      requireIneligibleUser: true,
      ineligibleUser: 'hidden',
    })
    expect(command).toContain('--ineligible-user hidden')
  })

  it('omits --ineligible-user when it is not required', () => {
    const command = resumeCommand({ ...base, ineligibleUser: 'hidden' })
    expect(command).not.toMatch(/--ineligible-user/)
  })

  it('uses qaPlanHint only when qa-plan is missing', () => {
    const hint = '/tmp/qpo/qa_plan_final.md'
    const hinted = resumeCommand({ ...base, qaPlanHint: hint })
    expect(hinted).toContain(`--qa-plan ${hint}`)
    const supplied = resumeCommand({
      ...base,
      qaPlan: '/tmp/wrong/qa_plan.md',
      qaPlanHint: hint,
    })
    expect(supplied).toContain('--qa-plan /tmp/wrong/qa_plan.md')
    expect(supplied).not.toContain(hint)
  })

  it('packs zero-Library copy without inlining skip bullets or passwords', () => {
    const halt = formatInputsHalt({
      ...base,
      missing: [E2E_ZERO_LIBRARY],
    })
    expect(halt).toContain('HALT_REASON: inputs-unconfirmed')
    expect(halt).toContain('0 Library-authorable E2e-coverage suggestions')
    expect(halt).toContain('qa_plan_final.md')
    expect(halt).toContain('### E2e-coverage suggestions')
    expect(halt).not.toMatch(/`PR-/)
    expect(halt).not.toMatch(/password/i)
    expect(halt).not.toMatch(/--ineligible-user/)
  })

  it('never mentions password', () => {
    const halt = formatInputsHalt({
      ...base,
      missing: missingInputFields({}, { requireIneligibleUser: true }),
      requireIneligibleUser: true,
      qaPlanHint: '/tmp/qpo/qa_plan_final.md',
    })
    expect(halt).toContain('--ineligible-user')
    expect(halt).toContain('--qa-plan /tmp/qpo/qa_plan_final.md')
    expect(halt).not.toMatch(/password/i)
    expect(isOperatorAskHalt(halt)).toBe(true)
  })
})
