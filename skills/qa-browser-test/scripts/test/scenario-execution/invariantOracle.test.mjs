// skills/qa-browser-test/scripts/test/invariantOracle.test.mjs
// TDD tests for invariantOracle.mjs (Tasks B1, B2, B3)
import { describe, it, expect } from 'vitest'
import {
  deriveOperationClass,
  bindInvariants,
  deriveRuntimePredicate,
  evaluateRuntimeGate,
} from '../../lib/scenario-execution/invariantOracle.mjs'

// ─────────────────────────────────────────────────────────────
// B1 — deriveOperationClass
// ─────────────────────────────────────────────────────────────
describe('deriveOperationClass', () => {
  it('maps Copy To → copy', () => {
    expect(deriveOperationClass('Copy To')).toBe('copy')
  })
  it('maps copy (lowercase) → copy', () => {
    expect(deriveOperationClass('copy')).toBe('copy')
  })
  it('maps Duplicate → duplicate', () => {
    expect(deriveOperationClass('Duplicate')).toBe('duplicate')
  })
  it('maps Move → move', () => {
    expect(deriveOperationClass('Move')).toBe('move')
  })
  it('maps Format-preserve → format', () => {
    expect(deriveOperationClass('Format-preserve')).toBe('format')
  })
  it('maps unknown Frobnicate → frobnicate (kebab-slug fallback)', () => {
    expect(deriveOperationClass('Frobnicate')).toBe('frobnicate')
  })
  it('converts spaces to kebab in fallback', () => {
    expect(deriveOperationClass('Some Operation')).toBe('some-operation')
  })
})

// ─────────────────────────────────────────────────────────────
// B2 — deriveRuntimePredicate + bindInvariants
// ─────────────────────────────────────────────────────────────
describe('deriveRuntimePredicate', () => {
  it('returns co_copied for copy-class association-parity invariant', () => {
    const inv = {
      operation_class: ['copy', 'move'],
      pattern_id: 'xf_association_type_parity_across_remapping_on_copy_or_move',
    }
    expect(deriveRuntimePredicate(inv)).toBe('co_copied')
  })
  it('returns co_copied for remap pattern', () => {
    const inv = { operation_class: ['copy'], pattern_id: 'xf_remap_on_copy' }
    expect(deriveRuntimePredicate(inv)).toBe('co_copied')
  })
  it('returns co_copied for target pattern', () => {
    const inv = { operation_class: ['duplicate'], pattern_id: 'xf_target_parity_check' }
    expect(deriveRuntimePredicate(inv)).toBe('co_copied')
  })
  it('returns always for non-association invariant in copy class', () => {
    const inv = { operation_class: ['copy'], pattern_id: 'xf_format_preservation' }
    expect(deriveRuntimePredicate(inv)).toBe('always')
  })
  it('returns always for an invariant with no copy/move/duplicate class', () => {
    const inv = { operation_class: ['format'], pattern_id: 'xf_format_parity' }
    expect(deriveRuntimePredicate(inv)).toBe('always')
  })
})

describe('bindInvariants', () => {
  const copyScenario = { id: 'sc-01', operation: 'Copy To' }
  const dupScenario = { id: 'sc-02', operation: 'Duplicate' }
  const moveScenario = { id: 'sc-03', operation: 'Move' }

  const assocParity = {
    inv_id: 'abc123',
    pattern_id: 'xf_association_type_parity_across_remapping_on_copy_or_move',
    operation_class: ['copy', 'move', 'duplicate'],
    invariant_text: 'association type parity must hold',
  }
  const moveOnly = {
    inv_id: 'def456',
    pattern_id: 'xf_move_specific',
    operation_class: ['move'],
    invariant_text: 'move-only invariant',
  }
  const formatInv = {
    inv_id: 'ghi789',
    pattern_id: 'xf_format_preservation',
    operation_class: ['copy', 'format'],
    invariant_text: 'format must be preserved',
  }

  it('binds copy scenario to copy-class invariant with co_copied predicate for association pattern', () => {
    const bound = bindInvariants(copyScenario, [assocParity])
    expect(bound).toHaveLength(1)
    expect(bound[0].inv_id).toBe('abc123')
    expect(bound[0].runtime_predicate).toBe('co_copied')
  })

  it('duplicate scenario does NOT bind a move-only invariant', () => {
    const bound = bindInvariants(dupScenario, [moveOnly])
    expect(bound).toHaveLength(0)
  })

  it('assigns always predicate to non-association invariant', () => {
    const bound = bindInvariants(copyScenario, [formatInv])
    expect(bound).toHaveLength(1)
    expect(bound[0].runtime_predicate).toBe('always')
  })

  it('binds multiple matching invariants', () => {
    const bound = bindInvariants(copyScenario, [assocParity, moveOnly, formatInv])
    // copy matches assocParity (copy/move/dup) and formatInv (copy/format), NOT moveOnly
    expect(bound).toHaveLength(2)
    const ids = bound.map(b => b.inv_id)
    expect(ids).toContain('abc123')
    expect(ids).toContain('ghi789')
    expect(ids).not.toContain('def456')
  })

  it('returns empty array when no invariants match', () => {
    const bound = bindInvariants(moveScenario, [formatInv])
    expect(bound).toHaveLength(0)
  })

  it('returns empty array when invariants list is empty', () => {
    expect(bindInvariants(copyScenario, [])).toHaveLength(0)
  })

  it('does not mutate the input invariant objects', () => {
    const before = JSON.stringify(assocParity)
    bindInvariants(copyScenario, [assocParity])
    expect(JSON.stringify(assocParity)).toBe(before)
  })
})

// ─────────────────────────────────────────────────────────────
// B3 — evaluateRuntimeGate (the lone-selector control test is MANDATORY)
// ─────────────────────────────────────────────────────────────
describe('evaluateRuntimeGate', () => {
  it('always predicate → true regardless of facts', () => {
    expect(evaluateRuntimeGate('always', {})).toBe(true)
    expect(evaluateRuntimeGate('always', null)).toBe(true)
  })

  it('co_copied → true when co_copied is true', () => {
    expect(evaluateRuntimeGate('co_copied', { co_copied: true })).toBe(true)
  })

  // *** MANDATORY lone-selector control test (§10/§13 "0 false defects on controls") ***
  it('LONE-SELECTOR CONTROL: co_copied → false when co_copied is false (born-un-targeted must NOT assert)', () => {
    expect(evaluateRuntimeGate('co_copied', { co_copied: false, group_vs_lone: 'lone' })).toBe(false)
  })

  it('co_copied → false when co_copied is absent', () => {
    expect(evaluateRuntimeGate('co_copied', {})).toBe(false)
  })

  it('group_not_lone → true when group_vs_lone is group', () => {
    expect(evaluateRuntimeGate('group_not_lone', { group_vs_lone: 'group' })).toBe(true)
  })

  it('group_not_lone → false when group_vs_lone is lone', () => {
    expect(evaluateRuntimeGate('group_not_lone', { group_vs_lone: 'lone' })).toBe(false)
  })

  it('unknown predicate → false (fail-closed)', () => {
    expect(evaluateRuntimeGate('unknown_gate_xyz', { anything: true })).toBe(false)
  })

  it('unknown predicate → false even with empty facts', () => {
    expect(evaluateRuntimeGate('mystery', {})).toBe(false)
  })
})
