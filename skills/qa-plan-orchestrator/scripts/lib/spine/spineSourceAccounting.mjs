// Item 002 (ADR 0020): the source-accounting leg of the v2 spine contract —
// split out of spineCompletenessContract.mjs (which remains the composition
// root, delegating sourceAccountingErrors into validateSpineV2 and
// re-exporting deriveSourceAccounting for finalizeSpineContract.mjs /
// spineResolverInputs.mjs). Every function here is pure (no I/O, no
// mutation).
import { deriveSiblingSourceAccounting } from '../sibling/provenance.mjs'

export const CONTRACT_SOURCES = ['capability_matrix', 'sibling_plans', 'taxonomy_backstop']
export const SOURCE_ACCOUNTING_OUTCOMES = ['used', 'empty', 'unreachable', 'not-applicable']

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

// Pure: source_accounting array-shape errors (criterion 6) — exactly one
// entry per CONTRACT_SOURCES, no unexpected sources, and every entry has a
// valid outcome/evidence/reason. Called from spineCompletenessContract.mjs's
// validateSpineV2.
export function sourceAccountingErrors(spine) {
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
