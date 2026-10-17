import { proveProjectionCoverage } from '../spineEvidence/spineProjectionPlanProof.mjs'
// Pure phase-6 validators (spec §3–§4, ADR 0012/0013/0015). Deterministic, never
// by similarity. validateVocabulary enforces (token, mode) tuple membership against
// the spine's platform_matrix menu. validateSpineCoverage proves every spine value
// row + declared interaction maps to a scenario or a justified disposition.
import { isSpineValueEntry, malformedSpineValueMessage, spineValueString } from './spineValueNormalizers.mjs'
import { implementationTokenSpineValueFailures } from './spineValueProductLanguage.mjs'

function spineValues(dimension) {
  return (Array.isArray(dimension.values) ? dimension.values : []).map(spineValueString)
}

export function validateVocabulary(scenarios, platformMatrix, dimensions) {
  const byToken = new Map((platformMatrix || []).map((e) => [e.token, new Set(e.modes || [])]))
  // dimensions[].values[] entries are bare strings (legacy) OR value-metadata
  // objects (coverageSpine.mjs) — unwrap via spineValueString so a plain-string
  // Iterates value matches a rich-object menu (else Set.has(string) against a
  // Set of objects can never hit).
  const byDimension = new Map((dimensions || []).map((d) => [d.id, new Set(spineValues(d))]))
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
export function scenarioProvesValue(scen, dimensionId, value) {
  const haystacks = [scen.title || '', ...(scen.steps || []).flatMap((s) => [s.action || '', s.expected || ''])]
  if (haystacks.some((h) => h.includes(value))) return true
  return (scen.iterates || []).some((e) => e.dimension === dimensionId && (e.values || []).includes(value))
}

// Item 005 (fourth live defect, BCIN-8337): in EXHAUSTIVE mode the ledger's Scenario
// Mapping Table is authored in phase 3, BEFORE phase 4a births the per-value scenarios —
// so `<dim>:<value>` rows carry the phase-3 seed placeholder (title === id,
// toLedgerCandidate in runPhase.mjs) that resolves to no live scenario, and
// validateSpineCoverage fails "no scenario mapping" even though the draft carries exact
// `Iterates:` proof. Pure: returns a NEW mapping with `<dim>:<value> -> <scenario title>`
// entries mechanically derived from the draft's own scenarios. Derivation mirrors the
// enumerated-proof rule but STRICTER — the first scenario (document order) whose
// `iterates` names the (dimension, value) pair, else the first whose TITLE contains the
// value verbatim; never step text — so every derived entry is guaranteed to pass
// scenarioProvesValue. Precedence: a ledger entry that resolves to at least one LIVE
// scenario title is kept untouched (even when it doesn't prove the value — that must
// surface as "mapped but not proven", never be silently patched); only ABSENT ids and
// DANGLING entries (title matches no live scenario — the stale-ledger-title indirection
// exhaustive mode invalidates) are filled. Interaction rows are untouched (mapping-
// presence semantics, no per-value proof to derive). validateSpineCoverage itself stays
// unchanged — deriving the mapping from the same draft the validator proves against does
// not weaken the per-value proof, it removes the stale-title indirection only.
export function augmentSpineMappingFromDraft(spine, scenarios, ledgerMappingTable) {
  const mapping = ledgerMappingTable || {}
  const scens = scenarios || []
  const liveTitles = new Set(scens.map((s) => s.title))
  const derived = {}
  for (const d of (spine || {}).dimensions || []) {
    for (const v of spineValues(d)) {
      const id = `${d.id}:${v}`
      const existing = mapping[id]
      if (existing !== undefined && liveTitles.has(existing)) continue   // live ledger entry wins
      const byIterates = scens.find((s) => (s.iterates || []).some((e) => e.dimension === d.id && (e.values || []).includes(v)))
      // Title derivation is a substring test, and `scenarioProvesValue` re-checks
      // the title with the SAME rule — so a title-derived row is its own witness.
      // For a degenerate value that is vacuous: `''.includes` matches every
      // title, so an empty value would mark itself covered by whichever scenario
      // happened to be first. Only an EXPLICIT `iterates` declaration (above) can
      // carry such a value; coincidence must not.
      const derivableFromTitle = String(v ?? '').trim().length > 0
      const prover = byIterates || (derivableFromTitle ? scens.find((s) => (s.title || '').includes(v)) : undefined)
      if (prover) derived[id] = prover.title
    }
  }
  return { ...mapping, ...derived }
}

// Item 005 (seventh live defect, BCIN-8337): the primary platform surface is proven by every
// scenario's `Applies to:` line (parsed into scenario.matrix), never by an explicit `Iterates:`
// and never named in a title/step — so a platform-leg dimension VALUE equal to a surface a
// scenario Applies-to IS covered. The prior Applies-to fast-path matched the full `<dim>:<value>`
// id against the `surface/mode` blob, which never matches, so the primary surface was falsely
// flagged uncovered once the draft was clean enough not to mis-parse a bare Applies-to line as a
// title. Exact token match (not substring) so a value that is only a substring of a surface token
// is not covered by it. Scoped to the platform-leg dimension only (ship-review finding) — without
// scoping, an unrelated dimension whose value coincidentally equals a surface token string would
// be falsely treated as covered with no actual proof.
const PLATFORM_DIMENSION_ID = 'platform-leg'

// Dimension-value rows require PER-VALUE proof (ADR 0018): a bare mapping entry no
// longer counts — the mapped scenario must enumerate or iterate the value.
function dimensionValueFailures({ spineObj, mapping, disposed, surfaceTokens, byTitle }) {
  const failures = []
  for (const d of spineObj.dimensions || []) {
    const rawValues = Array.isArray(d.values) ? d.values : []
    for (const [index, raw] of rawValues.entries()) {
      if (!isSpineValueEntry(raw)) {
        failures.push(`malformed spine value: ${malformedSpineValueMessage(d.id, index)}`)
        continue
      }
      const v = spineValueString(raw)
      const id = `${d.id}:${v}`
      if (disposed.has(id)) continue
      if (d.id === PLATFORM_DIMENSION_ID && surfaceTokens.has(v)) continue // platform-leg value = a surface a scenario Applies-to (exact token, dimension-scoped)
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
  return failures
}

// Interaction rows have no per-value semantics — mapping presence ⇒ covered (unchanged).
function interactionFailures({ spineObj, mapping, disposed, appliesToBlob }) {
  const failures = []
  for (const it of spineObj.interactions || []) {
    const id = it.id
    if (mapping[id]) continue
    if (disposed.has(id)) continue
    if (appliesToBlob.includes(id)) continue
    failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
  }
  return failures
}

export function validateSpineCoverage(spine, scenarios, ledgerMappingTable, { projection, technicalPlan } = {}) {
  if (projection && projection.mode !== 'legacy') return proveProjectionCoverage({ projection, scenarios, mapping: ledgerMappingTable, technicalPlan })
  const mapping = ledgerMappingTable || {}
  const spineObj = spine || {}
  const scens = scenarios || []
  const disposed = disposedIds(spineObj)
  const appliesToBlob = scens.flatMap((s) => (s.matrix || []).map((m) => `${m.surface}/${m.mode}`)).join(' ')
  const surfaceTokens = new Set(scens.flatMap((s) => (s.matrix || []).map((m) => m.surface)))
  // Group by title (not a single winner) — two scenarios can share an exact title
  // (no hard block elsewhere), and per-value proof must not depend on which one a
  // last-write-wins Map happened to keep.
  const byTitle = scens.reduce((map, s) => map.set(s.title, [...(map.get(s.title) || []), s]), new Map())

  const failures = [
    ...Object.entries(mapping).flatMap(([id, title]) => typeof title === 'string' ? [] : [`invalid legacy spine mapping title: ${id}`]),
    ...unjustifiedDispositionFailures(spineObj),
    ...dimensionValueFailures({ spineObj, mapping, disposed, surfaceTokens, byTitle }),
    ...interactionFailures({ spineObj, mapping, disposed, appliesToBlob }),
    ...implementationTokenSpineValueFailures(spineObj),
  ]

  return { ok: failures.length === 0, failures }
}
