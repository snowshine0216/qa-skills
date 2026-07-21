// Batch 2 decomposition (capabilityHttpFetch.mjs, 352 lines -> split). The
// DNS/private-address SSRF guard extracted verbatim: rejects a hostname that
// resolves to a private/loopback/link-local/CGNAT/"this network" address,
// unless `allowPrivate` (the default-permissive operator lane, Step 2) is
// set. `lookup` is always an injected fake — never real DNS.
//
// This is the module the batch-2 brief calls out by name: "if you extract
// [the DNS/private-address policy], its tests must come with it and must
// still cover the private-range, loopback, link-local, and
// redirect-to-private cases." The redirect-to-private case is already
// covered end-to-end in capabilityHttpFetch.test.mjs (unchanged, still
// passing); this file adds direct unit coverage for every private-range
// branch of isDisallowedResolvedAddress, several of which had no dedicated
// unit test before this extraction (only reachable indirectly through
// fetchAllowlistedArtifact with a 10.x/169.254.x example each).
import { describe, it, expect } from 'vitest'
import { isDisallowedResolvedAddress, validateResolvedAddress } from '../../lib/capability/capabilityDnsPolicy.mjs'

describe('isDisallowedResolvedAddress — the SSRF guard predicate', () => {
  it.each([
    ['IPv4 loopback', '127.0.0.1'],
    ['IPv4 loopback range', '127.255.255.254'],
    ['RFC1918 10.0.0.0/8', '10.1.2.3'],
    ['RFC1918 172.16.0.0/12 (low bound)', '172.16.0.1'],
    ['RFC1918 172.16.0.0/12 (high bound)', '172.31.255.254'],
    ['RFC1918 192.168.0.0/16', '192.168.1.1'],
    ['link-local 169.254.0.0/16 (cloud metadata)', '169.254.169.254'],
    ['carrier-grade NAT 100.64.0.0/10', '100.64.0.1'],
    ['"this network" 0.0.0.0/8', '0.0.0.1'],
    ['IPv6 loopback ::1', '::1'],
    ['IPv6 loopback expanded', '0:0:0:0:0:0:0:1'],
    ['IPv6 unique-local fc00::/7 (fc)', 'fc00::1'],
    ['IPv6 unique-local fc00::/7 (fd)', 'fd12:3456::1'],
    ['IPv6 link-local fe80::/10', 'fe80::1'],
  ])('flags %s (%s) as disallowed', (_label, address) => {
    expect(isDisallowedResolvedAddress(address)).toBe(true)
  })

  it.each([
    ['a public IPv4 address', '203.0.113.10'],
    ['a public IPv6 address', '2001:db8::1'],
    ['172.15.x.x (just below the RFC1918 /12 range)', '172.15.255.255'],
    ['172.32.x.x (just above the RFC1918 /12 range)', '172.32.0.1'],
  ])('does NOT flag %s (%s)', (_label, address) => {
    expect(isDisallowedResolvedAddress(address)).toBe(false)
  })
})

describe('validateResolvedAddress — the async DNS-resolution edge', () => {
  it('rejects when the injected lookup throws (unresolved hostname)', async () => {
    const lookup = async () => { throw new Error('ENOTFOUND') }
    const result = await validateResolvedAddress('nowhere.example', lookup)
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' })
  })

  it('rejects when the lookup resolves to zero records', async () => {
    const result = await validateResolvedAddress('empty.example', async () => [])
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' })
  })

  it('rejects if ANY resolved record is private, even when another record is public', async () => {
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }, { address: '10.0.0.1', family: 4 }]
    const result = await validateResolvedAddress('mixed.example', lookup)
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_PRIVATE_ADDRESS' })
  })

  it('accepts when every resolved record is public', async () => {
    const lookup = async () => [{ address: '203.0.113.10', family: 4 }]
    const result = await validateResolvedAddress('public.example', lookup)
    expect(result).toEqual({ ok: true })
  })

  it('allowPrivate bypasses the private-address rejection (Step 2 permissive lane)', async () => {
    const lookup = async () => [{ address: '10.12.0.7', family: 4 }]
    const result = await validateResolvedAddress('internal.example', lookup, { allowPrivate: true })
    expect(result).toEqual({ ok: true })
  })

  it('allowPrivate still fails CLOSED on a DNS-unresolved host (not allow-anything)', async () => {
    const lookup = async () => { throw new Error('ENOTFOUND') }
    const result = await validateResolvedAddress('nowhere.example', lookup, { allowPrivate: true })
    expect(result).toEqual({ ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' })
  })
})
