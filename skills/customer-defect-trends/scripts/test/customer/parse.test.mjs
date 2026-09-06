import { describe, expect, it } from 'vitest'
import {
  customerIdentity,
  parseCustomers,
  parseIssueCustomers,
  plainFromAdfOrText,
} from '../../lib/customer/parse.mjs'

const A1_PLAINTEXT = 'Acme Fixture Co, Beta Fixture\nhttps://microstrategy.service-now.com/INC999'

const namesAdf = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Acme Fixture Co, Beta Fixture' }],
    },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'https://microstrategy.service-now.com/INC999' }],
    },
  ],
}

describe('plainFromAdfOrText', () => {
  it('returns empty string for null and undefined', () => {
    expect(plainFromAdfOrText(null)).toBe('')
    expect(plainFromAdfOrText(undefined)).toBe('')
  })

  it('passes a string through', () => {
    expect(plainFromAdfOrText('Acme Fixture Co')).toBe('Acme Fixture Co')
  })

  it('flattens an ADF doc to plaintext', () => {
    expect(plainFromAdfOrText(namesAdf)).toBe(A1_PLAINTEXT)
  })
})

describe('customerIdentity', () => {
  it('case-folds after trim', () => {
    expect(customerIdentity('  Acme Fixture Co  ')).toBe('acme fixture co')
  })
})

describe('parseCustomers', () => {
  it('splits the A1 example, flags ServiceNow, and drops INC from display names', () => {
    const result = parseCustomers(A1_PLAINTEXT)
    expect(result).toEqual({
      customers: ['Acme Fixture Co', 'Beta Fixture'],
      hasServiceNowCase: true,
    })
    expect(result.customers.some((name) => /INC/i.test(name))).toBe(false)
    expect(JSON.stringify(result.customers)).not.toMatch(/INC999|INC0099999/)
  })

  it('preserves first-seen display casing and dedupes by identity', () => {
    expect(parseCustomers('Acme Fixture Co, acme fixture co')).toEqual({
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: false,
    })
  })

  it('flags INC and SN tokens on the original plaintext', () => {
    expect(parseCustomers('Acme Fixture Co, INC999').hasServiceNowCase).toBe(true)
    expect(parseCustomers('Acme Fixture Co, SN123').hasServiceNowCase).toBe(true)
    expect(parseCustomers('Acme Fixture Co, INC999').customers).toEqual(['Acme Fixture Co'])
    expect(parseCustomers('Acme Fixture Co, SN123').customers).toEqual(['Acme Fixture Co'])
  })

  it('uses top-level brace spans as display names and strips a trailing - token', () => {
    expect(parseCustomers('{Acme Fixture Co} - INC999')).toEqual({
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: true,
    })
  })

  it('keeps a comma inside braces as one display name', () => {
    expect(parseCustomers('{Acme Fixture Co, Inc.} - INC999')).toEqual({
      customers: ['Acme Fixture Co, Inc.'],
      hasServiceNowCase: true,
    })
  })

  it('splits semicolon-joined brace spans into two names', () => {
    expect(parseCustomers('{A} - INC1;{B} - INC2')).toEqual({
      customers: ['A', 'B'],
      hasServiceNowCase: true,
    })
  })

  it('drops junk tokens such as } and Inc. -', () => {
    expect(parseCustomers('}').customers).toEqual([])
    expect(parseCustomers('Inc. -').customers).toEqual([])
    expect(parseCustomers('{Acme Fixture Co} - INC999; }; Inc. -').customers).toEqual([
      'Acme Fixture Co',
    ])
    expect(parseCustomers('Acme Fixture Co, }, Inc. -').customers).toEqual(['Acme Fixture Co'])
  })
})

describe('parseIssueCustomers', () => {
  it('parses an ADF Affected Customers field with a ServiceNow link', () => {
    expect(parseIssueCustomers({ affectedCustomers: namesAdf, serviceNowCase: null })).toEqual({
      customers: ['Acme Fixture Co', 'Beta Fixture'],
      hasServiceNowCase: true,
    })
  })

  it('sets hasServiceNowCase when 10454 is nonempty after plaintext conversion', () => {
    expect(parseIssueCustomers({
      affectedCustomers: 'Acme Fixture Co',
      serviceNowCase: { value: 'INC0099999' },
    })).toEqual({
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: true,
    })
  })

  it('does not put ServiceNow case text or ids into customers', () => {
    const result = parseIssueCustomers({
      affectedCustomers: 'Acme Fixture Co',
      serviceNowCase: 'INC0099999 https://microstrategy.service-now.com/INC999',
    })
    expect(result.customers).toEqual(['Acme Fixture Co'])
    expect(result.hasServiceNowCase).toBe(true)
    expect(JSON.stringify(result.customers)).not.toMatch(/INC|SN\d+|service-now/i)
  })

  it('leaves hasServiceNowCase false when both fields are empty of case signals', () => {
    expect(parseIssueCustomers({
      affectedCustomers: 'Acme Fixture Co',
      serviceNowCase: '',
    })).toEqual({
      customers: ['Acme Fixture Co'],
      hasServiceNowCase: false,
    })
  })
})
