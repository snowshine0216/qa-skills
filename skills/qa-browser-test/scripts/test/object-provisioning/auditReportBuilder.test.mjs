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

  // Checklist 2 / Task 7 (release, fix A4) — component readiness table + advisory labeling.
  it('omits the Component Readiness section when no final entry carries components[] or advisory-only claims', () => {
    const report = buildAuditReport(SEED, FINAL, 'X-1')
    expect(report).not.toContain('## Component Readiness')
  })

  it('renders a per-object component table for a final entry carrying a wrapped components[] array', () => {
    const finalWithComponents = {
      strategy_objects: [{
        name: 'DSH_A', source: 'seed', scenarios: ['s-01'],
        components: [
          {
            component_id: 'grid', status: 'ready',
            verification: {
              component_id: 'grid', verified_field: 'row_count', observed_value: 10000,
              verified_at: '2026-07-23T00:01:00Z', status: 'ready',
              evidence_ref: 'objects/DSH_A/screenshots/001-grid.png',
            },
          },
          {
            component_id: 'chart', status: 'failed',
            verification: {
              component_id: 'chart', verified_field: 'title', verified_at: '2026-07-23T00:02:00Z',
              status: 'failed', evidence_ref: 'objects/DSH_A/screenshots/002-chart.png',
            },
          },
        ],
      }],
      standalone_files: [],
    }
    const report = buildAuditReport(SEED, finalWithComponents, 'X-1')
    expect(report).toContain('## Component Readiness')
    expect(report).toMatch(/\| DSH_A \| grid \| ready \| row_count \| 10000 \| 2026-07-23T00:01:00Z \| objects\/DSH_A\/screenshots\/001-grid\.png \|/)
    expect(report).toMatch(/\| DSH_A \| chart \| failed \|/)
  })

  it('labels a legacy (component-less) entry\'s cached claims as "advisory — no live evidence" via the adapter', () => {
    const finalLegacy = {
      strategy_objects: [{
        name: 'DSH_A', source: 'seed', scenarios: ['s-01'], status: 'created',
        location: '/Shared Reports/X/DSH_A', object_id: 'ABC123',
      }],
      standalone_files: [],
    }
    const report = buildAuditReport(SEED, finalLegacy, 'X-1')
    expect(report).toContain('## Component Readiness')
    expect(report).toContain('### Advisory Claims (no live evidence)')
    expect(report).toMatch(/DSH_A: `location` = \/Shared Reports\/X\/DSH_A — advisory — no live evidence/)
    expect(report).toMatch(/DSH_A: `object_id` = ABC123 — advisory — no live evidence/)
  })

  it('a component-aware entry with residual un-backed cached fields labels only those fields as advisory (not the verified one)', () => {
    const finalMixed = {
      strategy_objects: [{
        name: 'DSH_A', source: 'seed', scenarios: ['s-01'],
        location: '/Shared Reports/X/DSH_A',
        components: [{
          component_id: 'location-check', status: 'ready',
          verification: {
            component_id: 'location-check', verified_field: 'location', observed_value: '/Shared Reports/X/DSH_A',
            verified_at: '2026-07-23T00:01:00Z', status: 'ready',
            evidence_ref: 'objects/DSH_A/screenshots/001-location.png',
          },
        }],
      }],
      standalone_files: [],
    }
    const report = buildAuditReport(SEED, finalMixed, 'X-1')
    expect(report).not.toContain('### Advisory Claims (no live evidence)')
  })
})
