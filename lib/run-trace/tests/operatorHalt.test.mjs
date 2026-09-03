import { describe, expect, it } from 'vitest'
import { isOperatorAskHalt, operatorHaltDisposition } from '../operatorHalt.mjs'

const ROUTING = `HALT_ROUTING_UNCONFIRMED
PHASE: phase2_5
FEATURE: BCVE-8232
REASON: this feature has no complete decided answer, so the coverage spine cannot be resolved.
NEXT_ACTION: re-run with --feature-type "<declaration>", then --resume.`

describe('isOperatorAskHalt', () => {
  it('recognises every operator-ask marker', () => {
    expect(isOperatorAskHalt(ROUTING)).toBe(true)
    expect(isOperatorAskHalt('HALT_DESIGN_LINK_UNCONFIRMED\nNEXT_ACTION: --confluence-url')).toBe(true)
    expect(isOperatorAskHalt('HALT_UX_PREFLIGHT\nNEXT_ACTION: get an authenticated Figma session')).toBe(true)
    expect(isOperatorAskHalt('HALT_COLLAPSE_UNCONFIRMED\nNEXT_ACTION: answer each key')).toBe(true)
    expect(isOperatorAskHalt('HALT_CAPABILITY_DISCOVERY_PROPOSED\nNEXT_ACTION: ACCEPT or REJECT')).toBe(true)
    expect(isOperatorAskHalt('HALT_CLARIFICATION_UNRESOLVED\nNEXT_ACTION: Fill the original named above, then --resume.')).toBe(true)
    expect(isOperatorAskHalt('HALT_REASON: refactor-repair-required\nPHASE: phase5b\nNEXT_ACTION: Read feedback then --resume.')).toBe(true)
  })

  it('treats HALT_CLARIFICATION_UNRESOLVED as an ask halt, not a crash', () => {
    const halt = 'HALT_CLARIFICATION_UNRESOLVED\nHALT_REASON: clarification-unresolved\nNEXT_ACTION: Fill the original named above, then --resume.'
    expect(isOperatorAskHalt(halt)).toBe(true)
    expect(operatorHaltDisposition({ haltText: halt })).toBe('halted')
  })

  it('leaves mechanical failures as failures', () => {
    expect(isOperatorAskHalt(new TypeError('webhookUrl is required'))).toBe(false)
    expect(isOperatorAskHalt('jszip could not be imported')).toBe(false)
  })
})

describe('operatorHaltDisposition', () => {
  it('is halted while the question is unanswered, and failed only after abandon', () => {
    expect(operatorHaltDisposition({ haltText: ROUTING, answered: false, abandoned: false })).toBe('halted')
    expect(operatorHaltDisposition({ haltText: ROUTING, answered: true, abandoned: false })).toBe('answered')
    expect(operatorHaltDisposition({ haltText: ROUTING, answered: false, abandoned: true })).toBe('failed')
  })
})
