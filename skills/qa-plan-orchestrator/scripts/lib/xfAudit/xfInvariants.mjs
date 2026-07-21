// Pure module: invariant oracle helpers for the QPO Phase-4.5 / 5b pipeline.
// Emits APPLIED-only invariants.json with stable inv_id minted from article frontmatter.
// No global state, no direct I/O except in the explicit I/O wrappers at the bottom.

import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

/**
 * Mint a stable inv_id for a given (patternId, invariantIndex) pair.
 * Uses sha1(patternId + ':' + invariantIndex) — stable across runs because
 * it is derived from article frontmatter, never from per-run auditor text.
 *
 * @param {string} patternId
 * @param {number} invariantIndex
 * @returns {string} 40-char hex sha1
 */
export function mintInvId(patternId, invariantIndex) {
  return createHash('sha1').update(`${patternId}:${invariantIndex}`).digest('hex')
}

/**
 * Build the invariants.json payload (APPLIED-only).
 *
 * Filters auditJson.verdicts to APPLIED only; for each, finds the reservoir
 * entry by pattern_id; emits one record per acceptance_invariant in the
 * RESERVOIR entry (not the auditor's filled text). APPLIED verdicts with no
 * matching reservoir entry or zero acceptance_invariants contribute nothing.
 *
 * @param {{ auditJson: object, reservoir: object[] }} args
 * @returns {{ schema_version: 1, feature_key: string, invariants: object[] }}
 */
export function buildInvariantsJson({ auditJson, reservoir }) {
  const reservoirByPatternId = new Map(
    (reservoir || []).map(entry => [entry.pattern_id, entry])
  )

  const appliedVerdicts = (auditJson?.verdicts || []).filter(v => v.verdict === 'APPLIED')

  const invariants = appliedVerdicts.flatMap(verdict => {
    const entry = reservoirByPatternId.get(verdict.pattern_id)
    if (!entry) return []
    const acceptanceInvariants = Array.isArray(entry.acceptance_invariants)
      ? entry.acceptance_invariants
      : []
    if (acceptanceInvariants.length === 0) return []

    return acceptanceInvariants.map((invariantText, i) => ({
      inv_id: mintInvId(verdict.pattern_id, i),
      pattern_id: verdict.pattern_id,
      invariant_index: i,
      invariant_text: String(invariantText),
      operation_class: Array.isArray(entry.operation_class) ? [...entry.operation_class] : [],
      priority_hint: entry.priority_hint || 'P2',
      source_slug: entry.slug || '',
    }))
  })

  return {
    schema_version: 1,
    feature_key: auditJson?.feature_key || '',
    invariants,
  }
}

/**
 * Prune invariants whose pattern_id is in overriddenPatternIds.
 * Pure function — returns a new object, does not mutate the input.
 *
 * @param {{ schema_version: number, feature_key: string, invariants: object[] }} invariantsJson
 * @param {string[]} overriddenPatternIds
 * @returns {{ schema_version: number, feature_key: string, invariants: object[] }}
 */
export function pruneInvariantsByPattern(invariantsJson, overriddenPatternIds) {
  const pruneSet = new Set(overriddenPatternIds || [])
  return {
    ...invariantsJson,
    invariants: (invariantsJson?.invariants || []).filter(
      inv => !pruneSet.has(inv.pattern_id)
    ),
  }
}

/**
 * I/O wrapper: build invariants.json and write it atomically to runDir.
 * Returns the built object.
 *
 * @param {string} runDir
 * @param {{ auditJson: object, reservoir: object[] }} args
 * @returns {Promise<object>} the written invariants JSON
 */
export async function emitInvariantsJson(runDir, { auditJson, reservoir }) {
  const built = buildInvariantsJson({ auditJson, reservoir })
  await writeJsonAtomic(join(runDir, 'invariants.json'), built)
  return built
}
