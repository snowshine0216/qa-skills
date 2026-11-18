// Who may read and who may change state (owner 2026-11-18: LAN read-only). Pure.
import { describe, expect, it } from 'vitest'
import { hostServed, isLoopbackPeer, isLocalViewer, lanUrls, writeAllowed } from '../../lib/ui/access.mjs'

const PORT = 8126
const local = { peer: '127.0.0.1', host: `127.0.0.1:${PORT}`, origin: undefined, marker: '1' }

describe('isLoopbackPeer', () => {
  it('IPv4, IPv6 and IPv4-mapped loopback only', () => {
    ;['127.0.0.1', '::1', '::ffff:127.0.0.1'].forEach((a) => expect(isLoopbackPeer(a)).toBe(true))
    ;['10.197.105.22', '::ffff:10.0.0.1', '', undefined, '127.0.0.1.evil'].forEach((a) => expect(isLoopbackPeer(a)).toBe(false))
  })
})

describe('hostServed', () => {
  it('loopback mode serves only loopback Host headers for this port (DNS rebinding guard)', () => {
    expect(hostServed(`localhost:${PORT}`, PORT, false)).toBe(true)
    expect(hostServed(`[::1]:${PORT}`, PORT, false)).toBe(true)
    expect(hostServed('evil.example', PORT, false)).toBe(false)
    expect(hostServed(`127.0.0.1:${PORT + 1}`, PORT, false)).toBe(false)
    expect(hostServed(undefined, PORT, false)).toBe(false)
  })
  it('public mode serves any Host', () => {
    expect(hostServed(`10.197.105.22:${PORT}`, PORT, true)).toBe(true)
    expect(hostServed(undefined, PORT, true)).toBe(true)
  })
})

describe('isLocalViewer', () => {
  it('this machine through a loopback Host', () => {
    expect(isLocalViewer(local, PORT)).toBe(true)
    expect(isLocalViewer({ ...local, host: `10.197.105.22:${PORT}` }, PORT)).toBe(false)
    expect(isLocalViewer({ ...local, peer: '10.197.34.87' }, PORT)).toBe(false)
  })
})

describe('writeAllowed', () => {
  it('this machine, a loopback Host, the page marker, and no foreign Origin', () => {
    expect(writeAllowed(local, PORT)).toBe(true)
    expect(writeAllowed({ ...local, origin: `http://localhost:${PORT}` }, PORT)).toBe(true)
  })
  it('refused from another machine, through a LAN Host, without the marker or from another origin', () => {
    expect(writeAllowed({ ...local, peer: '10.197.34.87' }, PORT)).toBe(false)
    expect(writeAllowed({ ...local, host: `10.197.105.22:${PORT}` }, PORT)).toBe(false)
    expect(writeAllowed({ ...local, marker: undefined }, PORT)).toBe(false)
    expect(writeAllowed({ ...local, origin: 'http://evil.example' }, PORT)).toBe(false)
    expect(writeAllowed({ ...local, origin: `http://10.197.105.22:${PORT}` }, PORT)).toBe(false)
  })
})

describe('lanUrls', () => {
  it('one URL per external IPv4 address, internal and IPv6 left out', () => {
    const interfaces = {
      lo0: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
      en0: [{ family: 'IPv4', address: '10.197.105.22', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }],
      utun4: [{ family: 'IPv4', address: '198.18.0.1', internal: false }],
    }
    expect(lanUrls(interfaces, PORT)).toEqual(['http://10.197.105.22:8126/', 'http://198.18.0.1:8126/'])
    expect(lanUrls({}, PORT)).toEqual([])
  })
})
