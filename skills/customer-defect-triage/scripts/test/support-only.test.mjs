import { describe, expect, it } from 'vitest'
import { evaluateSupportOnly } from '../lib/support-only.mjs'

const approved = Object.freeze({
  approved: true,
  activeAccountIds: Object.freeze(['support-1', 'support-2']),
})

describe('evaluateSupportOnly', () => {
  it('[A1-support-only] accepts non-empty comments written only by approved active account IDs', () => {
    expect(evaluateSupportOnly({
      comments: [{ author: { accountId: 'support-1', displayName: 'Ignored' } }],
      approval: approved,
    })).toBe(true)
  })

  it.each([
    ['zero comments', [], approved],
    ['unapproved registry', [{ author: { accountId: 'support-1' } }], { ...approved, approved: false }],
    ['empty registry', [{ author: { accountId: 'support-1' } }], { ...approved, activeAccountIds: [] }],
    ['inactive account', [{ author: { accountId: 'support-1' } }], { ...approved, activeAccountIds: ['support-2'] }],
    ['non-support author', [{ author: { accountId: 'customer-1' } }], approved],
    ['missing account ID', [{ author: {} }], approved],
  ])('fails closed for %s', (_label, comments, approval) => {
    expect(evaluateSupportOnly({ comments, approval })).toBe(false)
  })
})
