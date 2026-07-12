// Pure phase-6 validators (spec §3–§4, ADR 0012/0013/0015). Deterministic, never
// by similarity. validateVocabulary enforces (token, mode) tuple membership against
// the spine's platform_matrix menu. validateSpineCoverage proves every spine value
// row + declared interaction maps to a scenario or a justified disposition.

export function validateVocabulary(scenarios, platformMatrix, dimensions) {
  const byToken = new Map((platformMatrix || []).map((e) => [e.token, new Set(e.modes || [])]))
  const byDimension = new Map((dimensions || []).map((d) => [d.id, new Set(d.values || [])]))
  const failures = []
  for (const scen of scenarios || []) {
    for (const { surface, mode } of scen.matrix || []) {
      const modes = byToken.get(surface)
      if (!modes) failures.push(`off-menu Surface coordinate: ${surface}/${mode} (token not in platform_matrix)`)
      else if (!modes.has(mode)) failures.push(`illegal mode: ${surface}/${mode} (mode not in token's modes)`)
    }
    for (const { dimension, values } of scen.iterates || []) {
      const menu = byDimension.get(dimension)
      if (!menu) { failures.push(`off-menu Iterates dimension: ${dimension} (dimension-id not in spine dimensions)`); continue }
      for (const v of values || []) {
        if (!menu.has(v)) failures.push(`off-menu Iterates value: ${dimension} = ${v} (value not in dimension's spine values)`)
      }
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

// Pure: does a live scenario prove the spine value? Enumerated — the value is a
// verbatim substring of the title or any step action/expected (deterministic, ADR
// 0012, never similarity). Iterated — an `iterates` entry names the same dimension
// and includes the value exactly.
function scenarioProvesValue(scen, dimensionId, value) {
  const haystacks = [scen.title || '', ...(scen.steps || []).flatMap((s) => [s.action || '', s.expected || ''])]
  if (haystacks.some((h) => h.includes(value))) return true
  return (scen.iterates || []).some((e) => e.dimension === dimensionId && (e.values || []).includes(value))
}

export function validateSpineCoverage(spine, scenarios, ledgerMappingTable) {
  const mapping = ledgerMappingTable || {}
  const spineObj = spine || {}
  const scens = scenarios || []
  const disposed = disposedIds(spineObj)
  const appliesToBlob = scens.flatMap((s) => (s.matrix || []).map((m) => `${m.surface}/${m.mode}`)).join(' ')
  // Group by title (not a single winner) — two scenarios can share an exact title
  // (no hard block elsewhere), and per-value proof must not depend on which one a
  // last-write-wins Map happened to keep.
  const byTitle = scens.reduce((map, s) => map.set(s.title, [...(map.get(s.title) || []), s]), new Map())
  const failures = [...unjustifiedDispositionFailures(spineObj)]

  // Dimension-value rows require PER-VALUE proof (ADR 0018): a bare mapping entry no
  // longer counts — the mapped scenario must enumerate or iterate the value.
  for (const d of spineObj.dimensions || []) {
    for (const v of d.values || []) {
      const id = `${d.id}:${v}`
      if (disposed.has(id)) continue
      if (appliesToBlob.includes(id)) continue // platform-dimension row named verbatim in an Applies to line
      const title = mapping[id]
      const candidates = title ? byTitle.get(title) || [] : []
      if (candidates.some((s) => scenarioProvesValue(s, d.id, v))) continue
      if (candidates.length > 0) {
        failures.push(`spine row not proven: ${id} (mapped to scenario "${title}" but that scenario neither names nor iterates value ${v})`)
      } else {
        failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
      }
    }
  }

  // Interaction rows have no per-value semantics — mapping presence ⇒ covered (unchanged).
  for (const it of spineObj.interactions || []) {
    const id = it.id
    if (mapping[id]) continue
    if (disposed.has(id)) continue
    if (appliesToBlob.includes(id)) continue
    failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
  }

  return { ok: failures.length === 0, failures }
}
