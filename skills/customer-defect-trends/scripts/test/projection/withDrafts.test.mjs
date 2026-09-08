import { describe, expect, it } from 'vitest'
import { applyDrafts, recordWithDraft } from '../../lib/projection/withDrafts.mjs'
import { trendsRecord } from './fixtures/record.mjs'

const draftFor = (overrides = {}) => ({
  schemaVersion: 'customer-defect-trends-draft/v1',
  key: 'BCFR-T001',
  deliverySurface: ['Library-Prompt'],
  capability: ['export'],
  rcaClass: 'missed-test',
  rcaGist: 'Coverage missed the export filter.',
  ...overrides,
})

describe('recordWithDraft', () => {
  it('fills unlabeled overlays from a matching draft without mutating inputs', () => {
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: Object.freeze([]),
      capability: Object.freeze([]),
    }))
    const draft = Object.freeze(draftFor())
    const merged = recordWithDraft(record, draft)
    expect(merged).not.toBe(record)
    expect(merged.deliverySurface).toEqual(['Library-Prompt'])
    expect(merged.capability).toEqual(['export'])
    expect(merged.rcaClass).toBe('missed-test')
    expect(merged.rcaGist).toBe('Coverage missed the export filter.')
    expect(record.deliverySurface).toEqual([])
    expect(record.capability).toEqual([])
    expect(record.rcaClass).toBeNull()
    expect(draft.deliverySurface).toEqual(['Library-Prompt'])
  })

  it('keeps stamped record fields when a leftover draft still exists', () => {
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      deliverySurface: Object.freeze(['Library-Report']),
      capability: Object.freeze(['search']),
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
    }))
    const merged = recordWithDraft(record, draftFor())
    expect(merged.deliverySurface).toEqual(['Library-Report'])
    expect(merged.capability).toEqual(['search'])
    expect(merged.rcaClass).toBe('spec-gap')
    expect(merged.rcaGist).toBe('Prompt locale decimal behavior is unspecified.')
  })

  it('returns the same record when the draft is missing', () => {
    const record = trendsRecord({ key: 'BCFR-T001' })
    expect(recordWithDraft(record, null)).toBe(record)
    expect(recordWithDraft(record, undefined)).toBe(record)
  })
})

describe('applyDrafts', () => {
  it('merges by key and leaves unmatched records as identity', () => {
    const unlabeled = trendsRecord({ key: 'BCFR-T001' })
    const other = trendsRecord({ key: 'BCFR-T002' })
    const records = Object.freeze([unlabeled, other])
    const drafts = Object.freeze([Object.freeze(draftFor({ key: 'BCFR-T001' }))])
    const merged = applyDrafts(records, drafts)
    expect(merged[0].deliverySurface).toEqual(['Library-Prompt'])
    expect(merged[1]).toBe(other)
    expect(records[0].deliverySurface).toEqual([])
    expect(drafts[0].deliverySurface).toEqual(['Library-Prompt'])
  })

  it('does not treat a conflicted human field as unlabeled or hide the candidate', () => {
    const record = {
      ...trendsRecord({
        key: 'BCFR-T001',
        rcaClass: 'spec-gap',
        rcaGist: 'Prompt locale decimal behavior is unspecified.',
        overlay: { rcaAcceptedAt: '2026-08-01T00:00:00.000Z' },
      }),
      decision: {
        rca: {
          state: 'conflicted',
          effectiveValue: 'spec-gap',
          currentlyVerified: false,
          conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
        },
      },
    }
    const merged = applyDrafts([record], [draftFor({ rcaClass: 'process-gap' })])
    expect(merged[0].rcaClass).toBe('spec-gap')
    expect(merged[0].decision.rca.conflict.candidate).toBe('missed-test')
  })
})
