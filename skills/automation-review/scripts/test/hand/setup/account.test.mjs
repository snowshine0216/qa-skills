// The account hand-setup logs in with (F1d), pure.
import { describe, expect, it } from 'vitest'
import { ACCOUNT_ROLES, loginAccount } from '../../../lib/hand/setup/account.mjs'

const CASE = Object.freeze({ caseId: 'c', user: 'qa_user', password: 'pw-case' })

describe('loginAccount', () => {
  it('is the setup account when the secrets file has one with a user and password', () => {
    expect(loginAccount({ ...CASE, setupAccount: { user: 'mstr1', password: 'pw-setup' } })).toEqual({ role: 'setup account', user: 'mstr1', password: 'pw-setup' })
  })

  it('falls back to the case account otherwise', () => {
    const fallback = { role: 'case account', user: 'qa_user', password: 'pw-case' }
    expect(loginAccount(CASE)).toEqual(fallback)
    expect(loginAccount({ ...CASE, setupAccount: { user: 'mstr1' } })).toEqual(fallback)
    expect(loginAccount({ ...CASE, setupAccount: { user: '', password: 'x' } })).toEqual(fallback)
    expect(loginAccount({ ...CASE, setupAccount: 'mstr1' })).toEqual(fallback)
  })

  // Clarified 2026-11-22: a step the script runs as the case's own account (a copy client logged in as the case user).
  it('is the case account for a step whose account is "case", even with a setup account', () => {
    expect(loginAccount({ ...CASE, setupAccount: { user: 'mstr1', password: 'pw-setup' } }, 'case')).toEqual({ role: 'case account', user: 'qa_user', password: 'pw-case' })
    expect(loginAccount({ ...CASE, setupAccount: { user: 'mstr1', password: 'pw-setup' } }, 'setup').role).toBe('setup account')
  })

  it('names the two role words', () => {
    expect(ACCOUNT_ROLES).toEqual(['setup account', 'case account'])
  })
})
