import { describe, expect, it } from 'vitest'
import { attributeChanges } from '../../lib/migration/attribute.mjs'
import { diffAxes } from '../../lib/migration/axes.mjs'
import {
  classifyLegacyProvenance,
  importLegacyField,
} from '../../lib/migration/provenance.mjs'
import { buildShadowReport, renderMigrationAuditMarkdown } from '../../lib/migration/report.mjs'
import { SHADOW_REPORT_SCHEMA_VERSION } from '../../lib/migration/schema.mjs'
import { baselineBundle, shadowBundle } from './fixtures/bundles.mjs'

describe('shadow report', () => {
  it('freezes auto-accept off and keeps imported provenance honest', () => {
    const baseline = baselineBundle()
    const shadow = shadowBundle()
    const diff = diffAxes(baseline, shadow)
    const attributed = attributeChanges(diff)
    const imported = [
      importLegacyField({
        value: 'missed-test',
        provenance: classifyLegacyProvenance({ acceptedAt: '2026-08-01T00:00:00.000Z' }),
        confidence: 0.9,
        reviewer: 'invented',
        evidenceDigest: 'nope',
      }),
      importLegacyField({
        value: null,
        provenance: classifyLegacyProvenance({ draft: { rcaClass: 'missed-test' } }),
      }),
      importLegacyField({
        value: 'process-gap',
        provenance: classifyLegacyProvenance({}),
      }),
    ]
    const report = buildShadowReport({ baseline, shadow, diff, attributed, imported })
    expect(report.schemaVersion).toBe(SHADOW_REPORT_SCHEMA_VERSION)
    expect(report.canAutoAccept).toBe(false)
    expect(report.automaticReleaseClearance).toBe(false)
    expect(report.certifiedAutomaticGroups).toEqual([])
    expect(imported.map((field) => field.provenance)).toEqual([
      'legacy-accepted',
      'legacy-draft',
      'unknown-origin',
    ])
    expect(imported.every((field) => field.confidence == null && field.reviewer == null && field.evidenceDigest == null)).toBe(true)
    const markdown = renderMigrationAuditMarkdown({
      report,
      cutover: { fromSnapshotId: 'snap-legacy', toSnapshotId: 'snap-shadow' },
      rollback: { fromSnapshotId: 'snap-shadow', toSnapshotId: 'snap-legacy' },
    })
    expect(markdown).toMatch(/population/)
    expect(markdown).toMatch(/policy-change/)
    expect(markdown).toMatch(/legacy-accepted/)
    expect(markdown).toMatch(/legacy-draft/)
    expect(markdown).toMatch(/unknown-origin/)
    expect(markdown).toMatch(/canAutoAccept: false/)
    expect(markdown).not.toMatch(/invented/)
  })
})
