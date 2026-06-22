import { describe, test, expect } from 'vitest'
import { makeIntakeRequester } from '../src/intake.mjs'

const baseUrl = 'https://host/MicroStrategyLibrary'
const template = { interactions: [], errors: [], networkErrors: [], metadata: { userAgent: 'o', userId: 'U' } }
const session = { token: 'T0', cookieHeader: 'iSession=T0' }

describe('makeIntakeRequester', () => {
  test('increments the iteration nonce across calls', async () => {
    const bodies = []
    const fetchImpl = async (_url, opts) => {
      bodies.push(JSON.parse(opts.body))
      return { status: 202 }
    }
    const req = makeIntakeRequester({ session, baseUrl, template, fetchImpl, now: () => 1 })
    await req()
    await req()
    expect(bodies[0].metadata.userAgent).not.toBe(bodies[1].metadata.userAgent)
  })

  test('re-authenticates once on 401 and retries with the fresh session', async () => {
    let calls = 0
    let reauthCount = 0
    const tokensSeen = []
    const fetchImpl = async (_url, opts) => {
      tokensSeen.push(opts.headers['X-MSTR-AuthToken'])
      calls += 1
      return { status: calls === 1 ? 401 : 202 }
    }
    const reauth = async () => {
      reauthCount += 1
      return { token: 'T1', cookieHeader: 'iSession=T1' }
    }
    const req = makeIntakeRequester({ session, baseUrl, template, fetchImpl, reauth, now: () => 1 })
    const sample = await req()

    expect(reauthCount).toBe(1)
    expect(sample.status).toBe(202)
    expect(sample.ok).toBe(true)
    expect(tokensSeen).toEqual(['T0', 'T1']) // first old token, retry with fresh
  })

  test('does not retry when there is no reauth function', async () => {
    let calls = 0
    const fetchImpl = async () => {
      calls += 1
      return { status: 401 }
    }
    const req = makeIntakeRequester({ session, baseUrl, template, fetchImpl, now: () => 1 })
    const sample = await req()
    expect(calls).toBe(1)
    expect(sample.status).toBe(401)
  })
})
