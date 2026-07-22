import { describe, it, expect } from 'vitest'
import { applyKeywordHygiene, buildFeatureKeywordBagReport } from '../../lib/xfAudit/featureKeywordBag.mjs'

describe('applyKeywordHygiene', () => {
  it('drops bare numerics and common stopwords, keeps alphanumeric domain tokens', () => {
    const input = ['0', '1', '17', '6441893983', 'the', 'and', 'sort', 'metric', 'v26', 'grid']
    expect(applyKeywordHygiene(input)).toEqual(['sort', 'metric', 'v26', 'grid'])
  })
  it('is applied inside buildFeatureKeywordBagReport (no bare numerics survive)', () => {
    const report = buildFeatureKeywordBagReport({ featureDescription: 'Sort 8337 by 17 metric values 0 1' })
    expect(report.keywords).not.toContain('8337')
    expect(report.keywords).not.toContain('17')
    expect(report.keywords).toContain('sort')
    expect(report.keywords).toContain('metric')
  })
})
