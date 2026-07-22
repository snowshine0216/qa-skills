// skills/qa-browser-test/scripts/test/errorSignal.test.mjs
import { describe, it, expect } from 'vitest'
import { signalKey } from '../../lib/defect-detection/errorSignal.mjs'

describe('signalKey', () => {
  it('keys console and network signals for the same failed url+status identically', () => {
    const consoleSig = {
      channel: 'console', level: 'error', url: 'https://h.example/api/x',
      status: 500, message: 'Failed to load resource: 500 (Internal Server Error) https://h.example/api/x', ts: 10,
    }
    const networkSig = {
      channel: 'network', level: 'error', url: 'https://h.example/api/x',
      status: 500, message: 'Internal Server Error', ts: 12,
    }
    expect(signalKey(consoleSig)).toBe(signalKey(networkSig))
  })

  it('ignores query-string ordering and trailing slashes in the url', () => {
    const a = { channel: 'network', level: 'error', url: 'https://h/api?b=2&a=1', status: 400, message: 'x', ts: 1 }
    const b = { channel: 'network', level: 'error', url: 'https://h/api/?a=1&b=2', status: 400, message: 'y', ts: 2 }
    expect(signalKey(a)).toBe(signalKey(b))
  })

  it('distinguishes different statuses on the same url', () => {
    const a = { channel: 'network', level: 'error', url: 'https://h/api', status: 400, message: 'x', ts: 1 }
    const b = { channel: 'network', level: 'error', url: 'https://h/api', status: 500, message: 'x', ts: 2 }
    expect(signalKey(a)).not.toBe(signalKey(b))
  })

  it('keys console-only errors (no url/status) by normalized message', () => {
    const a = { channel: 'console', level: 'error', url: '', status: null, message: 'AG.getFilterType is not a function', ts: 1 }
    const b = { channel: 'console', level: 'error', url: '', status: null, message: '  AG.getFilterType is not a function  ', ts: 9 }
    expect(signalKey(a)).toBe(signalKey(b))
  })
})
