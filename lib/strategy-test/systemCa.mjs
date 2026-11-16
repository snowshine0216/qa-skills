// lib/strategy-test/systemCa.mjs
// Lab Library hosts are signed by a corporate CA that lives in the OS trust
// store. curl trusts it; Node's bundled list does not, so fetch fails with
// SELF_SIGNED_CERT_IN_CHAIN. Add the system store to Node's default list.
// Needs Node 22.19+/24.5+; older runtimes keep the bundled list.

export function trustSystemCertificates(tlsLike) {
  if (typeof tlsLike.getCACertificates !== 'function') return false
  if (typeof tlsLike.setDefaultCACertificates !== 'function') return false
  try {
    const merged = [...new Set([
      ...tlsLike.getCACertificates('default'),
      ...tlsLike.getCACertificates('system'),
    ])]
    tlsLike.setDefaultCACertificates(merged)
    return true
  } catch {
    return false
  }
}
