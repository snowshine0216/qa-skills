import { describe, it, expect } from 'vitest'
import { extractAccounts, accountPrefix, dotenvLines, maskAccount } from '../../lib/envs/ticketAccounts.mjs'

describe('extractAccounts', () => {
  it('reads "login with user/pass" (BCED-8472 comment 1110047)', () => {
    expect(extractAccounts('…/K53--K46/edit login with tqmsuser/ddset\n2. Right-click Item')).toEqual([{ user: 'tqmsuser', pass: 'ddset' }])
  })
  it('reads user and password labels', () => {
    expect(extractAccounts('User: dm2 Password: secret1')).toEqual([{ user: 'dm2', pass: 'secret1' }])
    expect(extractAccounts('username/password: alice / p@ss#1')).toEqual([{ user: 'alice', pass: 'p@ss#1' }])
    expect(extractAccounts('credentials: bob/xyz')).toEqual([{ user: 'bob', pass: 'xyz' }])
  })
  it('reads a user with a blank password', () => {
    expect(extractAccounts('log in as dm2 with blank password')).toEqual([{ user: 'dm2', pass: '' }])
  })
  it('ignores paths and URLs that only look like user/pass', () => {
    expect(extractAccounts('open https://h/MicroStrategyLibrary/app/B628/506E and Public Objects/Reports')).toEqual([])
  })
  it('dedupes by user, first mention wins', () => {
    expect(extractAccounts('login with a/b. later: login with a/c')).toEqual([{ user: 'a', pass: 'b' }])
  })
})

describe('account slot keys', () => {
  it('names the env slot prefix the account gate reads', () => {
    expect(accountPrefix('TEC_L_1301917')).toBe('QA_LIBRARY_TEC_L_1301917')
  })
  it('builds .env lines for the first account, with the Library URL', () => {
    expect(dotenvLines('TEC_L_1301917', { user: 'tqmsuser', pass: 'ddset' }, 'https://h/MicroStrategyLibrary')).toEqual([
      'QA_LIBRARY_TEC_L_1301917_USER=tqmsuser',
      'QA_LIBRARY_TEC_L_1301917_PASS=ddset',
      'QA_LIBRARY_TEC_L_1301917_URL=https://h/MicroStrategyLibrary',
    ])
  })
  it('masks the password for printing', () => {
    expect(maskAccount({ user: 'u', pass: 'ddset' })).toEqual({ user: 'u', pass: '***' })
    expect(maskAccount({ user: 'u', pass: '' })).toEqual({ user: 'u', pass: '(blank)' })
  })
})
