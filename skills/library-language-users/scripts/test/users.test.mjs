// skills/library-language-users/scripts/test/users.test.mjs
import { describe, it, expect, vi } from 'vitest'
import { ensureUser } from '../lib/users.mjs'

const ARGS = { baseUrl: 'B', session: 'S', sourceUser: 'aexpm', password: '1', abbreviation: 'en_IN' }

describe('ensureUser', () => {
  it('skips when the target user already exists (no create call)', async () => {
    const existing = { id: 'EX', abbreviation: 'aexpm_en-IN' }
    const rest = {
      findUserByLogin: vi.fn(async (b, s, login) => (login === 'aexpm_en-IN' ? existing : null)),
      getUserMemberships: vi.fn(),
      createUser: vi.fn(),
      createUserEmailAddress: vi.fn(),
    }
    const res = await ensureUser(rest, ARGS)
    expect(res).toEqual({ status: 'skipped', username: 'aexpm_en-IN', user: existing })
    expect(rest.createUser).not.toHaveBeenCalled()
    expect(rest.createUserEmailAddress).not.toHaveBeenCalled()
  })

  it('duplicates aexpm: copies memberships excluding Everyone, creates the user (no email — MSTR auto-derives it)', async () => {
    const source = { id: 'SRC', abbreviation: 'aexpm' }
    const created = { id: 'NEW', abbreviation: 'aexpm_en-IN' }
    const rest = {
      findUserByLogin: vi.fn(async (b, s, login) => (login === 'aexpm' ? source : null)),
      getUserMemberships: vi.fn(async () => [
        { id: 'G1', name: 'Everyone' },
        { id: 'G2', name: 'AI Demo user group' },
        { id: 'G3', name: 'Mobile Users' },
      ]),
      createUser: vi.fn(async () => created),
      createUserEmailAddress: vi.fn(async () => ({})),
    }
    const res = await ensureUser(rest, ARGS)
    expect(res).toEqual({ status: 'created', username: 'aexpm_en-IN', user: created })
    expect(rest.getUserMemberships).toHaveBeenCalledWith('B', 'S', 'SRC')
    expect(rest.createUser).toHaveBeenCalledWith('B', 'S', {
      username: 'aexpm_en-IN',
      fullName: 'aexpm_en-IN',
      password: '1',
      memberships: ['G2', 'G3'],
    })
    // the email is set via a Default Email address on the new user
    expect(rest.createUserEmailAddress).toHaveBeenCalledWith('B', 'S', 'NEW', 'aexpm_en-IN@test.com')
  })

  it('throws when the source user is not found', async () => {
    const rest = { findUserByLogin: vi.fn(async () => null), getUserMemberships: vi.fn(), createUser: vi.fn() }
    await expect(ensureUser(rest, ARGS)).rejects.toThrow(/Source user "aexpm" not found/)
  })
})
