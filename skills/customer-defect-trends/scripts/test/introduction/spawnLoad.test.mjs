import { describe, expect, it } from 'vitest'
import { toDraftItems } from '../../lib/introduction/spawnLoad.mjs'

const REPORT_BUILD = 'MicroStrategy ONE December 2025'

const recordFor = (overrides = {}) => Object.freeze({
  key: 'BCFR-T001',
  rcaClass: null,
  rcaGist: null,
  reportBuild: REPORT_BUILD,
  deliverySurface: Object.freeze(['Library-Prompt']),
  capability: Object.freeze(['export']),
  overlay: Object.freeze({ rcaAcceptedAt: null }),
  ...overrides,
})

const draftFor = (overrides = {}) => Object.freeze({
  schemaVersion: 'customer-defect-trends-draft/v1',
  key: 'BCFR-T001',
  deliverySurface: Object.freeze(['Library-Dashboard']),
  capability: Object.freeze(['search']),
  rcaClass: 'no-test',
  rcaGist: 'Export had no coverage.',
  ...overrides,
})

describe('toDraftItems', () => {
  it('keeps stamped record RCA when an overlay draft differs', () => {
    const records = Object.freeze([recordFor({
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
    })])
    const items = toDraftItems(records, [draftFor()])
    expect(items).toEqual([{
      key: 'BCFR-T001',
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
      reportBuild: REPORT_BUILD,
      regression: false,
      source: null,
    }])
  })

  it('fills null record RCA from a matching overlay draft', () => {
    const records = Object.freeze([recordFor()])
    const items = toDraftItems(records, [draftFor()])
    expect(items).toEqual([{
      key: 'BCFR-T001',
      rcaClass: 'no-test',
      rcaGist: 'Export had no coverage.',
      reportBuild: REPORT_BUILD,
      regression: false,
      source: null,
    }])
  })

  it('keeps null RCA when no overlay draft matches the key', () => {
    const records = Object.freeze([recordFor()])
    const items = toDraftItems(records, [draftFor({ key: 'BCFR-T002' })])
    expect(items).toEqual([{
      key: 'BCFR-T001',
      rcaClass: null,
      rcaGist: null,
      reportBuild: REPORT_BUILD,
      regression: false,
      source: null,
    }])
  })

  it('does not copy deliverySurface, capability, or other overlay fields', () => {
    const records = Object.freeze([recordFor()])
    const items = toDraftItems(records, [draftFor()])
    expect(Object.keys(items[0]).toSorted()).toEqual([
      'key',
      'rcaClass',
      'rcaGist',
      'regression',
      'reportBuild',
      'source',
    ])
    expect(items[0]).not.toHaveProperty('deliverySurface')
    expect(items[0]).not.toHaveProperty('capability')
    expect(items[0]).not.toHaveProperty('overlay')
    expect(items[0]).not.toHaveProperty('schemaVersion')
  })

  it('does not mutate the records argument', () => {
    const records = Object.freeze([recordFor()])
    const drafts = Object.freeze([draftFor()])
    const items = toDraftItems(records, drafts)
    expect(items[0]).not.toBe(records[0])
    expect(records[0].rcaClass).toBeNull()
    expect(records[0].rcaGist).toBeNull()
    expect(records[0].deliverySurface).toEqual(['Library-Prompt'])
    expect(drafts[0].rcaClass).toBe('no-test')
  })

  it('sets regression true from the record and inlines a matching lineage source', () => {
    const source = Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' })
    const lineage = Object.freeze([
      Object.freeze({ key: 'BCFR-T001', source }),
    ])
    const items = toDraftItems(
      Object.freeze([recordFor({ regression: true })]),
      [draftFor()],
      lineage,
    )
    expect(items[0].regression).toBe(true)
    expect(items[0].source).toEqual(source)
    expect(items[0].source).not.toBe(source)
    expect(items[0].rcaClass).toBe('no-test')
  })

  it('keeps stamped record RCA when overlay and lineage are both present', () => {
    const items = toDraftItems(
      Object.freeze([recordFor({
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      })]),
      [draftFor()],
      Object.freeze([
        Object.freeze({
          key: 'BCFR-T001',
          source: Object.freeze({ kind: 'defect', id: 'DE328107', release: '25.06' }),
        }),
      ]),
    )
    expect(items[0].rcaClass).toBe('missed-test')
    expect(items[0].rcaGist).toBe('Coverage missed the export filter.')
    expect(items[0].source).toEqual({ kind: 'defect', id: 'DE328107', release: '25.06' })
  })
})
