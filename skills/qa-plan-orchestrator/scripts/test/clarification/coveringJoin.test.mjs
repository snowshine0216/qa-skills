import { describe, expect, it } from 'vitest'
import { claimsFromProposals, closingProperties } from '../../lib/clarification/closedClaims.mjs'
import { coveringKeysForStep, joinCoverings } from '../../lib/clarification/coveringJoin.mjs'
import { renderExpected, renderTriggerAction } from '../../lib/clarification/expectedProjection.mjs'
import { claimKeyFor } from '../../lib/clarification/identity.mjs'
import { COMPOSE, CONSUME, HASH, closedCoreProposals, proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'
const CORE_EXPECTED = 'Clock label: appear Clock label'
const COMPOSE_KEY = claimKeyFor({
  coverage_coordinates: [COMPOSE],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})
const CONSUME_KEY = claimKeyFor({
  coverage_coordinates: [CONSUME],
  trigger: [HASH.trigger],
  affected_property: 'clock_label',
})

function coveringPlan({ expected = CORE_EXPECTED, action = 'Open the widget', title = 'Clock label appears' } = {}) {
  return [
    `${FEATURE} Clock`,
    '- Widget',
    '    - Compose',
    `        * <P1> ${title}`,
    '            - Applies to: Overlay-Canvas/compose',
    '            - Widget is open',
    `            - ${action}`,
    `                - ${expected}`,
    '',
  ].join('\n')
}

function closedClaimsFor(coord) {
  return claimsFromProposals(
    closedCoreProposals().map((row) => ({ ...row, coverage_coordinates: [{ ...coord }] })),
    {},
    FEATURE,
  )
}

function dualCoveringPlan({ consumeExpected = CORE_EXPECTED } = {}) {
  return [
    `${FEATURE} Clock`,
    '- Widget',
    '    - Compose',
    '        * <P1> Clock label appears',
    '            - Applies to: Overlay-Canvas/compose',
    '            - Widget is open',
    '            - Open the widget',
    `                - ${CORE_EXPECTED}`,
    '    - Consume',
    '        * <P1> Clock label appears',
    '            - Applies to: Overlay-Canvas/consume',
    '            - Widget is open',
    '            - Open the widget',
    `                - ${consumeExpected}`,
    '',
  ].join('\n')
}

function sharedMatrixPlan() {
  return [
    `${FEATURE} Clock`,
    '- Widget',
    '    - Shared',
    '        * <P1> Clock label appears',
    '            - Applies to: Overlay-Canvas/compose; Overlay-Canvas/consume',
    '            - Widget is open',
    '            - Open the widget',
    `                - ${CORE_EXPECTED}`,
    '',
  ].join('\n')
}

function outOfScopePlan(present) {
  const rows = present
    ? [
      '- Out of Scope / Assumptions',
      '    - Clarification applicability',
      `        - <P3> ${CONSUME_KEY} Overlay-Canvas/consume`,
      `            - Out of scope: ${CONSUME_KEY} at Overlay-Canvas/consume`,
      '',
    ]
    : []
  return [`${FEATURE} Clock`, ...rows].join('\n')
}

describe('joinCoverings', () => {
  it('joins an executable claim whose action and expected match the renderer', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    const properties = closingProperties(claims[0])
    expect(renderExpected(properties)).toBe(CORE_EXPECTED)
    expect(renderTriggerAction(properties)).toBe('Open the widget')
    const joined = joinCoverings({ featureId: FEATURE, planText: coveringPlan(), claims })
    expect(joined.ok).toBe(true)
    expect(joined.coverings[0]).toEqual(expect.objectContaining({
      claim_key: COMPOSE_KEY,
      covering_kind: 'executable',
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }))
    expect(joined.coverings[0].covering_ids.every((id) => id.startsWith('req_'))).toBe(true)
    expect(joined.coverings[0].covering_ids).toHaveLength(1)
  })

  it('joins a descriptively titled covering without changing action expected or coordinates', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    const joined = joinCoverings({
      featureId: FEATURE,
      planText: coveringPlan({ title: 'Opening a widget shows its clock label' }),
      claims,
    })

    expect(joined.ok).toBe(true)
    expect(joined.coverings[0]).toEqual(expect.objectContaining({
      claim_key: COMPOSE_KEY,
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }))
  })

  it('refuses a dropped covering and a swapped expected', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    const dropped = joinCoverings({ featureId: FEATURE, planText: `${FEATURE} empty\n`, claims })
    const swapped = joinCoverings({
      featureId: FEATURE,
      planText: coveringPlan({ expected: 'Clock label still shows' }),
      claims,
    })
    expect(dropped.ok).toBe(false)
    expect(dropped.failures.join('\n')).toMatch(/no covering/)
    expect(swapped.ok).toBe(false)
    expect(swapped.failures.join('\n')).toMatch(/expected/)
  })

  it('requires a named Out of Scope row for overlay not_applicable claims', () => {
    const claims = claimsFromProposals([
      proposal({
        implicated_property: 'applicability',
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [{ closing_value: { decision: 'not_applicable' }, evidence_index: 0 }],
      }),
    ], {}, FEATURE)
    const missing = joinCoverings({ featureId: FEATURE, planText: outOfScopePlan(false), claims })
    const present = joinCoverings({ featureId: FEATURE, planText: outOfScopePlan(true), claims })
    expect(missing.ok).toBe(false)
    expect(missing.failures.join('\n')).toMatch(/out of scope/i)
    expect(present.ok).toBe(true)
    expect(present.coverings[0]).toEqual(expect.objectContaining({
      claim_key: CONSUME_KEY,
      covering_kind: 'out_of_scope',
      covering_ids: [],
      expected: null,
    }))
  })

  it('refuses two in-scope claims occupying the same covering step', () => {
    const claims = [...closedClaimsFor(COMPOSE), ...closedClaimsFor(CONSUME)]
    const joined = joinCoverings({ featureId: FEATURE, planText: sharedMatrixPlan(), claims })
    expect(joined.ok).toBe(false)
    expect(joined.failures.join('\n')).toMatch(/duplicate covering|occupancy/)
  })

  it('refuses a drop or swap of a second coordinate covering', () => {
    const claims = [...closedClaimsFor(COMPOSE), ...closedClaimsFor(CONSUME)]
    const dropped = joinCoverings({ featureId: FEATURE, planText: coveringPlan(), claims })
    const swapped = joinCoverings({
      featureId: FEATURE,
      planText: dualCoveringPlan({ consumeExpected: 'Clock label still shows' }),
      claims,
    })
    expect(dropped.ok).toBe(false)
    expect(dropped.failures.join('\n')).toMatch(/no covering/)
    expect(swapped.ok).toBe(false)
    expect(swapped.failures.join('\n')).toMatch(/expected/)
  })

  it('joins a closed claim whose untyped comparison extra is absent from the expected leaf', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE).map((claim) => ({
      ...claim,
      properties: [
        ...claim.properties,
        {
          implicated_property: 'comparison',
          question_id: null,
          closure_kind: 'source_evidence',
          closing_value: { statement: "can't understand this question, what does it main?" },
        },
      ],
    }))
    expect(renderExpected(closingProperties(claims[0]))).toBe(CORE_EXPECTED)
    const joined = joinCoverings({ featureId: FEATURE, planText: coveringPlan(), claims })
    expect(joined.ok).toBe(true)
    expect(joined.coverings[0]).toEqual(expect.objectContaining({
      claim_key: COMPOSE_KEY,
      covering_kind: 'executable',
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }))
  })

  it('binds each claim to the scenario whose matrix includes its platform coordinates', () => {
    const claims = [...closedClaimsFor(COMPOSE), ...closedClaimsFor(CONSUME)]
    const joined = joinCoverings({ featureId: FEATURE, planText: dualCoveringPlan(), claims })
    expect(joined.ok).toBe(true)
    const byKey = Object.fromEntries(joined.coverings.map((row) => [row.claim_key, row]))
    expect(byKey[COMPOSE_KEY].covering_ids).not.toEqual(byKey[CONSUME_KEY].covering_ids)
    expect(byKey[COMPOSE_KEY]).toEqual(expect.objectContaining({
      covering_kind: 'executable',
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }))
    expect(byKey[CONSUME_KEY]).toEqual(expect.objectContaining({
      covering_kind: 'executable',
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }))
  })
})

describe('coveringKeysForStep', () => {
  it('returns the first accepted covering for a matching step and none for setup', () => {
    const claims = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    const joined = joinCoverings({ featureId: FEATURE, planText: coveringPlan(), claims })
    expect(coveringKeysForStep({
      action: 'Open the widget',
      expected: CORE_EXPECTED,
    }, joined.coverings)).toEqual([COMPOSE_KEY])
    expect(coveringKeysForStep({ action: 'Widget is open', expected: '' }, joined.coverings)).toEqual([])
  })
})
