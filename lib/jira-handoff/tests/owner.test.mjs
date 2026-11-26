import { describe, expect, it } from 'vitest'
import { DEFAULT_QA_OWNER_FIELD, issueStatus, qaOwnerOf } from '../owner.mjs'

const issue = (fields) => ({ key: 'BCIN-1', fields })

describe('qaOwnerOf', () => {
  it('reads the QA Owner user field (customfield_10520 by default)', () => {
    const owner = { accountId: '5c66-abc', displayName: 'Ana QA' }
    expect(DEFAULT_QA_OWNER_FIELD).toBe('customfield_10520')
    expect(qaOwnerOf(issue({ customfield_10520: owner }))).toEqual({ id: '5c66-abc', name: 'Ana QA' })
  })
  it('honours another field id', () => {
    expect(qaOwnerOf(issue({ customfield_1: { accountId: 'a1' } }), 'customfield_1')).toEqual({ id: 'a1', name: 'a1' })
  })
  it('is null when the field is empty or has no account id', () => {
    expect(qaOwnerOf(issue({ customfield_10520: null }))).toBeNull()
    expect(qaOwnerOf(issue({ customfield_10520: { displayName: 'No id' } }))).toBeNull()
    expect(qaOwnerOf(undefined)).toBeNull()
  })
})

describe('issueStatus', () => {
  it('is the status name, or null', () => {
    expect(issueStatus(issue({ status: { name: 'Ready For Validation' } }))).toBe('Ready For Validation')
    expect(issueStatus(issue({}))).toBeNull()
  })
})
