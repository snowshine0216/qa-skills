import { describe, test, expect } from 'vitest'
import { postIntake } from '../src/intake.mjs'

const session = { token: 'TKN', cookieHeader: 'iSession=TKN; JSESSIONID=J' }
const baseUrl = 'https://host/MicroStrategyLibrary'

describe('postIntake', () => {
  test('POSTs JSON to the intake endpoint with auth + cookie headers', async () => {
    let captured
    const fakeFetch = async (url, opts) => {
      captured = { url, opts }
      return { status: 202 }
    }
    await postIntake(session, baseUrl, { a: 1 }, fakeFetch)

    expect(captured.url).toBe('https://host/MicroStrategyLibrary/api/autoExpert/intake')
    expect(captured.opts.method).toBe('POST')
    expect(captured.opts.headers['Content-Type']).toBe('application/json')
    expect(captured.opts.headers['X-MSTR-AuthToken']).toBe('TKN')
    expect(captured.opts.headers['Cookie']).toBe(session.cookieHeader)
    expect(JSON.parse(captured.opts.body)).toEqual({ a: 1 })
  })

  test('maps a 202 to ok:true with a numeric latency', async () => {
    const r = await postIntake(session, baseUrl, {}, async () => ({ status: 202 }))
    expect(r.status).toBe(202)
    expect(r.ok).toBe(true)
    expect(typeof r.ms).toBe('number')
    expect(r.ms).toBeGreaterThanOrEqual(0)
  })

  test('maps a 500 to ok:false', async () => {
    const r = await postIntake(session, baseUrl, {}, async () => ({ status: 500 }))
    expect(r.status).toBe(500)
    expect(r.ok).toBe(false)
  })

  test('attaches an AbortSignal when a timeout is given', async () => {
    let captured
    const fakeFetch = async (_url, opts) => {
      captured = opts
      return { status: 202 }
    }
    await postIntake(session, baseUrl, {}, fakeFetch, 5000)
    expect(captured.signal).toBeInstanceOf(AbortSignal)
  })

  test('omits the signal when no timeout is given', async () => {
    let captured
    const fakeFetch = async (_url, opts) => {
      captured = opts
      return { status: 202 }
    }
    await postIntake(session, baseUrl, {}, fakeFetch)
    expect(captured.signal).toBeUndefined()
  })

  test('maps a thrown network error to status 0, ok:false', async () => {
    const r = await postIntake(session, baseUrl, {}, async () => {
      throw new Error('ECONNRESET')
    })
    expect(r.status).toBe(0)
    expect(r.ok).toBe(false)
    expect(typeof r.ms).toBe('number')
  })
})
