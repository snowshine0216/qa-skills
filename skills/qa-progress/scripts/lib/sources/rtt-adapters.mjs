// RTT eligible inventory is supplied until the remote selector is qualified.
// Live reads stay unconfigured so a complete denominator cannot be claimed.
export function packageRttRead(sourcePackage) {
  const section = sourcePackage?.rtt
  if (!section || !Array.isArray(section.members)) {
    return async () => ({ status: 'failed', members: [], qualified: false, error: { code: 'INVALID_RTT_PACKAGE' } })
  }
  return async () => ({ status: 'complete', members: section.members.map(member => ({ ...member })),
    qualified: section.qualified === true, query: section.query, parameterVersion: section.parameterVersion })
}

export function liveRttRead() {
  return async () => ({ status: 'unavailable', members: [], qualified: false,
    error: { status: null, code: 'SOURCE_UNCONFIGURED' } })
}
