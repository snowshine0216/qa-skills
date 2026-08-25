import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { missingInputFields } from '../../lib/inputs/missingFields.mjs'
import { privilegeHideRequiresIneligibleUser } from '../../lib/inputs/privilegeHide.mjs'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const QA_PLAN_REQUIRED = '--qa-plan is required (basename qa_plan_final.md; no default)'
const AUTOMATION_REQUIRED = '--automation-user is required (no default)'
const INELIGIBLE_REQUIRED = '--ineligible-user is required (no default)'
const BASENAME_ERROR = '--qa-plan basename must be qa_plan_final.md (got qa_plan.md)'

describe('missingInputFields', () => {
  it('lists --qa-plan and --automation-user and not --ineligible-user by default', () => {
    expect(missingInputFields({})).toEqual([QA_PLAN_REQUIRED, AUTOMATION_REQUIRED])
  })

  it('omits a supplied field', () => {
    expect(missingInputFields({ qaPlan: '/tmp/qa_plan_final.md' })).toEqual([AUTOMATION_REQUIRED])
  })

  it('does not treat omitted --env as missing and never mentions password', () => {
    const text = missingInputFields({ env: 'u6btx' }).join('\n')
    expect(text).not.toMatch(/--env/)
    expect(text).not.toMatch(/password/i)
  })

  it('includes qaPlanErrors and does not also add the generic required line', () => {
    expect(missingInputFields(
      { qaPlan: '/tmp/qa_plan.md', automationUser: 'eligible' },
      { qaPlanErrors: [BASENAME_ERROR] },
    )).toEqual([BASENAME_ERROR])
  })

  it('does not duplicate the required line when qaPlanErrors already covers a blank path', () => {
    expect(missingInputFields({}, { qaPlanErrors: [QA_PLAN_REQUIRED] })).toEqual([
      QA_PLAN_REQUIRED,
      AUTOMATION_REQUIRED,
    ])
  })

  it('lists --ineligible-user only when the detector requires it and the name is blank', () => {
    expect(missingInputFields(
      { qaPlan: '/tmp/qa_plan_final.md', automationUser: 'eligible' },
      { requireIneligibleUser: true },
    )).toEqual([INELIGIBLE_REQUIRED])
  })

  it('omits --ineligible-user when requireIneligibleUser is false even if a name is set', () => {
    expect(missingInputFields(
      {
        qaPlan: '/tmp/qa_plan_final.md',
        automationUser: 'eligible',
        ineligibleUser: 'hidden',
      },
      { requireIneligibleUser: false },
    )).toEqual([])
  })

  it('omits --ineligible-user when it is required and already supplied', () => {
    expect(missingInputFields(
      {
        qaPlan: '/tmp/qa_plan_final.md',
        automationUser: 'eligible',
        ineligibleUser: 'hidden',
      },
      { requireIneligibleUser: true },
    )).toEqual([])
  })

  it('omits --ineligible-user when the without-scenario-26 fixture does not require it', () => {
    const plan = readFileSync(join(fixtures, 'qa_plan_without_scenario-26.md'), 'utf8')
    expect(privilegeHideRequiresIneligibleUser(plan)).toBe(false)
    expect(missingInputFields(
      { qaPlan: '/tmp/qa_plan_final.md', automationUser: 'eligible' },
      { requireIneligibleUser: privilegeHideRequiresIneligibleUser(plan) },
    )).toEqual([])
  })

  it('lists --ineligible-user when the with-scenario-26 fixture requires it', () => {
    const plan = readFileSync(join(fixtures, 'qa_plan_with_scenario-26.md'), 'utf8')
    expect(privilegeHideRequiresIneligibleUser(plan)).toBe(true)
    expect(missingInputFields(
      { qaPlan: '/tmp/qa_plan_final.md', automationUser: 'eligible' },
      { requireIneligibleUser: privilegeHideRequiresIneligibleUser(plan) },
    )).toEqual([INELIGIBLE_REQUIRED])
  })
})
