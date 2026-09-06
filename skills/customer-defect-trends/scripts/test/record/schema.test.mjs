import { describe, expect, it } from 'vitest'
import { migrateRecord, normalizeRecord, validateRecord } from '../../lib/record/schema.mjs'

const validRecord = () => ({
  schemaVersion: 'customer-defect-trends-record/v2',
  key: 'BCFR-S001',
  project: 'BCFR',
  defectRelease: 'Unscheduled',
  reportBuild: '',
  escalated: false,
  regression: false,
  issueCategory: null,
  deliverySurface: [],
  capability: [],
  rcaClass: null,
  rcaGist: null,
  created: '2026-01-15T10:00:00.000+0000',
  firstToDoneAt: null,
  statusCategory: 'new',
  overlay: {
    deliverySurfaceAcceptedAt: null,
    capabilityAcceptedAt: null,
    rcaAcceptedAt: null,
  },
})

describe('validateRecord', () => {
  it('accepts a complete overlay-empty record', () => {
    expect(validateRecord(validRecord())).toEqual(validRecord())
  })

  it.each([
    'summary',
    'affectedCustomers',
    'hasServiceNowCase',
    'customers',
    'leadTimeDays',
    'derivedFixLeadTime',
  ])('throws when forbidden key %s is present', (key) => {
    expect(() => validateRecord({ ...validRecord(), [key]: 'nope' })).toThrow(/forbidden|must not/i)
  })

  it('throws when rcaGist is set while rcaClass is null', () => {
    expect(() => validateRecord({ ...validRecord(), rcaGist: 'coverage missed this path' })).toThrow(/gist/i)
  })

  it('throws when a resolution name is stored', () => {
    expect(() => validateRecord({ ...validRecord(), resolution: 'Done' })).toThrow(/resolution/i)
  })

  it('requires reportBuild as a string', () => {
    const { reportBuild, ...missing } = validRecord()
    expect(reportBuild).toBe('')
    expect(() => validateRecord(missing)).toThrow(/reportBuild/)
    expect(() => validateRecord({ ...validRecord(), reportBuild: null })).toThrow(/reportBuild/)
  })

  it('still throws on a raw v1 object', () => {
    const { reportBuild, ...rest } = validRecord()
    const v1 = { ...rest, schemaVersion: 'customer-defect-trends-record/v1' }
    expect(reportBuild).toBe('')
    expect(() => validateRecord(v1)).toThrow()
    expect(() => validateRecord({
      ...validRecord(),
      schemaVersion: 'customer-defect-trends-record/v1',
    })).toThrow(/schemaVersion/)
  })
})

describe('migrateRecord', () => {
  it('returns null and undefined unchanged', () => {
    expect(migrateRecord(null)).toBeNull()
    expect(migrateRecord(undefined)).toBeUndefined()
  })

  it('upgrades a v1 record missing reportBuild to v2', () => {
    const { reportBuild, ...rest } = validRecord()
    const v1 = {
      ...rest,
      schemaVersion: 'customer-defect-trends-record/v1',
      firstToDoneAt: '2026-02-01T00:00:00.000Z',
      overlay: {
        deliverySurfaceAcceptedAt: '2026-02-02T00:00:00.000Z',
        capabilityAcceptedAt: '2026-02-03T00:00:00.000Z',
        rcaAcceptedAt: '2026-02-04T00:00:00.000Z',
      },
    }
    expect(reportBuild).toBe('')
    expect(migrateRecord(v1)).toMatchObject({
      schemaVersion: 'customer-defect-trends-record/v2',
      key: 'BCFR-S001',
      reportBuild: '',
      firstToDoneAt: '2026-02-01T00:00:00.000Z',
      overlay: v1.overlay,
    })
  })
})

describe('normalizeRecord', () => {
  it('fills empty overlay fields without mutating the input', () => {
    const input = {
      key: 'BCED-S001',
      project: 'BCED',
      defectRelease: '',
      escalated: true,
      regression: false,
      issueCategory: 'Functionality',
      created: '2026-02-01T00:00:00.000Z',
      firstToDoneAt: '2026-02-10T00:00:00.000Z',
      statusCategory: 'done',
    }
    const frozen = Object.freeze({ ...input })
    const record = normalizeRecord(frozen)
    expect(record.schemaVersion).toBe('customer-defect-trends-record/v2')
    expect(record.reportBuild).toBe('')
    expect(record.deliverySurface).toEqual([])
    expect(record.capability).toEqual([])
    expect(record.rcaClass).toBeNull()
    expect(record.rcaGist).toBeNull()
    expect(record.overlay).toEqual({
      deliverySurfaceAcceptedAt: null,
      capabilityAcceptedAt: null,
      rcaAcceptedAt: null,
    })
    expect(input.overlay).toBeUndefined()
  })
})
