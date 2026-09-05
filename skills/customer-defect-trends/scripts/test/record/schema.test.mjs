import { describe, expect, it } from 'vitest'
import { normalizeRecord, validateRecord } from '../../lib/record/schema.mjs'

const validRecord = () => ({
  schemaVersion: 'customer-defect-trends-record/v1',
  key: 'BCFR-S001',
  project: 'BCFR',
  defectRelease: 'Unscheduled',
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
    expect(record.schemaVersion).toBe('customer-defect-trends-record/v1')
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
