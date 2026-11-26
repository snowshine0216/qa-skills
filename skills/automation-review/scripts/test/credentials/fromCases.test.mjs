import { describe, expect, it } from 'vitest'
import { credentialRecordsOf } from '../../lib/credentials/fromCases.mjs'

const f = (value, source = 'spec:a.ts@abcd1234') => ({ value, source, secret: true })
const kase = (over = {}) => ({
  job: 'J', build: { number: 5, timestamp: '2026-11-26T01:00:00Z' }, baseUrl: { value: 'https://env.example.com:8443/MicroStrategyLibrary/', source: 'console:L1' },
  account: { user: { value: 'u1', source: 'spec:a.ts@abcd1234' }, password: f('pw1') }, ...over,
})

describe('credentialRecordsOf', () => {
  it('spec vs ci role from the password source; host has no port', () => {
    const recs = credentialRecordsOf([kase(), kase({ account: { user: { value: 'u2', source: 'x' }, password: f('pw2', 'derived:account.ciPassword') } })])
    expect(recs).toEqual([
      { host: 'env.example.com', user: 'u1', role: 'spec', password: 'pw1', source: 'J#5' },
      { host: 'env.example.com', user: 'u2', role: 'ci', password: 'pw2', source: 'J#5' },
    ])
  })
  it('adds the web-server and setup accounts; skips unresolved', () => {
    const c = kase({
      account: { user: { value: 'u1' , source: 's' }, password: { unresolved: 'x', secret: true }, webServerUser: { value: 'ws', source: 's' }, webServerPassword: f('wspw', 'console:L2') },
      setupAccount: { user: { value: 'su', source: 's' }, password: f('supw') },
    })
    expect(credentialRecordsOf([c]).map((r) => [r.user, r.role, r.password])).toEqual([['ws', 'webserver', 'wspw'], ['su', 'spec', 'supw']])
  })
  it('newest build wins per key', () => {
    const old = kase({ build: { number: 4, timestamp: '2026-11-25T01:00:00Z' }, account: { user: { value: 'u1', source: 's' }, password: f('old') } })
    expect(credentialRecordsOf([kase(), old]).map((r) => r.password)).toEqual(['pw1'])
    expect(credentialRecordsOf([old, kase()]).map((r) => r.password)).toEqual(['pw1'])
  })
})
