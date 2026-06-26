// skills/library-language-users/scripts/test/rest.test.mjs
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  login,
  listLanguages,
  createLanguage,
  findUserByLogin,
  getUserMemberships,
  createUser,
  createUserEmailAddress,
} from '../lib/rest.mjs'

const BASE = 'https://h/MicroStrategyLibrary'
const SESSION = { token: 'TOK', cookie: 'iSession=abc; JSESSIONID=xyz' }
afterEach(() => vi.unstubAllGlobals())

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('login', () => {
  it('returns the auth token and the joined session cookie', async () => {
    const headers = new Headers()
    headers.set('X-MSTR-AuthToken', 'TOK')
    headers.append('Set-Cookie', 'iSession=abc; Path=/; HttpOnly')
    headers.append('Set-Cookie', 'JSESSIONID=xyz; Path=/')
    const fetchMock = vi.fn(async () => new Response(null, { status: 204, headers }))
    vi.stubGlobal('fetch', fetchMock)
    const session = await login(BASE, 'administrator', '1')
    expect(session).toEqual({ token: 'TOK', cookie: 'iSession=abc; JSESSIONID=xyz' })
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/auth/login')
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body)).toEqual({ username: 'administrator', password: '1', loginMode: 1 })
  })

  it('throws when no token header is present', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    await expect(login(BASE, 'a', 'b')).rejects.toThrow(/no X-MSTR-AuthToken/)
  })
})

describe('listLanguages', () => {
  it('GETs /api/languages with the token AND session cookie, returns the array', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ languages: [{ name: 'Japanese' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const langs = await listLanguages(BASE, SESSION)
    expect(langs).toEqual([{ name: 'Japanese' }])
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/languages')
    expect(opts.headers['X-MSTR-AuthToken']).toBe('TOK')
    expect(opts.headers.Cookie).toBe('iSession=abc; JSESSIONID=xyz')
  })

  it('throws with the body text on a non-ok status (e.g. 401 missing cookie)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('expired', { status: 401 })))
    await expect(listLanguages(BASE, SESSION)).rejects.toThrow(/listLanguages failed: 401 expired/)
  })
})

describe('createLanguage', () => {
  it('POSTs baseLanguageLcid + name (with the session cookie) and returns the created language', async () => {
    const created = { id: 'L9', name: 'English (India)', lcid: 16393, baseLangLcid: 0, baseLanguageLcid: 16393, languageAbbreviation: 'en_IN' }
    const fetchMock = vi.fn(async () => jsonResponse(created))
    vi.stubGlobal('fetch', fetchMock)
    const res = await createLanguage(BASE, SESSION, { baseLanguageLcid: 16393, name: 'English (India)' })
    expect(res).toEqual(created)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/languages')
    expect(opts.method).toBe('POST')
    expect(opts.headers.Cookie).toBe('iSession=abc; JSESSIONID=xyz')
    expect(JSON.parse(opts.body)).toEqual({ baseLanguageLcid: 16393, name: 'English (India)' })
  })

  it('throws on a non-ok status with the body text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad', { status: 400 })))
    await expect(createLanguage(BASE, SESSION, { baseLanguageLcid: 1, name: 'x' })).rejects.toThrow(/createLanguage failed: 400 bad/)
  })
})

describe('findUserByLogin', () => {
  it('queries abbreviationBegins and exact-matches the abbreviation', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ users: [{ id: 'U1', abbreviation: 'aexpm_extra' }, { id: 'U2', abbreviation: 'aexpm' }] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = await findUserByLogin(BASE, SESSION, 'aexpm')
    expect(user).toEqual({ id: 'U2', abbreviation: 'aexpm' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://h/MicroStrategyLibrary/api/users?abbreviationBegins=aexpm&limit=100')
    expect(fetchMock.mock.calls[0][1].headers.Cookie).toBe('iSession=abc; JSESSIONID=xyz')
  })

  it('returns null when no exact match exists', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ users: [{ id: 'U1', abbreviation: 'aexpm_x' }] })))
    expect(await findUserByLogin(BASE, SESSION, 'aexpm')).toBeNull()
  })
})

describe('getUserMemberships', () => {
  it('returns the groups as {id,name} objects (so callers can filter system groups)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      jsonResponse({ memberships: [{ id: 'G1', name: 'Everyone' }, { id: 'G2', name: 'AI Demo user group' }] }),
    ))
    expect(await getUserMemberships(BASE, SESSION, 'U2')).toEqual([
      { id: 'G1', name: 'Everyone' },
      { id: 'G2', name: 'AI Demo user group' },
    ])
  })
})

describe('createUser', () => {
  it('POSTs username, fullName, password, memberships, enabled:true and NO email (MSTR auto-derives it)', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 'NEW', abbreviation: 'aexpm_en-IN' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const res = await createUser(BASE, SESSION, {
      username: 'aexpm_en-IN',
      fullName: 'aexpm_en-IN',
      password: '1',
      memberships: ['G2'],
    })
    expect(res).toEqual({ id: 'NEW', abbreviation: 'aexpm_en-IN' })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body).toEqual({
      username: 'aexpm_en-IN',
      fullName: 'aexpm_en-IN',
      password: '1',
      memberships: ['G2'],
      enabled: true,
    })
    // Sending defaultEmailAddress suppresses MSTR's auto-generation and is ignored -> empty email
    expect(body).not.toHaveProperty('defaultEmailAddress')
  })

  it('throws with the body text on a non-ok status (e.g. 500 Everyone group)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('already exists in child collection', { status: 500 })))
    await expect(
      createUser(BASE, SESSION, { username: 'u', fullName: 'u', password: '1', memberships: [] }),
    ).rejects.toThrow(/createUser failed: 500 already exists in child collection/)
  })
})

describe('createUserEmailAddress', () => {
  it('POSTs a Default Email address to /users/{id}/addresses (this is how the email is set)', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ addresses: [{ id: 'A1', value: 'aexpm_en-AU@test.com' }] }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await createUserEmailAddress(BASE, SESSION, 'U9', 'aexpm_en-AU@test.com')
    expect(res).toEqual({ addresses: [{ id: 'A1', value: 'aexpm_en-AU@test.com' }] })
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://h/MicroStrategyLibrary/api/users/U9/addresses')
    expect(opts.method).toBe('POST')
    expect(opts.headers.Cookie).toBe('iSession=abc; JSESSIONID=xyz')
    const body = JSON.parse(opts.body)
    expect(body).toMatchObject({ name: 'Default Email', deliveryMode: 'EMAIL', value: 'aexpm_en-AU@test.com', isDefault: true })
    expect(typeof body.deviceId).toBe('string')
    expect(body.deviceId.length).toBeGreaterThan(0)
  })

  it('throws with the body text on a non-ok status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad device', { status: 400 })))
    await expect(createUserEmailAddress(BASE, SESSION, 'U9', 'x@test.com')).rejects.toThrow(
      /createUserEmailAddress failed: 400 bad device/,
    )
  })
})
