// Post-fetch verification + grounding classification + reporting for the
// live-production-path canary, split out of canary-capability-fetch.mjs
// (Batch 2 decomposition). Local file reads only — no network.
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { GROUNDING_TOOLS, isPathInside } from './capabilityDraftPersistHelpers.mjs'

// I/O edge (local file reads only, no network): the production-receipt-
// validator hash check, applied to every `ok` attempt in a fetch manifest —
// see capabilityDraftPersist.mjs's per-token hash check for the precedent.
// Resolves each attempt's `artifact` path relative to `fetchRoot`, refuses
// anything that would escape `fetchRoot`, re-hashes the actual on-disk
// bytes, and compares against the manifest's own recorded `artifact_sha256`.
export async function verifyManifestArtifactHashes(manifest, fetchRoot) {
  const results = []
  for (const attempt of manifest.attempts || []) {
    if (attempt.status !== 'ok' || !attempt.artifact) continue

    const resolvedPath = resolve(fetchRoot, attempt.artifact)
    if (!isPathInside(fetchRoot, resolvedPath)) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_ESCAPES_FETCH_ROOT' })
      continue
    }

    let bytes
    try {
      bytes = await readFile(resolvedPath)
    } catch (error) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_MISSING', message: error.message })
      continue
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (sha256 !== attempt.artifact_sha256) {
      results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: false, code: 'CANARY_ARTIFACT_HASH_MISMATCH' })
      continue
    }
    results.push({ attemptId: attempt.attempt_id, tool: attempt.tool, ok: true })
  }
  return results
}

// Pure: >=1 hash-verified attempt whose tool is a grounding tool. Tavily
// discovery is excluded on purpose — GROUNDING_TOOLS (shared with
// ensureCapabilityEvidence.mjs's own prompt-eligibility filter) never
// includes 'tavily', so a Tavily-only manifest can never satisfy this even
// though its excerpt artifact hash-verifies cleanly above.
function hasGroundedArtifact(hashResults) {
  return hashResults.some((r) => r.ok && GROUNDING_TOOLS.has(r.tool))
}

// Step 3 (plan 2026-07-18): a Confluence multi-hit now resolves to a
// hash-verified `confluence-summary` grounding artifact, not only a single-hit
// `confluence-export` — both count as "Confluence produced usable evidence".
function hasSuccessfulConfluenceEvidence(hashResults) {
  return hashResults.some((r) => r.ok && (r.tool === 'confluence-export' || r.tool === 'confluence-summary'))
}

// I/O edge: hash-verifies the manifest and prints + returns the canary's
// terminal verdict — CANARY_FULL (0), CANARY_PARTIAL (0, confluence
// unavailable), or a diagnostic failure (1). This is the whole
// post-fetch decision runCanaryCapabilityFetch composes around its
// runCapabilityFetch call.
export async function reportCanaryOutcome(manifest, fetchRoot) {
  const hashResults = await verifyManifestArtifactHashes(manifest, fetchRoot)
  const failedHashes = hashResults.filter((r) => !r.ok)
  if (failedHashes.length > 0) {
    for (const f of failedHashes) {
      console.error(`CANARY_HASH_VERIFICATION_FAILED: attempt ${f.attemptId} (${f.tool}) — ${f.code}${f.message ? `: ${f.message}` : ''}`)
    }
    return 1
  }

  if (!hasGroundedArtifact(hashResults)) {
    console.error('CANARY_NO_GROUNDED_ARTIFACT: no hash-verified confluence-export or http-fetch attempt succeeded')
    return 1
  }

  if (hasSuccessfulConfluenceEvidence(hashResults)) {
    console.log('CANARY_FULL')
    return 0
  }

  console.log('CANARY_PARTIAL: confluence unavailable')
  return 0
}
