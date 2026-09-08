import { describe, expect, it } from 'vitest'
import { issueDetail } from '../../lib/http/issueDetail.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const record = trendsRecord({
  key: 'BCFR-T001',
  deliverySurface: ['Library-Report'],
  capability: ['Export'],
})

describe('issueDetail', () => {
  it('returns not_found when the record is missing', () => {
    expect(issueDetail(null)).toEqual({ error: 'not_found' })
    expect(issueDetail(undefined)).toEqual({ error: 'not_found' })
  })

  it('joins stripped display names and hasServiceNowCase from the index entry', () => {
    const result = issueDetail(record, {
      customers: ['Acme Fixture Co', 'Beta Fixture'],
      hasServiceNowCase: true,
    })
    expect(result.affectedCustomersText).toBe('Acme Fixture Co, Beta Fixture')
    expect(result.hasServiceNowCase).toBe(true)
    expect(result.jiraUrl).toBe('/browse/BCFR-T001')
    expect(result).toMatchObject({
      key: 'BCFR-T001',
      project: 'BCFR',
      defectRelease: 'Never',
      reportBuild: '',
      rcaGist: null,
      statusCategory: 'done',
    })
  })

  it('includes the raw reportBuild string', () => {
    const labeled = issueDetail(trendsRecord({
      key: 'BCFR-T001',
      reportBuild: 'MicroStrategy ONE June 2025',
    }))
    expect(labeled.reportBuild).toBe('MicroStrategy ONE June 2025')
  })

  it('uses empty text and false when the index entry is missing', () => {
    const result = issueDetail(record, undefined)
    expect(result.affectedCustomersText).toBe('')
    expect(result.hasServiceNowCase).toBe(false)
    expect(result.jiraUrl).toBe('/browse/BCFR-T001')
  })

  it('does not write or mutate the record', () => {
    const frozen = Object.freeze({
      ...record,
      deliverySurface: Object.freeze([...record.deliverySurface]),
      capability: Object.freeze([...record.capability]),
      overlay: Object.freeze({ ...record.overlay }),
    })
    const before = structuredClone(frozen)
    const result = issueDetail(frozen, {
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: true,
    })
    expect(frozen).toEqual(before)
    result.deliverySurface.push('mutated')
    expect(frozen.deliverySurface).toEqual(['Library-Report'])
  })

  it('omits a gist that still matches the sanitizer', () => {
    const dirty = trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed INC0012345 for Acme Fixture Co',
    })
    const result = issueDetail(dirty, { customers: ['Acme Fixture Co'] })
    expect(result.rcaClass).toBe('missed-test')
    expect(result.rcaGist).toBeNull()
  })

  it('omits planted INC ids, customers array, and raw field ids from the payload', () => {
    const result = issueDetail(record, {
      customers: ['Acme Fixture Co', 'INC999'],
      hasServiceNowCase: true,
    })
    expect(result.affectedCustomersText).toBe('Acme Fixture Co')
    expect(result).not.toHaveProperty('customers')
    expect(result).not.toHaveProperty('summary')
    expect(result).not.toHaveProperty('status')
    expect(result).not.toHaveProperty('customfield_10355')
    expect(JSON.stringify(result)).not.toMatch(/INC999|customfield_10355/)
    expect(record).not.toHaveProperty('summary')
  })

  it('builds a deterministic browse URL from jiraBrowseBase', () => {
    const result = issueDetail(record, null, { jiraBrowseBase: 'https://jira.example/' })
    expect(result.jiraUrl).toBe('https://jira.example/browse/BCFR-T001')
  })

  it('builds an absolute StrategyAgile browse URL from jiraBrowseBase', () => {
    const result = issueDetail(record, null, {
      jiraBrowseBase: 'https://strategyagile.atlassian.net',
    })
    expect(result.jiraUrl).toBe('https://strategyagile.atlassian.net/browse/BCFR-T001')
  })

  it('includes a public decision and omits assessment gists and customer secrets', () => {
    const labeled = trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
    })
    const result = issueDetail({
      ...labeled,
      decision: {
        deliverySurface: { state: 'proposed', effectiveValue: [], currentlyVerified: false },
        capability: { state: 'proposed', effectiveValue: [], currentlyVerified: false },
        rca: {
          state: 'conflicted',
          effectiveValue: 'spec-gap',
          currentlyVerified: false,
          conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
        },
      },
      assessment: {
        outcome: 'classified',
        proposed: { rca: { gist: 'Acme Fixture Co INC0012345' } },
      },
    })
    expect(result.decision.rca).toEqual({
      state: 'conflicted',
      effectiveValue: 'spec-gap',
      currentlyVerified: false,
      conflict: { prior: 'spec-gap', candidate: 'missed-test', evidenceChanged: true },
    })
    expect(result).not.toHaveProperty('assessment')
    expect(JSON.stringify(result)).not.toMatch(/Acme Fixture Co|INC0012345/)
  })
})
