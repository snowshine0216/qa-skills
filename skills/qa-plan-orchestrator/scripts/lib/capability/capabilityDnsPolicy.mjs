// DNS / PRIVATE-ADDRESS policy for the capability-fetch SSRF guard (ADR 0025
// §4), split out of capabilityHttpFetch.mjs (Batch 2 decomposition). This is
// the guard against DNS rebinding: a hostname that passes the URL-syntax
// allowlist (capabilityUrlPolicy.mjs) can still resolve to a private,
// loopback, or link-local address — either at the ORIGINAL request or at any
// redirect hop — and capabilityHttpFetch.mjs's runFetchChain re-runs this
// check before every single hop for exactly that reason.
import { lookup as dnsLookup } from 'node:dns/promises'

const IPV4_LITERAL_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

// Pure: default hostname resolver — dns.promises.lookup with {all:true}, so
// every A/AAAA record is checked, not just the one Node happens to prefer.
// Tests never take this path; they inject a deterministic `lookup`. Shared by
// capabilityHttpFetch.mjs's fetchAllowlistedArtifact and
// canary-capability-fetch.mjs's runCanaryCapabilityFetch, so both take the
// exact same resolution behavior rather than two hand-maintained copies.
export const defaultLookup = (hostname) => dnsLookup(hostname, { all: true })

// Pure: IPv4 dotted-decimal -> 4 octets, or null if not a valid literal.
function ipv4Octets(address) {
  const m = String(address).match(IPV4_LITERAL_RE)
  if (!m) return null
  const octets = m.slice(1, 5).map(Number)
  return octets.every((o) => o >= 0 && o <= 255) ? octets : null
}

// Pure: RFC1918/RFC6598/loopback/link-local/"this network" IPv4 ranges.
function isPrivateIpv4(octets) {
  const [a, b] = octets
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 10) return true // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 carrier-grade NAT
  if (a === 0) return true // 0.0.0.0/8
  return false
}

// Pure: unique-local (fc00::/7) and link-local (fe80::/10) IPv6 ranges, plus
// ::1 loopback. Checked on the first hextet's numeric value so shorthand
// (`fd12::1`) and expanded forms agree.
function isPrivateIpv6(address) {
  const normalized = String(address).toLowerCase()
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true
  const firstGroup = normalized.split(':')[0]
  const first = parseInt(firstGroup || '0', 16)
  if (Number.isNaN(first)) return false
  if (first >= 0xfc00 && first <= 0xfdff) return true // fc00::/7
  if (first >= 0xfe80 && first <= 0xfebf) return true // fe80::/10
  return false
}

// Pure: does one resolved address fall in a disallowed range.
export function isDisallowedResolvedAddress(address) {
  const octets = ipv4Octets(address)
  if (octets) return isPrivateIpv4(octets)
  return isPrivateIpv6(address)
}

// I/O edge (DNS only): reject if the hostname fails to resolve, or if ANY
// resolved address is private/loopback/link-local — a multi-record answer
// with one public and one internal address is still a rebind risk, so any
// disallowed record fails the whole hostname.
//
// Step 2 (plan 2026-07-18): `allowPrivate` skips the private-address rejection
// for the default-permissive operator lane (corporate split-horizon DNS
// resolves the operator's own public docs host to an RFC1918 address — the
// BCIN-8194 #363 failure). It still fails CLOSED on DNS-unresolved — a host
// that does not resolve is refused whether or not private addresses are
// tolerated. Passing `allowPrivate:false` is the pre-Step-2 behavior.
export async function validateResolvedAddress(hostname, lookup, { allowPrivate = false } = {}) {
  let records
  try {
    records = await lookup(hostname)
  } catch {
    return { ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' }
  }
  const list = Array.isArray(records) ? records : [records]
  if (list.length === 0) return { ok: false, code: 'CAPABILITY_FETCH_DNS_UNRESOLVED' }
  if (allowPrivate) return { ok: true }
  const disallowed = list.some((r) => isDisallowedResolvedAddress(typeof r === 'string' ? r : r.address))
  if (disallowed) return { ok: false, code: 'CAPABILITY_FETCH_PRIVATE_ADDRESS' }
  return { ok: true }
}
