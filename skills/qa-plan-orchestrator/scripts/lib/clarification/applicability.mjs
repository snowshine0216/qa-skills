import { SPINE_EXCLUDED_STATUSES } from './schema.mjs'
import { canonicalJson } from './identity.mjs'

function menuPlatformCoordinates(spine) {
  const out = []
  for (const entry of spine?.platform_matrix || []) {
    for (const mode of entry.modes || []) {
      out.push({ kind: 'platform', token: entry.token, mode })
    }
  }
  return out
}

function coordinateFromDispositionRow(row) {
  if (row?.kind === 'platform' && row.token && row.mode) {
    return { kind: 'platform', token: row.token, mode: row.mode }
  }
  if (row?.token && row?.mode) return { kind: 'platform', token: row.token, mode: row.mode }
  return null
}

function excludedCoordinates(spine) {
  const rows = []
  for (const status of SPINE_EXCLUDED_STATUSES) {
    for (const row of spine?.[status] || []) {
      const coord = coordinateFromDispositionRow(row)
      if (coord) rows.push(coord)
    }
  }
  for (const row of spine?.dispositions || []) {
    if (!SPINE_EXCLUDED_STATUSES.includes(row.status)) continue
    const coord = coordinateFromDispositionRow(row)
    if (coord) rows.push(coord)
  }
  return rows
}

function evidencedPlatformCoordinates(proposals) {
  return (proposals || [])
    .flatMap((proposal) => proposal.coverage_coordinates || [])
    .filter((entry) => entry?.kind === 'platform')
    .map((entry) => ({ kind: 'platform', token: entry.token, mode: entry.mode }))
}

export function silentInMenuCoordinates(spine, keptProposals) {
  const excluded = new Set(excludedCoordinates(spine).map(canonicalJson))
  const evidenced = new Set(evidencedPlatformCoordinates(keptProposals).map(canonicalJson))
  return menuPlatformCoordinates(spine).filter((coord) => {
    const key = canonicalJson(coord)
    return !excluded.has(key) && !evidenced.has(key)
  })
}
