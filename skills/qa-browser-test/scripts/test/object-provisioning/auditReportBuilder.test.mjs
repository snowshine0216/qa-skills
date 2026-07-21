import { describe, it, expect } from 'vitest'
import { buildAuditReport } from '../../lib/object-provisioning/auditReportBuilder.mjs'

const SEED = {
  strategy_objects: [
    { name: 'DSH_A', object_type: 'dashboard', source: 'seed' },
    { name: 'PV_X', object_type: 'personal_view', source: 'seed' },
  ],
  standalone_files: [],
  typed_index: { dashboard: ['DSH_A'], personal_view: ['PV_X'], document: [], user: [] },
  seed_metadata: {},
}

const FINAL = {
  strategy_objects: [
    { name: 'DSH_A', object_type: 'dashboard', source: 'seed', scenarios: ['s-01'], target_location: '/Shared/X/', creation_profile: 'admin', when_to_use: 'Used by s-01.' },
    { name: 'PV_X', object_type: 'personal_view', source: 'seed', scenarios: ['s-02'], target_location: '/Personal/mstr1/', creation_profile: 'mstr1' },
    { name: 'DSH_Inferred', object_type: 'dashboard', source: 'audit_inferred', scenarios: ['s-03'], target_location: '/Shared/X/', creation_profile: 'admin', when_to_use: 'Used by s-03.' },
  ],
  standalone_files: [
    { name: 'csv_inferred.csv', source: 'audit_inferred', scenarios: ['s-04'] },
  ],
}

describe('buildAuditReport', () => {
  it('returns null when no seed was used', () => {
    expect(buildAuditReport(null, FINAL, 'X-1')).toBeNull()
  })

  it('counts seed kept, enriched fields, and audit_inferred additions', () => {
    const report = buildAuditReport(SEED, FINAL, 'X-1')
    expect(report).toContain('Seed kept: 2')
    expect(report).toContain('Audit-inferred added: 2')
    expect(report).toMatch(/scenarios: 2/)
    expect(report).toMatch(/target_location: 2/)
    expect(report).toMatch(/creation_profile: 2/)
    expect(report).toMatch(/when_to_use: 1/) // only DSH_A in the seed had it filled
  })

  it('lists audit_inferred names', () => {
    const report = buildAuditReport(SEED, FINAL, 'X-1')
    expect(report).toContain('DSH_Inferred')
    expect(report).toContain('csv_inferred.csv')
  })

  it('emits a scenario → objects cross-reference table', () => {
    const report = buildAuditReport(SEED, FINAL, 'X-1')
    expect(report).toContain('## Scenario → Objects')
    expect(report).toMatch(/s-01.*DSH_A/)
    expect(report).toMatch(/s-04.*csv_inferred\.csv/)
  })

  it('flags scenarios with zero prerequisites', () => {
    const final2 = {
      strategy_objects: [{ name: 'DSH_A', scenarios: [] }],
      standalone_files: [],
    }
    const report = buildAuditReport({ strategy_objects: [{ name: 'DSH_A', source: 'seed' }], standalone_files: [] }, final2, 'X-1')
    expect(report).toMatch(/no objects.*found|orphan/i)
  })
})
