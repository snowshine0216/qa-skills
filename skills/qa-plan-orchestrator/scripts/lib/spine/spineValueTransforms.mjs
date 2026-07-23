// Mechanical spine value transforms — sanitization + per-axis dimension
// expansion. Split out of spineResolverInputs.mjs (which remains the
// composition root, re-exporting these for finalizeSpineContract.mjs and
// the spineResolverInputs.mjs facade's existing consumers).
import { sanitizeSpineValue, perAxisDimensionId } from './spineValueNormalizers.mjs'

// Pure: apply sanitizeSpineValue across dimensions[].values[] (string entries
// only) AND dimensions[].id, immutably. The "Iterates: <dimension-id> =
// <value>; ..." grammar makes a ";" in the ID exactly as corrupting as one in
// a value (Fix round 2, Finding 2). Non-object dimensions and non-array
// values are returned untouched.
export function applySpineValueSanitizer(spine) {
  if (!spine || !Array.isArray(spine.dimensions)) return spine
  return {
    ...spine,
    dimensions: spine.dimensions.map((dim) => {
      if (!dim || typeof dim !== 'object') return dim
      return {
        ...dim,
        ...(typeof dim.id === 'string' ? { id: sanitizeSpineValue(dim.id) } : {}),
        ...(Array.isArray(dim.values)
          ? { values: dim.values.map(sanitizeValueEntry) }
          : {}),
      }
    }),
  }
}

// Pure (Task 4B): one values[] entry — legacy strings are sanitized directly;
// value-metadata objects get their `value` string sanitized in place (other
// metadata untouched); anything else passes through unchanged.
function sanitizeValueEntry(v) {
  if (typeof v === 'string') return sanitizeSpineValue(v)
  if (v && typeof v === 'object' && typeof v.value === 'string') return { ...v, value: sanitizeSpineValue(v.value) }
  return v
}

// Pure (Fix round 1, Finding 4 + round 2, Finding 2): sanitize
// platform_matrix[].token AND platform_matrix[].modes[] the same way dimension
// values are sanitized — the "Applies to:" grammar is `<token>/<mode>; …`, so
// a ";" in EITHER the token or a mode corrupts the grammar's OWN item
// separator (same bug class ADR 0018 closes for dimension values). Must run
// AFTER mergeOperatorOverrides at both call sites (runPhase2_5.mjs,
// refine.mjs) so operator-override-added entries — which bypass the resolver's
// own emission and applySpineValueSanitizer entirely — are covered too.
export function sanitizePlatformMatrixTokens(spine) {
  if (!spine || !Array.isArray(spine.platform_matrix)) return spine
  return {
    ...spine,
    platform_matrix: spine.platform_matrix.map((entry) => {
      if (!entry || typeof entry !== 'object') return entry
      return {
        ...entry,
        ...(typeof entry.token === 'string' ? { token: sanitizeSpineValue(entry.token) } : {}),
        ...(Array.isArray(entry.modes)
          ? { modes: entry.modes.map((m) => (typeof m === 'string' ? sanitizeSpineValue(m) : m)) }
          : {}),
      }
    }),
  }
}

// Pure (Fix round 4, Finding 1 / G3): MECHANICAL per-axis dimension-id
// expansion. The live resolver run emitted a single `metric-data-type`
// dimension with axes:null despite the article's `axes: rows|columns` field
// and the agent-contract language — G3 says per-axis ids are "expanded
// mechanically by the resolver from the capability-matrix article's axes
// field", so the orchestrator now does it deterministically: every spine
// dimension whose id matches a stanza with >1 axes is replaced by one
// dimension per axis (id `<id>-<axis>`, same values/source/rationale, `axes`
// recording its single axis). Already-per-axis ids, single-axis stanzas, and
// non-article dimensions pass through unchanged — the pass is idempotent.
// Generated ids go through sanitizeSpineValue (";"-safety).
export function expandPerAxisDimensions(spine, stanzas) {
  if (!spine || !Array.isArray(spine.dimensions)) return spine
  const multiAxis = new Map(
    (Array.isArray(stanzas) ? stanzas : [])
      .filter((s) => s && Array.isArray(s.axes) && s.axes.length > 1)
      .map((s) => [s.id, s.axes]),
  )
  if (multiAxis.size === 0) return spine
  const perAxisIds = new Set(
    [...multiAxis].flatMap(([id, axes]) => axes.map((axis) => perAxisDimensionId(id, axis))),
  )
  return {
    ...spine,
    dimensions: spine.dimensions.flatMap((dim) => {
      if (!dim || typeof dim.id !== 'string' || perAxisIds.has(dim.id)) return [dim]
      const axes = multiAxis.get(dim.id)
      if (!axes) return [dim]
      return axes.map((axis) => ({ ...dim, id: perAxisDimensionId(dim.id, axis), axes: axis }))
    }),
  }
}
