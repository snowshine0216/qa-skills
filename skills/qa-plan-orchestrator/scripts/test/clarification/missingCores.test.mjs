import { describe, expect, it } from 'vitest'
import { claimsFromProposals, EXECUTABLE_CORE } from '../../lib/clarification/closedClaims.mjs'
import { classifyGroup } from '../../lib/clarification/evidence.mjs'
import { keepProposals } from '../../lib/clarification/filter.mjs'
import { claimKeyFor } from '../../lib/clarification/identity.mjs'
import {
  concatByQuestionIdentity,
  missingCoreProposals,
  proposalsWithMissingCores,
  sourceClosedCoreProposals,
} from '../../lib/clarification/missingCores.mjs'
import { EXTRA_PROPERTIES } from '../../lib/clarification/schema.mjs'
import { COMPOSE, CONSUME, HASH, closedCoreProposals, proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'

function extraProposal(overrides = {}) {
  return proposal({
    implicated_property: 'permissions',
    implication_citation: true,
    proposed_closing_values: [],
    question_text: 'Which role is allowed?',
    claim_statement: 'Editor access is implicated.',
    ...overrides,
  })
}

describe('missingCoreProposals', () => {
  it('emits one requirement_gap per missing executable-core property', () => {
    const claims = claimsFromProposals([
      extraProposal({ proposed_closing_values: [] }),
    ], {}, FEATURE)
    expect(claims).toHaveLength(1)
    expect(claims[0].unresolved).toBe(true)
    expect(claims[0].covering_kind).toBe('executable')

    const missing = missingCoreProposals(claims)
    expect(missing.map((row) => row.implicated_property)).toEqual([...EXECUTABLE_CORE])
    expect(missing.every((row) => row.kind === 'requirement_gap')).toBe(true)
    expect(missing.every((row) => row.implication_citation === false)).toBe(true)
    expect(missing.every((row) => (
      Array.isArray(row.proposed_closing_values) && row.proposed_closing_values.length === 0
    ))).toBe(true)
    expect(keepProposals(missing)).toHaveLength(EXECUTABLE_CORE.length)
    expect(missing.every((row) => row.coverage_coordinates.length > 0)).toBe(true)
    expect(missing.every((row) => (
      JSON.stringify(row.trigger_ref_hashes) === JSON.stringify([HASH.trigger])
    ))).toBe(true)
    expect(missing.every((row) => row.affected_property === 'clock_label')).toBe(true)
  })

  it('skips out_of_scope claims and already-closed cores', () => {
    const outOfScope = claimsFromProposals([
      proposal({
        implicated_property: 'applicability',
        coverage_coordinates: [{ ...CONSUME }],
        proposed_closing_values: [{ closing_value: { decision: 'not_applicable' }, evidence_index: 0 }],
      }),
    ], {}, FEATURE)
    expect(outOfScope[0].covering_kind).toBe('out_of_scope')
    expect(missingCoreProposals(outOfScope)).toEqual([])

    const closed = claimsFromProposals(closedCoreProposals(), {}, FEATURE)
    expect(closed[0].unresolved).toBe(false)
    expect(missingCoreProposals(closed)).toEqual([])

    const partial = closedCoreProposals().map((row) => (
      row.implicated_property === 'expected_transition'
        ? { ...row, proposed_closing_values: [] }
        : row
    ))
    const missing = missingCoreProposals(claimsFromProposals(partial, {}, FEATURE))
    expect(missing.map((row) => row.implicated_property)).toEqual(['expected_transition'])
  })

  it('copies empty trigger hashes and does not invent an affected_property slug', () => {
    const claims = claimsFromProposals([
      extraProposal({ trigger_ref_hashes: [], affected_property: null }),
    ], {}, FEATURE)
    expect(claims[0].trigger_ref_hashes).toEqual([])
    expect(claims[0].affected_property).toBeNull()
    const missing = missingCoreProposals(claims)
    expect(missing.every((row) => row.trigger_ref_hashes.length === 0)).toBe(true)
    expect(missing.every((row) => row.affected_property === null)).toBe(true)
    const affectedGap = missing.find((row) => row.implicated_property === 'affected_property')
    const appended = concatByQuestionIdentity(
      [extraProposal({ trigger_ref_hashes: [], affected_property: null })],
      [affectedGap],
      FEATURE,
    )
    const before = claims.map((claim) => claim.claim_key)
    const after = claimsFromProposals(appended, {}, FEATURE).map((claim) => claim.claim_key)
    expect(after).toEqual(before)
    expect(claimsFromProposals(appended, {}, FEATURE)[0].affected_property).toBeNull()
    expect(claimKeyFor({
      coverage_coordinates: [COMPOSE],
      trigger: [],
      affected_property: null,
    })).toBe(before[0])
  })

  it('does not mint a sibling trc_* when extras-only persist synthesizes cores', () => {
    const extras = EXTRA_PROPERTIES.map((implicated_property) => proposal({
      implication_citation: true,
      implicated_property,
      coverage_coordinates: [COMPOSE],
      proposed_closing_values: [],
    }))
    const beforeClaims = claimsFromProposals(extras, {}, FEATURE)
    const before = beforeClaims.map((claim) => claim.claim_key)
    expect(before).toHaveLength(1)
    expect(beforeClaims[0].affected_property).toBe('clock_label')

    const appended = proposalsWithMissingCores(extras, beforeClaims, FEATURE)
    const after = claimsFromProposals(appended, {}, FEATURE)
    expect(after.map((claim) => claim.claim_key)).toEqual(before)
    expect(after).toHaveLength(1)
    expect(after[0].affected_property).toBe('clock_label')
    const affected = after[0].properties.find((row) => row.implicated_property === 'affected_property')
    expect(affected).toMatchObject({ implicated_property: 'affected_property', closure_kind: null })
    expect(after[0].unresolved).toBe(true)
  })

  it('merges unique source-closed cores onto the same claim keys', () => {
    const existing = closedCoreProposals().filter((row) => (
      !EXECUTABLE_CORE.includes(row.implicated_property)
    ))
    const before = claimsFromProposals(existing, {}, FEATURE).map((claim) => claim.claim_key)
    expect(before).toEqual([claimKeyFor({
      coverage_coordinates: [COMPOSE],
      trigger: [HASH.trigger],
      affected_property: 'clock_label',
    })])
    const synthesized = missingCoreProposals(claimsFromProposals(existing, {}, FEATURE))
    const coresByProperty = Object.fromEntries(
      closedCoreProposals()
        .filter((row) => EXECUTABLE_CORE.includes(row.implicated_property))
        .map((row) => [row.implicated_property, row]),
    )
    const withUniqueClosings = synthesized.map((row) => {
      const closed = coresByProperty[row.implicated_property]
      return {
        ...row,
        evidence_refs: closed.evidence_refs.map((ref) => ({ ...ref })),
        proposed_closing_values: closed.proposed_closing_values.map((entry) => ({ ...entry })),
      }
    })
    expect(withUniqueClosings.every((row) => classifyGroup(row).kind === 'closed')).toBe(true)
    const closed = sourceClosedCoreProposals(withUniqueClosings)
    expect(closed).toHaveLength(EXECUTABLE_CORE.length)
    const appended = concatByQuestionIdentity(existing, closed, FEATURE)
    const after = claimsFromProposals(appended, {}, FEATURE)
    expect(after.map((claim) => claim.claim_key)).toEqual(before)
    expect(after[0].unresolved).toBe(false)
  })
})
