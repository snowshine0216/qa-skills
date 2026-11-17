import { describe, expect, it } from 'vitest'
import { cfNumber, discoverFields } from '../../../lib/readers/jira/fields.mjs'
import { fixture } from './scenario.mjs'

describe('discoverFields (field ids by name)', () => {
  it('finds QA Owner, Affected Customers and Regression in the recorded field list', () => {
    expect(discoverFields(fixture('fields'))).toEqual({
      ok: true, ids: { qaOwner: 'customfield_10520', affectedCustomers: 'customfield_10355', regression: 'customfield_10040' }, notes: [],
    })
  })

  it('a missing field becomes a FIELD_NOT_FOUND note and a null id, never a guess', () => {
    const list = fixture('fields').filter((f) => f.name !== 'QA Owner')
    expect(discoverFields(list)).toEqual({
      ok: true, ids: { qaOwner: null, affectedCustomers: 'customfield_10355', regression: 'customfield_10040' },
      notes: [{ code: 'FIELD_NOT_FOUND', field: 'QA Owner' }],
    })
  })

  it('a response that is not a field list is malformed', () => {
    expect(discoverFields({ errorMessages: ['x'] })).toEqual({ ok: false, reason: 'MALFORMED_FIELDS' })
  })

  it('cfNumber turns a custom field id into its JQL number', () => {
    expect(cfNumber('customfield_10520')).toBe('10520')
    expect(cfNumber('labels')).toBe(null)
    expect(cfNumber(null)).toBe(null)
  })
})
