// lib/strategy-test/tests/systemCa.test.mjs
import { describe, it, expect } from 'vitest'
import { trustSystemCertificates } from '../systemCa.mjs'

describe('trustSystemCertificates', () => {
  it('sets the default CA list to bundled plus system certificates, deduplicated', () => {
    const calls = []
    const tlsLike = {
      getCACertificates: (kind) => (kind === 'default' ? ['A', 'B'] : ['B', 'LAB']),
      setDefaultCACertificates: (certs) => calls.push(certs),
    }
    expect(trustSystemCertificates(tlsLike)).toBe(true)
    expect(calls).toEqual([['A', 'B', 'LAB']])
  })

  it('is a no-op on a Node without the CA APIs', () => {
    expect(trustSystemCertificates({})).toBe(false)
  })

  it('reports false instead of throwing when the system store is unreadable', () => {
    const tlsLike = {
      getCACertificates: () => { throw new Error('no store') },
      setDefaultCACertificates: () => {},
    }
    expect(trustSystemCertificates(tlsLike)).toBe(false)
  })
})
