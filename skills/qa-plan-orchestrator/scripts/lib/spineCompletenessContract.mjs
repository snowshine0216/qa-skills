// Item 002 (ADR 0020): the PURE v2 spine-completeness contract — taxonomy-axis
// completeness, mechanically-derived source accounting, and the
// required-capability-consumption gate (validateRequiredCapabilityConsumption).
// Every function here is pure (no I/O, no mutation); the orchestrator edge
// (runPhase2_5.mjs / spineResolverInputs.mjs) reads files and passes data in.
// validateSpineShape (runPhase2_5.mjs) delegates its v2 checks here.
//
// Round-2 review (Minor 4, same staleness class as validateSpineV2's own
// header): this line used to name "the parity-evidence gate" as a member of
// this contract. Task 6 retired that diagnostic (SPINE_PARITY_EVIDENCE_MISSING
// / evaluateParityGate); the surviving gate is the strictly broader
// required-consumption one, which is computed unconditionally rather than
// v2-only.
import { TAXONOMY_AXES } from './coverageSpine.mjs'
import { deriveSiblingSourceAccounting } from './sibling/provenance.mjs'
import { normalizeValue } from './spineValueNormalizers.mjs'

export const TAXONOMY_DISPOSITION_VALUES = ['covered', 'not-applicable', 'deferred']
export const CONTRACT_SOURCES = ['capability_matrix', 'sibling_plans', 'taxonomy_backstop']
export const SOURCE_ACCOUNTING_OUTCOMES = ['used', 'empty', 'unreachable', 'not-applicable']
export const SPINE_CONTRACT_VERSION = 2

// Re-exported for the existing consumers that import it from here.
export { normalizeValue }

// Pure (ADR 0025 §3): "required means consumed" — gates on the DECIDED
// capability_applicability, never on feature_type. A parity port and an
// enhancement marked `required` are held to the same bar; `empty`/`unreachable`
// cannot finalize.
export function validateRequiredCapabilityConsumption({ decisionContext, accounting }) {
  if (decisionContext?.decision?.capability_applicability !== 'required') return null
  const entry = (Array.isArray(accounting) ? accounting : []).find((e) => e.source === 'capability_matrix')
  if (entry?.outcome === 'used') return null
  return {
    code: 'CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED',
    message:
      `capability_applicability=required (feature_type ${decisionContext?.decision?.feature_type ?? 'null'}) but the capability_matrix ` +
      `source_accounting outcome is "${entry?.outcome ?? 'missing'}"${entry?.reason ? ` — ${entry.reason}` : ''}. ` +
      'A required decision must prove at least one contextually consumed capability pair.',
  }
}

// Pure: heading<->axis-id join normalizer — normalizeValue + strip a single
// trailing plural "s" so "Data types" joins TAXONOMY_AXES id "data-type".
function normalizeHeading(s) {
  return normalizeValue(s).replace(/s$/, '')
}

// Pure: split a taxonomy value cell on comma / slash / parens so
// "Library (Report / Document)" yields discrete "library", "report", "document"
// tokens (RD-Q2: platform-leg is covered by platform_matrix token segments).
function splitTaxonomyValues(cell) {
  return String(cell ?? '').split(/[,()/]+/).map(normalizeValue).filter(Boolean)
}

// Pure: parse the "## Axes and their MicroStrategy values" markdown table into
// { <axis-id>: [normalized values...] } for every axis id. Each axis MUST join
// exactly one row by normalized heading — 0 or >1 -> throw (RD-Q3 fail-loud: an
// incompatible heading rename fails the run instead of silently under-covering).
export function parseTaxonomyAxisValues(referenceText, axes = TAXONOMY_AXES) {
  const rows = String(referenceText ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) => l.split('|').map((c) => c.trim()).filter(Boolean))
    .filter((cells) => cells.length >= 2)
  return Object.fromEntries(axes.map((axis) => [axis, resolveAxisValues(axis, rows)]))
}

function resolveAxisValues(axis, rows) {
  const matches = rows.filter((r) => normalizeHeading(r[0]) === normalizeHeading(axis))
  if (matches.length !== 1) {
    throw new Error(
      `TAXONOMY_AXIS_UNRESOLVED: axis "${axis}" matched ${matches.length} rows in ` +
      `interrogation-taxonomy.md (expected exactly 1) — a heading rename must keep the normalized-heading join intact`,
    )
  }
  return splitTaxonomyValues(matches[0][1])
}

// Pure: the DIMENSION value pool — normalized union of every
// dimensions[].values entry. Used for every axis (RD-Q2, corrected by
// ship-blocked fix round 1 P0-B: this pool no longer includes platform_matrix
// token segments — see buildPlatformLegPool below).
export function buildValuePool(spine) {
  const dims = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  const dimValues = dims.flatMap((d) => (Array.isArray(d?.values) ? d.values : []))
  return new Set(dimValues.map(normalizeValue).filter(Boolean))
}

// Pure (RD-Q2, corrected by ship-blocked fix round 1 P0-B): the platform-leg-
// ONLY value pool — normalized "-"-split segments of platform_matrix[].token.
// Platform legs live in platform_matrix (not dimensions), so these segments
// cover the `platform-leg` axis exclusively; they must never leak into any
// other axis's coverage (a bare {token:'Library-Metric'} must not vacuously
// credit `object-type`, whose real values include normalized "metric").
export function buildPlatformLegPool(spine) {
  const matrix = Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : []
  const tokenSegments = matrix.flatMap((e) => String(e?.token ?? '').split('-'))
  return new Set(tokenSegments.map(normalizeValue).filter(Boolean))
}

// Pure: per-axis mechanical coverage — an axis is covered when its taxonomy value
// set intersects the spine value pool (both already normalized). The
// platform-leg pool is folded in ONLY for the `platform-leg` axis (P0-B); every
// other axis is covered by dimension values alone. Returns { <axis>: boolean }
// for every axis present in taxonomyAxisValues.
export function computeAxisCoverage(spine, taxonomyAxisValues) {
  const dimPool = buildValuePool(spine)
  const platformPool = buildPlatformLegPool(spine)
  const axisValues = taxonomyAxisValues || {}
  return Object.fromEntries(
    Object.keys(axisValues).map((axis) => {
      const pool = axis === 'platform-leg' ? new Set([...dimPool, ...platformPool]) : dimPool
      return [axis, (axisValues[axis] || []).some((v) => pool.has(v))]
    }),
  )
}

// Pure: build all three source_accounting entries from data the orchestrator
// already holds (RD-Q1: no agent authoring). Evidence pointers are repo-root-
// relative POSIX strings, relativized by the caller (RD-Q8).
export function deriveSourceAccounting({ sibling, capability, taxonomy }) {
  return [
    deriveCapabilityAccounting(capability),
    deriveSiblingAccounting(sibling),
    deriveTaxonomyAccounting(taxonomy),
  ]
}

// Ship-blocked fix round 1, P1-D: ENOENT (legitimately nothing to fetch yet)
// and a real read/parse error (evidence LOST — EACCES, EISDIR, corrupted
// JSON) previously collapsed to the SAME `not-applicable` outcome via the
// null manifest check below. `manifestError` (set only for the non-ENOENT
// case — see readJsonWithDiagnosis in spineResolverInputs.mjs) is checked
// FIRST so a genuine failure is recorded as `unreachable` with the error as
// its reason, distinct from the expected-absent case.
//
// Wave F2 (spec §8, plan Task 17): the manifest-outcome-mapping branch below
// is replaced by a delegate into provenance.deriveSiblingSourceAccounting,
// which is CONSUMPTION-based rather than manifest-outcome-based — `used` is
// now impossible without at least one surviving coverage_spine.json row
// citing a valid selected sibling artifact (acceptance criterion 9;
// supersedes the old RD-Q9 count-based guard, which is now a strict special
// case of this stronger rule). `consumedArtifactIds` comes from the caller's
// validateSiblingProvenance() call over the finalized spine's tokens.
function deriveSiblingAccounting({ manifest, manifestPath, manifestError, consumedArtifactIds }) {
  if (manifestError) {
    return { source: 'sibling_plans', outcome: 'unreachable', evidence: manifestPath, reason: manifestError }
  }
  return deriveSiblingSourceAccounting({ manifest, consumedArtifactIds, manifestPath })
}

// Gap 4: `used` is now driven by CONSUMED PAIRS from validateCapabilityProvenance,
// not by stanza-id overlap. Bare id matching credited the article for a dimension
// that never consulted it (`object-type` is both a taxonomy axis and a stanza id),
// which vacuously satisfied the parity-evidence gate.
function deriveCapabilityAccounting({ slug, resolvedPath, expectedPath, consumed, gatedReason }) {
  if (!slug) {
    return {
      source: 'capability_matrix',
      outcome: 'not-applicable',
      evidence: expectedPath,
      // Gap 2: when the lane is gated off by the DECIDED applicability (or by an
      // association-reference mismatch), say so explicitly — "unmapped" and
      // "deliberately not required" are different facts.
      reason: gatedReason || 'no capability_matrix slug (unmapped feature — no legacy capability article associated)',
    }
  }
  if (!resolvedPath) {
    return { source: 'capability_matrix', outcome: 'unreachable', evidence: expectedPath, reason: `capability_matrix slug "${slug}" present but no article resolved at ${expectedPath}` }
  }
  const rows = Array.isArray(consumed) ? consumed : []
  if (rows.length > 0) {
    return { source: 'capability_matrix', outcome: 'used', evidence: resolvedPath, consumed: rows }
  }
  return {
    source: 'capability_matrix',
    outcome: 'empty',
    evidence: resolvedPath,
    reason: `capability-matrix article resolved but no spine dimension proved consumption (valid capability:${slug}#<stanza-id> token + matching id + value subset)`,
  }
}

function deriveTaxonomyAccounting({ readable, path, reason }) {
  if (readable) return { source: 'taxonomy_backstop', outcome: 'used', evidence: path }
  return { source: 'taxonomy_backstop', outcome: 'unreachable', evidence: path, reason: reason || 'interrogation-taxonomy.md unreadable' }
}

// Pure (spec §8, plan Task 17): unknown/rejected/failed/stale-generation
// sibling provenance tokens must FAIL Phase 2.5 validation, never be silently
// accepted. `context.siblingProvenanceErrors` is the caller's
// validateSiblingProvenance({ tokens, manifest }).errors, computed once
// against the SAME finalized spine content this validates (runPhase2_5.mjs) —
// this function stays pure by only formatting what it is handed.
//
// I3 (adversarial review): these are the ONLY v2 errors that must never be
// degraded to a warning, on ANY re-entry path (spec §8 states the fail rule
// unconditionally, with no refine-re-entry carve-out). Kept as its own named
// bucket (`hardErrors` below) rather than folded anonymously into the general
// v2Errors array, so runPhase2_5.mjs's enforceSpineValidation can single it
// out and refuse to degrade it even when degradeV2 is true.
function siblingProvenanceErrors(context) {
  return (context.siblingProvenanceErrors || []).map((e) =>
    `SPINE_SIBLING_PROVENANCE_INVALID: token "${e.token}"${e.artifact_id ? ` (artifact ${e.artifact_id})` : ''} is ${e.reason} against the current sibling manifest`
  )
}

// Pure: the v2 completeness/source checks (criteria 1-8). Returns
// { errors, warnings, hardErrors }; validateSpineShape folds `errors`/
// `warnings` into the v1 result and forwards `hardErrors` separately. Only
// invoked for spines whose spine_contract_version >= 2. `hardErrors` (I3) is
// the sibling-provenance subset of `errors` — taxonomy/source_accounting
// errors remain the softer, degradable-on-refine bucket.
//
// Round-2 review (Minor 4): this header previously said "completeness/source/
// PARITY checks (criteria 1-9)" and referred to a "parity-staleness" error
// bucket. Task 6 retired the parity diagnostic (decision (b), below), so
// criterion 9 and the parity leg no longer exist here — corrected rather than
// left stale. `warnings` is consequently a PERMANENTLY EMPTY array today: it is
// retained for return-shape stability (validateSpineShape spreads it
// unconditionally, and callers iterate it), not because anything still fills
// it. A future v2 warning source would populate it here.
export function validateSpineV2(spine, context = {}) {
  const hardErrors = siblingProvenanceErrors(context)
  const errors = [...taxonomyErrors(spine, context), ...sourceAccountingErrors(spine), ...hardErrors]
  // Task 6 (2026-07-17 capability-evidence-acquisition plan, decision (b)):
  // the SPINE_PARITY_EVIDENCE_MISSING diagnostic (formerly emitted here via
  // evaluateParityGate) is RETIRED, not promoted — it fired on the exact same
  // condition validateRequiredCapabilityConsumption already gates on
  // (spineCompletenessContract.mjs's own `requiredConsumption` export), and
  // now that gate blocks on every leg (runPhase2_5.mjs / refine.mjs), keeping
  // both meant two gates that could disagree about the same fact. See git
  // history for the retired evaluateParityGate function.
  const warnings = []
  return { errors, warnings, hardErrors }
}

function taxonomyErrors(spine, context) {
  const rows = spine.taxonomy_dispositions
  if (rows !== undefined && !Array.isArray(rows)) return ['taxonomy_dispositions must be an array']
  const dispRows = Array.isArray(rows) ? rows : []
  const errors = dispRows.flatMap((row) => taxonomyRowErrors(row, spine))
  const coverage = computeAxisCoverage(spine, context.taxonomyAxisValues)
  const disposedAxes = new Set(
    dispRows.filter((r) => r && r.disposition && r.disposition !== 'covered' && r.reason).map((r) => r.axis),
  )
  for (const axis of TAXONOMY_AXES) {
    if (coverage[axis] || disposedAxes.has(axis)) continue
    errors.push(`taxonomy axis "${axis}" is neither mechanically covered nor disposed (add a covering dimension value or a taxonomy_dispositions row)`)
  }
  return errors
}

function taxonomyRowErrors(row, spine) {
  if (!row || typeof row !== 'object') return ['taxonomy_dispositions row is not an object']
  const errors = []
  const label = row.axis ?? '(no axis)'
  if (!TAXONOMY_DISPOSITION_VALUES.includes(row.disposition)) {
    errors.push(`taxonomy_dispositions row "${label}" has invalid disposition "${row.disposition}" (allowed: ${TAXONOMY_DISPOSITION_VALUES.join('|')})`)
    return errors
  }
  if (row.disposition === 'covered') {
    const dimIds = new Set((Array.isArray(spine.dimensions) ? spine.dimensions : []).map((d) => d?.id).filter(Boolean))
    if (!(Array.isArray(row.dimensions) ? row.dimensions : []).some((id) => dimIds.has(id))) {
      errors.push(`taxonomy_dispositions row "${label}" is disposition:covered but names no existing spine dimension id`)
    }
  } else if (!row.reason) {
    errors.push(`taxonomy_dispositions row "${label}" (disposition ${row.disposition}) is missing a reason`)
  }
  return errors
}

function sourceAccountingErrors(spine) {
  const sa = spine.source_accounting
  if (!Array.isArray(sa)) return ['source_accounting must be an array (required at spine_contract_version >= 2)']
  const errors = []
  const sources = sa.map((e) => e && e.source)
  for (const src of CONTRACT_SOURCES) {
    const n = sources.filter((s) => s === src).length
    if (n === 0) errors.push(`source_accounting is missing the "${src}" entry`)
    else if (n > 1) errors.push(`source_accounting has ${n} duplicate "${src}" entries (exactly one required)`)
  }
  for (const src of sources) {
    if (!CONTRACT_SOURCES.includes(src)) errors.push(`source_accounting has an unexpected source "${src}" (allowed: ${CONTRACT_SOURCES.join('|')})`)
  }
  return errors.concat(sa.flatMap(sourceEntryErrors))
}

function sourceEntryErrors(entry) {
  if (!entry || typeof entry !== 'object') return ['source_accounting entry is not an object']
  const errors = []
  if (!SOURCE_ACCOUNTING_OUTCOMES.includes(entry.outcome)) {
    errors.push(`source_accounting "${entry.source}" has invalid outcome "${entry.outcome}" (allowed: ${SOURCE_ACCOUNTING_OUTCOMES.join('|')})`)
  }
  if (!entry.evidence) errors.push(`source_accounting "${entry.source}" is missing an evidence pointer`)
  if (['empty', 'unreachable', 'not-applicable'].includes(entry.outcome) && !entry.reason) {
    errors.push(`source_accounting "${entry.source}" (outcome ${entry.outcome}) is missing a reason`)
  }
  return errors
}

// Pure (ship-blocked fix round 1, P0-C; round 2, Finding 2): `spine_contract_version`
// and `source_accounting` are orchestrator-owned (RD-Q1/OQ-1) — the resolver is
// contractually FORBIDDEN from authoring them, so a --refine re-resolution's
// fresh output must never be trusted to carry them; both are STRIPPED from the
// fresh spine here. The v2 STAMP is carried forward from the stale spine (a v2
// plan must never silently revert to pre-002). `source_accounting` is NOT
// carried forward (round 2, F2): the stale block describes evidence as it stood
// at authoring time and goes stale/lying the moment evidence drifts — the
// refine caller re-derives it from CURRENT inputs and attaches it itself.
// `taxonomy_dispositions` is carried forward ONLY when the fresh output omits
// the field — a fresh re-resolution legitimately UPDATING dispositions (e.g. a
// previously `deferred` axis is now genuinely covered) must not be clobbered
// back. Round 2, Finding 5: an EMPTY-ARRAY fresh value against a non-empty
// stale set counts as omitted too — `taxonomy_dispositions: []` carries zero
// information, but clobbering the stale rows with it fails the v2 completeness
// check on every non-mechanically-covered axis, going perpetually stale.
export function carryForwardOrchestratorOwnedFields(freshSpine, staleSpine) {
  const stale = staleSpine || {}
  const fresh = freshSpine || {}
  const { spine_contract_version: _droppedSCV, source_accounting: _droppedSA, ...freshRest } = fresh
  return {
    ...freshRest,
    ...(stale.spine_contract_version !== undefined ? { spine_contract_version: stale.spine_contract_version } : {}),
    ...(freshOmitsDispositions(freshRest, stale) ? { taxonomy_dispositions: stale.taxonomy_dispositions } : {}),
  }
}

function freshOmitsDispositions(fresh, stale) {
  if (stale.taxonomy_dispositions === undefined) return false
  const freshDisp = fresh.taxonomy_dispositions
  if (freshDisp === undefined) return true
  return Array.isArray(freshDisp) && freshDisp.length === 0
    && Array.isArray(stale.taxonomy_dispositions) && stale.taxonomy_dispositions.length > 0
}
