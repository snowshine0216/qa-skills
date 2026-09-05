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
      rcaGist: null,
      statusCategory: 'done',
    })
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

  it('omits planted INC ids, customers array, and raw field ids from the payload', () => {
    const result = issueDetail(record, {
      customers: ['Acme Fixture Co', 'INC999'],
      hasServiceNowCase: true,
    })
    expect(result.affectedCustomersText).toBe('Acme Fixture Co')
    expect(result).not.toHaveProperty('customers')
    expect(result).not.toHaveProperty('summary')
    expect(result).not.toHaveProperty('customfield_10355')
    expect(JSON.stringify(result)).not.toMatch(/INC999|customfield_10355/)
  })

  it('builds a deterministic browse URL from jiraBrowseBase', () => {
    const result = issueDetail(record, null, { jiraBrowseBase: 'https://jira.example/' })
    expect(result.jiraUrl).toBe('https://jira.example/browse/BCFR-T001')
  })
})
