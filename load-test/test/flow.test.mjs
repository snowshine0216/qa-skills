import { describe, test, expect } from 'vitest'
import { parseInstanceId, makeFlowRequester } from '../src/flow.mjs'

describe('parseInstanceId', () => {
  test('reads mid, then instanceId, then id', () => {
    expect(parseInstanceId({ mid: 'M' })).toBe('M')
    expect(parseInstanceId({ instanceId: 'I' })).toBe('I')
    expect(parseInstanceId({ id: 'D' })).toBe('D')
    expect(parseInstanceId({})).toBeNull()
    expect(parseInstanceId(null)).toBeNull()
  })
})

const session = { token: 'T', cookieHeader: 'iSession=T' }
const template = { interactions: [], errors: [], networkErrors: [{ timestamp: 0, url: '/old', method: 'GET', status: 500 }], metadata: { userAgent: 'o', userId: 'U' } }
const base = 'https://luna/MicroStrategyLibrary'
const ids = { dossierId: 'DOSS', projectId: 'PROJ', applicationId: 'APP' }

// Fake fetch that responds based on the URL path.
const makeFakeFetch = (overrides = {}) => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    if (url.endsWith('/instances')) return { status: overrides.instance ?? 201, json: async () => ({ mid: 'MID1' }) }
    if (url.includes('/instances/')) return { status: overrides.get ?? 500, json: async () => ({}) }
    if (url.endsWith('/autoExpert/intake')) return { status: overrides.intake ?? 202, json: async () => ({}) }
    return { status: 404, json: async () => ({}) }
  }
  return { fetchImpl, calls }
}

describe('makeFlowRequester', () => {
  test('runs instance -> get -> intake and returns three tagged samples', async () => {
    const { fetchImpl, calls } = makeFakeFetch()
    const req = makeFlowRequester({ session, baseUrl: base, ...ids, intakeTemplate: template, fetchImpl, now: () => 1 })
    const samples = await req()

    expect(samples.map((s) => s.api)).toEqual(['instance', 'get', 'intake'])
    expect(samples.every((s) => s.ok)).toBe(true) // get=500 counts ok (expected for this dashboard)
    expect(calls[0].url).toBe('https://luna/MicroStrategyLibrary/api/dossiers/DOSS/instances')
    expect(calls[0].opts.headers['X-MSTR-ProjectID']).toBe('PROJ')
    expect(JSON.parse(calls[0].opts.body).applicationId).toBe('APP')
    expect(calls[1].url).toContain('/instances/MID1?') // get uses the created instance id
    expect(calls[2].url).toBe('https://luna/MicroStrategyLibrary/api/autoExpert/intake')
  })

  test('a 503 on get-instance is counted as a failure (infra), unlike an expected 500', async () => {
    const { fetchImpl } = makeFakeFetch({ get: 503 })
    const req = makeFlowRequester({ session, baseUrl: base, ...ids, intakeTemplate: template, fetchImpl, now: () => 1 })
    const samples = await req()
    expect(samples.find((s) => s.api === 'get').ok).toBe(false)
  })

  test('skips the get call when instance creation yields no instance id', async () => {
    const fetchImpl = async (url) => {
      if (url.endsWith('/instances')) return { status: 500, json: async () => ({}) }
      if (url.endsWith('/autoExpert/intake')) return { status: 202, json: async () => ({}) }
      return { status: 404, json: async () => ({}) }
    }
    const req = makeFlowRequester({ session, baseUrl: base, ...ids, intakeTemplate: template, fetchImpl, now: () => 1 })
    const samples = await req()
    expect(samples.map((s) => s.api)).toEqual(['instance', 'intake'])
    expect(samples.find((s) => s.api === 'instance').ok).toBe(false)
  })
})
