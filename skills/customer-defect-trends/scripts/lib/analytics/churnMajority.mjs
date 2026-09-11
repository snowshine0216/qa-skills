const isCapturedLoc = (loc) => Number.isFinite(loc)

export function featureLoc(prs) {
  const locs = (Array.isArray(prs) ? prs : [])
    .map((pr) => pr?.loc)
    .filter(isCapturedLoc)
  if (locs.length === 0) return null
  return locs.reduce((sum, loc) => sum + loc, 0)
}

export function churnFeaturesFromSidecar(sidecar) {
  return (Array.isArray(sidecar?.features) ? sidecar.features : []).map((row) => ({
    key: row.key,
    loc: featureLoc(row.prs),
  }))
}

export function measureMajorityChurn(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  const capturedRows = list.filter((row) => isCapturedLoc(row?.loc))
  const captured = capturedRows.length
  const n = list.length
  return {
    captured,
    n,
    majority: n > 0 && captured / n > 0.5,
    loc: capturedRows.reduce((sum, row) => sum + row.loc, 0),
  }
}
