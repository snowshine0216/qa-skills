import { describe, expect, it } from 'vitest'
import { LEAD_TIME_CAPTION } from '../../lib/projection/release.mjs'
import { MANAGER_SCHEMA_VERSION, projectRecords } from '../../lib/projection/project.mjs'
import { censusRecords } from './fixtures/census.mjs'
import { trendsRecord } from './fixtures/record.mjs'

describe('projectRecords', () => {
  it('projects overlay-empty records with schema, strip, empty rankings, and seven RCA rows', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001' }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const result = projectRecords(records)
    expect(result.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(result.strip.population).toBe(2)
    expect(result.rankings.deliverySurface.bars).toEqual([])
    expect(result.rankings.capability.bars).toEqual([])
    expect(result.rankings.customer.bars).toEqual([])
    expect(result.rankings.customer.reason).toBe('index-missing')
    expect(result.rankings.deliverySurface.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rankings.capability.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rankings.customer.caption).toBe('0 labeled; unlabeled 100%')
    expect(result.rca.rows).toHaveLength(7)
    expect(result.rca.rows.every((row) => row.rcaClass !== 'Unknown')).toBe(true)
  })

  it('lets multi-label ranking bar totals exceed labeled', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-T001',
        deliverySurface: ['Library-Report', 'Library-Dashboard'],
      }),
      trendsRecord({ key: 'BCFR-T002' }),
    ]
    const ranking = projectRecords(records).rankings.deliverySurface
    const barSum = ranking.bars.reduce((sum, bar) => sum + bar.count, 0)
    expect(ranking.labeled).toBe(1)
    expect(barSum).toBeGreaterThan(ranking.labeled)
  })

  it('does not create ranking bars for starter tokens that never appear', () => {
    const records = [
      trendsRecord({ key: 'BCFR-T001', deliverySurface: ['Library-Prompt'] }),
    ]
    const result = projectRecords(records, {
      deliverySurface: ['Library-Report', 'Library-Dashboard', 'Library-Prompt'],
      capability: ['Starter-Cap'],
    })
    expect(result.rankings.deliverySurface.bars.map((bar) => bar.slug)).toEqual(['Library-Prompt'])
    expect(result.rankings.capability.bars).toEqual([])
  })

  it('includes the lead-time caption on the page and the release series', () => {
    const result = projectRecords([trendsRecord({ key: 'BCFR-T001' })])
    expect(result.captions.leadTime).toBe(LEAD_TIME_CAPTION)
    expect(result.captions.leadTime).toBe('Done only; every resolution; waiting not subtracted')
    expect(result.releases.caption).toBe(LEAD_TIME_CAPTION)
    expect(result.captions.ranking).toBe('bar totals may exceed ticket count')
    expect(result.rankings.deliverySurface.caption).toBe('0 labeled; unlabeled 100%')
  })

  it('keeps census standing names Never-first and empty-last', () => {
    const result = projectRecords(censusRecords())
    expect(result.strip.population).toBe(936)
    expect(result.releases.standing.names[0]).toBe('Never')
    expect(result.releases.standing.names.at(-1)).toBe('')
  })
})
