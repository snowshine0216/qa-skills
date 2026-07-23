import { describe, expect, it } from 'vitest'
import { classifyAdvisoryClaims } from '../../lib/object-provisioning/componentReadiness.mjs'

const wrappedReady = (componentId, verifiedField) => ({
  component_id: componentId,
  status: 'ready',
  verification: {
    component_id: componentId,
    verified_field: verifiedField,
    observed_value: '/Shared Reports/Alpha',
    verified_at: '2026-07-23T10:00:00Z',
    status: 'ready',
    evidence_ref: 'screenshots/alpha.png',
  },
})

describe('classifyAdvisoryClaims — commit-time wrapper shape', () => {
  it('excludes a cached field backed by a READY component in the WRAPPED commit shape', () => {
    const entry = {
      name: 'RPT_Alpha',
      location: '/Shared Reports/Alpha',
      object_id: 'ABC123',
      components: [wrappedReady('grid', 'location')],
    }
    const fields = classifyAdvisoryClaims(entry).map((c) => c.field)
    expect(fields).not.toContain('location')
    expect(fields).toContain('object_id')
  })

  it('still excludes fields backed by BARE records (regression)', () => {
    const entry = {
      name: 'RPT_Beta',
      location: '/x',
      components: [wrappedReady('grid', 'location').verification],
    }
    expect(classifyAdvisoryClaims(entry).map((c) => c.field)).not.toContain('location')
  })
})
