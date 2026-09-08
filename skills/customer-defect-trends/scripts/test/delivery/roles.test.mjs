import { describe, expect, it } from 'vitest'
import { classifyChangeRole } from '../../lib/delivery/roles.mjs'

describe('classifyChangeRole', () => {
  it('INT-03 repair-only linked change is not introducing without CDA proof', () => {
    const repairOnly = classifyChangeRole({
      linkedChanges: [{ id: 'pr-99', kind: 'repair' }],
      cdaProof: { status: 'absent' },
    })
    expect(repairOnly.role).toBe('repair')
    expect(repairOnly.role).not.toBe('introducing')

    const unproven = classifyChangeRole({
      linkedChanges: [{ id: 'pr-99', kind: 'repair' }],
      cdaProof: { status: 'unproven', claim: 'introduction' },
    })
    expect(unproven.role).toBe('repair')

    const proven = classifyChangeRole({
      linkedChanges: [{ id: 'pr-1', kind: 'feature' }],
      cdaProof: { status: 'proven', claim: 'introduction' },
    })
    expect(proven.role).toBe('introducing')
  })
})
