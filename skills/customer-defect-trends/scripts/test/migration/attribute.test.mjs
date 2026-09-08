import { describe, expect, it } from 'vitest'
import { attributeChanges } from '../../lib/migration/attribute.mjs'
import { diffAxes } from '../../lib/migration/axes.mjs'
import { CHANGE_ATTRIBUTION } from '../../lib/migration/schema.mjs'
import {
  CURRENT_CALENDAR_POLICY,
  SHIFTED_CALENDAR_POLICY,
} from '../../lib/series/calendarPolicy.mjs'
import { axisRecord, baselineBundle, calendarPlant, DROPPED_KEY, shadowBundle } from './fixtures/bundles.mjs'

describe('attributeChanges', () => {
  it('attributes a calendar policy id change as policy-change', () => {
    const records = calendarPlant()
    const diff = diffAxes(
      { calendarPolicy: SHIFTED_CALENDAR_POLICY, records },
      { calendarPolicy: CURRENT_CALENDAR_POLICY, records },
    )
    const attributed = attributeChanges(diff)
    const calendar = attributed.filter((row) => row.axis === 'calendar')
    expect(calendar).toHaveLength(1)
    expect(calendar[0].attribution).toBe('policy-change')
    expect(CHANGE_ATTRIBUTION).toContain('policy-change')
  })

  it('attributes same-policy generated token movement as parser-change', () => {
    const before = {
      calendarPolicy: CURRENT_CALENDAR_POLICY,
      records: [axisRecord({ key: 'BCFR-P001', reportBuild: 'MicroStrategy ONE June 2025' })],
    }
    const after = {
      calendarPolicy: CURRENT_CALENDAR_POLICY,
      records: [axisRecord({ key: 'BCFR-P001', reportBuild: 'MicroStrategy ONE October 2025' })],
    }
    const attributed = attributeChanges(diffAxes(before, after))
    const calendar = attributed.filter((row) => row.axis === 'calendar')
    expect(calendar).toEqual([
      expect.objectContaining({ axis: 'calendar', attribution: 'parser-change' }),
    ])
  })

  it('REF-05 spirit: dropped key is membership-change and the historical bundle stays on baseline', () => {
    const before = baselineBundle()
    const after = shadowBundle()
    const diff = diffAxes(before, after)
    expect(diff.population.removed).toEqual([DROPPED_KEY])
    const attributed = attributeChanges(diff)
    const removed = attributed.find((row) => row.axis === 'population' && row.change === 'removed')
    expect(removed.attribution).toBe('membership-change')
    expect(removed.keys).toEqual([DROPPED_KEY])
    expect(before.records.some((record) => record.key === DROPPED_KEY)).toBe(true)
    expect(after.historyRecords.some((record) => record.key === DROPPED_KEY)).toBe(true)
  })

  it('assigns every non-empty difference exactly one CHANGE_ATTRIBUTION', () => {
    const diff = diffAxes(baselineBundle(), shadowBundle())
    const attributed = attributeChanges(diff)
    expect(attributed.length).toBeGreaterThan(0)
    for (const row of attributed) {
      expect(CHANGE_ATTRIBUTION).toContain(row.attribution)
      expect(row.attribution).not.toBeNull()
    }
    const signatures = attributed.map((row) => `${row.axis}:${row.change}:${row.key ?? (row.keys ?? []).join(',')}`)
    expect(new Set(signatures).size).toBe(attributed.length)
    expect(attributed.some((row) => row.axis === 'population' && row.attribution === 'membership-change')).toBe(true)
    expect(attributed.some((row) => row.axis === 'calendar' && row.attribution === 'policy-change')).toBe(true)
    expect(attributed.some((row) => row.axis === 'timing')).toBe(true)
    expect(attributed.some((row) => row.axis === 'classification' && row.attribution === 'rubric-change')).toBe(true)
    expect(attributed.some((row) => row.axis === 'source-completeness')).toBe(true)
  })

  it('attributes classification change with unchanged evidence digest as rubric-change', () => {
    const records = [axisRecord({ key: 'BCFR-R001' })]
    const evidence = { 'BCFR-R001': { status: 'complete', digest: 'same' } }
    const diff = diffAxes(
      { records, decisions: { 'BCFR-R001': 'proposed' }, evidence, receiptDigest: 'same' },
      { records, decisions: { 'BCFR-R001': 'conflicted' }, evidence, receiptDigest: 'same' },
    )
    const attributed = attributeChanges(diff)
    expect(attributed.find((row) => row.axis === 'classification').attribution).toBe('rubric-change')
  })

  it('attributes evidence receipt digest change as source-update', () => {
    const records = [axisRecord({ key: 'BCFR-S001' })]
    const diff = diffAxes(
      {
        records,
        evidence: { 'BCFR-S001': { status: 'complete', digest: 'old' } },
        receiptDigest: 'old',
      },
      {
        records,
        evidence: { 'BCFR-S001': { status: 'truncated', digest: 'new' } },
        receiptDigest: 'new',
      },
    )
    const attributed = attributeChanges(diff)
    expect(attributed.find((row) => row.axis === 'source-completeness').attribution).toBe('source-update')
  })
})
