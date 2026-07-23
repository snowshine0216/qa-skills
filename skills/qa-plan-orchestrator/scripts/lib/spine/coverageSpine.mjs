// Pure: coverage-spine schema helpers (ADR 0013, CONTEXT.md "Coverage spine").
// Product-agnostic AXES live here; the product-specific VALUES live in
// references/interrogation-taxonomy.md. Expansion is per-value + declared
// interaction — never pairwise, never a cross-product. dimensions[].values[]
// entries are bare strings (legacy) OR value-metadata objects (Task 4B —
// role/equivalence fields per valueEquivalence.mjs); rows are always keyed by
// the value STRING, with role metadata carried additively when present.
import { spineValueString } from './spineValueNormalizers.mjs'

export const TAXONOMY_AXES = [
  'data-type', 'object-type', 'structure-permutation', 'render-mode',
  'settings-persistence', 'platform-leg',
]

export function expandSpineToLedgerRows(spine) {
  const dims = (spine && spine.dimensions) || []
  const interactions = (spine && spine.interactions) || []
  const valueRows = dims.flatMap((d) => (d.values || []).map((v) => ({
    id: `${d.id}:${spineValueString(v)}`, kind: 'value', source: d.source || 'unknown', status: d.status || 'unconfirmed',
    ...(v && typeof v === 'object' && v.role !== undefined ? { role: v.role } : {}),
    ...(v && typeof v === 'object' && v.equivalence_status !== undefined ? { equivalence_status: v.equivalence_status } : {}),
  })))
  const interactionRows = interactions.map((it) => ({
    id: it.id, kind: 'interaction', source: it.source || 'unknown', status: it.status || 'confirmed',
  }))
  return [...valueRows, ...interactionRows]
}

export function countSpineDimensionValues(spine) {
  return ((spine && spine.dimensions) || []).reduce((n, d) => n + ((d.values || []).length), 0)
}

// Pure: fold spine rows into the phase-3 coverage-ledger candidate list. The
// spine-coverage validator later proves each of these maps to ≥1 scenario.
export function seedLedgerFromSpine(spine, ledgerRows) {
  const spineRows = expandSpineToLedgerRows(spine).map((r) => ({ ...r, origin: 'spine' }))
  return [...(ledgerRows || []), ...spineRows]
}

// CALLING CONTRACT (ADR 0015 / spec §3 "merges operator_overrides forward on
// every regen"): `overrides` MUST be the caller's fully-accumulated
// operator_overrides set — this function does NOT read spine.operator_overrides,
// so passing only an incremental delta silently drops earlier ADD/REJECT
// decisions. Phase 2.5 (Task 4.5) owns the accumulation.
export function mergeOperatorOverrides(spine, overrides) {
  const added = (overrides && overrides.added) || []
  const excludedTokens = new Set(((overrides && overrides.excluded) || []).map((e) => e.token))
  const addedTokens = new Set(added.map((a) => a.token))
  const baseMenu = (spine.platform_matrix || []).filter((e) => !excludedTokens.has(e.token))
  const menu = [...baseMenu, ...added.filter((a) => !baseMenu.some((e) => e.token === a.token))]
  const excluded = ((overrides && overrides.excluded) || []).filter((e) => !addedTokens.has(e.token))
  return { ...spine, platform_matrix: menu, operator_overrides: { added, excluded } }
}
