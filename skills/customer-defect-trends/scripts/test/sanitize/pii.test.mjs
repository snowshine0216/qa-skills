import { describe, expect, it } from 'vitest'
import {
  parseAffectedCustomerNames,
  stripIncidentIds,
  stripServiceNowUrls,
  stripTicketLocalNames,
} from '../../lib/sanitize/pii.mjs'

describe('parseAffectedCustomerNames', () => {
  it('splits on commas and newlines, drops INC/SN ids and ServiceNow URLs', () => {
    expect(parseAffectedCustomerNames(
      'Acme Fixture Co, INC0012345\nhttps://microstrategy.service-now.com/INC0012345, SN8888888',
    )).toEqual(['Acme Fixture Co'])
  })

  it('trims and drops empty parts', () => {
    expect(parseAffectedCustomerNames('  Acme Fixture Co  ,  , \n')).toEqual(['Acme Fixture Co'])
  })
})

describe('stripIncidentIds', () => {
  it('removes INC and SN tokens', () => {
    expect(stripIncidentIds('see INC0012345 and SN8888888 then continue')).toBe(
      'see  and  then continue',
    )
  })
})

describe('stripServiceNowUrls', () => {
  it('removes microstrategy.service-now.com URLs', () => {
    const text = 'open https://microstrategy.service-now.com/INC0012345 now'
    expect(stripServiceNowUrls(text)).toBe('open  now')
    expect(stripServiceNowUrls(text)).not.toMatch(/INC0012345/)
  })
})

describe('stripTicketLocalNames', () => {
  it('strips whole-token names case-insensitively', () => {
    expect(stripTicketLocalNames(
      'Acme Fixture Co cannot export',
      ['Acme Fixture Co'],
    )).toBe(' cannot export')
  })

  it('does not strip a name as a substring of an unrelated word', () => {
    expect(stripTicketLocalNames('AcmeSomething export', ['Acme Fixture Co'])).toBe(
      'AcmeSomething export',
    )
  })
})
