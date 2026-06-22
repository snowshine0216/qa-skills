import { describe, test, expect } from 'vitest'
import { login } from '../src/auth.mjs'

const baseUrl = 'https://host/MicroStrategyLibrary'
const creds = { user: 'Administrator', pass: 'secret' }

const headersWith = (token, cookies) => {
  const h = new Headers()
  if (token) h.set('x-mstr-authtoken', token)
  for (const c of cookies) h.append('set-cookie', c)
  return h
}

describe('login', () => {
  test('posts credentials and returns token + joined cookie header', async () => {
    let captured
    const fakeFetch = async (url, opts) => {
      captured = { url, opts }
      return {
        status: 204,
        headers: headersWith('TKN123', [
          'iSession=abc; Path=/x; HttpOnly',
          'JSESSIONID=def; Path=/x; Secure',
        ]),
      }
    }
    const session = await login(baseUrl, '/api/auth/login', creds, fakeFetch)

    expect(captured.url).toBe('https://host/MicroStrategyLibrary/api/auth/login')
    expect(JSON.parse(captured.opts.body)).toEqual({
      username: 'Administrator',
      password: 'secret',
      loginMode: 1,
    })
    expect(session.token).toBe('TKN123')
    expect(session.cookieHeader).toBe('iSession=abc; JSESSIONID=def')
  })

  test('throws when login returns an error status', async () => {
    const fakeFetch = async () => ({ status: 401, headers: new Headers() })
    await expect(login(baseUrl, '/api/auth/login', creds, fakeFetch)).rejects.toThrow(/login/i)
  })

  test('throws when no auth token is present in the response', async () => {
    const fakeFetch = async () => ({ status: 204, headers: headersWith(null, ['iSession=abc']) })
    await expect(login(baseUrl, '/api/auth/login', creds, fakeFetch)).rejects.toThrow(/token/i)
  })
})
