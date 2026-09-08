import { describe, expect, it } from 'vitest'
import {
  CHANGE_ATTRIBUTION,
  DIFF_AXES,
  LEGACY_PROVENANCE,
  MIGRATION_ACTIONS,
  MIGRATION_EVENT_SCHEMA_VERSION,
  MIGRATION_SCHEMA_VERSION,
  SHADOW_REPORT_SCHEMA_VERSION,
} from '../../lib/migration/schema.mjs'

const expectFrozen = (value, extra) => {
  extra()
  expect(Object.isFrozen(value)).toBe(true)
  expect(() => {
    value.push('invented')
  }).toThrow()
}

describe('migration schema', () => {
  it('pins migration schema versions without competing ids', () => {
    expect(MIGRATION_SCHEMA_VERSION).toBe('customer-defect-trends-migration/v1')
    expect(MIGRATION_EVENT_SCHEMA_VERSION).toBe('customer-defect-trends-migration-event/v1')
    expect(SHADOW_REPORT_SCHEMA_VERSION).toBe('customer-defect-trends-shadow-report/v1')
  })

  it('freezes provenance, axes, attribution, and action vocabularies', () => {
    expectFrozen(LEGACY_PROVENANCE, () => {
      expect(LEGACY_PROVENANCE).toEqual(['legacy-accepted', 'legacy-draft', 'unknown-origin'])
    })
    expectFrozen(DIFF_AXES, () => {
      expect(DIFF_AXES).toEqual([
        'population',
        'calendar',
        'timing',
        'classification',
        'source-completeness',
      ])
    })
    expectFrozen(CHANGE_ATTRIBUTION, () => {
      expect(CHANGE_ATTRIBUTION).toEqual([
        'source-update',
        'parser-change',
        'policy-change',
        'rubric-change',
        'membership-change',
      ])
    })
    expectFrozen(MIGRATION_ACTIONS, () => {
      expect(MIGRATION_ACTIONS).toEqual(['shadow', 'cutover', 'rollback'])
    })
  })
})
