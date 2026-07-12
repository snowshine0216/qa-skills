// Pure phase-6 validators (spec §3–§4, ADR 0012/0013/0015). Deterministic, never
// by similarity. validateVocabulary enforces (token, mode) tuple membership against
// the spine's platform_matrix menu. validateSpineCoverage proves every spine value
// row + declared interaction maps to a scenario or a justified disposition.

export function validateVocabulary(scenarios, platformMatrix) {
  const byToken = new Map((platformMatrix || []).map((e) => [e.token, new Set(e.modes || [])]))
  const failures = []
  for (const scen of scenarios || []) {
    for (const { surface, mode } of scen.matrix || []) {
      const modes = byToken.get(surface)
      if (!modes) failures.push(`off-menu Surface coordinate: ${surface}/${mode} (token not in platform_matrix)`)
      else if (!modes.has(mode)) failures.push(`illegal mode: ${surface}/${mode} (mode not in token's modes)`)
    }
  }
  return { ok: failures.length === 0, failures }
}

// spec §4 (also CONTEXT.md "Spine" entry, sidecar disposition enum) is the
// vocabulary authority: dispositions are kebab-case (`out-of-scope`, not
// `out_of_scope`). Exact keys only — no dual acceptance of alternate casings.
export const SPINE_DISPOSITION_KEYS = ['unconfirmed', 'out-of-scope', 'deferred']

// spec §4: a disposition is only valid when JUSTIFIED (non-empty `reason`).
// Mirrors coveragePreservationAudit.mjs's `if (!row.reason) failures.push(...)`
// enforcement — an unreasoned row must not silently count as covered.
function disposedIds(spine) {
  const ids = new Set()
  for (const key of SPINE_DISPOSITION_KEYS) {
    for (const row of spine[key] || []) {
      if (row.reason) ids.add(row.id)
    }
  }
  return ids
}

function unjustifiedDispositionFailures(spine) {
  const failures = []
  for (const key of SPINE_DISPOSITION_KEYS) {
    for (const row of spine[key] || []) {
      if (!row.reason) failures.push(`disposition "${key}" for spine row ${row.id} is missing a justification reason`)
    }
  }
  return failures
}

export function validateSpineCoverage(spine, scenarios, ledgerMappingTable) {
  const mapping = ledgerMappingTable || {}
  const spineObj = spine || {}
  const disposed = disposedIds(spineObj)
  const appliesToBlob = (scenarios || []).flatMap((s) => (s.matrix || []).map((m) => `${m.surface}/${m.mode}`)).join(' ')
  const failures = [...unjustifiedDispositionFailures(spineObj)]
  const rowIds = [
    ...(spine.dimensions || []).flatMap((d) => (d.values || []).map((v) => `${d.id}:${v}`)),
    ...(spine.interactions || []).map((it) => it.id),
  ]
  for (const id of rowIds) {
    if (mapping[id]) continue
    if (disposed.has(id)) continue
    if (appliesToBlob.includes(id)) continue // platform-dimension row named verbatim in an Applies to line
    failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
  }
  return { ok: failures.length === 0, failures }
}
