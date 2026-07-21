// Fetch-root/manifest-path preparation, per-run attempt-id sequence, and the
// final atomic manifest write — split out of capabilityFetchRunner.mjs (Batch
// 2 decomposition) so runCapabilityFetch stays a pure composition of its
// three adapters plus this receipt-construction plumbing.
//
// Manifest `artifact` paths recorded by the adapters are relative to
// `fetchRoot`, not `runDir` — capabilityDraftPersist.mjs's
// `validateCapabilityDraft` only receives `fetchRoot`, so for it to
// independently resolve and contain-check an artifact path without trusting
// a caller-supplied absolute path, the encoding has to be self-sufficient
// from `fetchRoot` alone.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const MANIFEST_SCHEMA_VERSION = 1

// I/O edge: derives this run's fetchRoot/manifestPath from runDir + featureId
// and ensures fetchRoot exists (recursive, so a repeat call is a no-op).
export async function prepareFetchPaths(runDir, featureId) {
  const fetchRoot = join(runDir, 'context', `capability_fetch_${featureId}`)
  const manifestPath = join(runDir, 'context', `capability_fetch_manifest_${featureId}.json`)
  await mkdir(fetchRoot, { recursive: true })
  return { fetchRoot, manifestPath }
}

// Pure factory: a fresh, independent `att-N` counter per call — never a
// shared/module-level counter, so concurrent or repeated fetch runs never
// collide or leak state into one another.
export function makeAttemptIdSequence() {
  let attemptCounter = 0
  return () => {
    attemptCounter += 1
    return `att-${attemptCounter}`
  }
}

// I/O edge: the whole generation's manifest, written atomically with
// owner:"orchestrator" — the receipt that every downstream consumer
// (capabilityDraftPersist.mjs, ensureCapabilityEvidence.mjs) reads as the
// orchestrator's own attestation of what it fetched.
export async function writeCapabilityFetchManifest({ manifestPath, reference, attempts }) {
  const manifest = {
    schema_version: MANIFEST_SCHEMA_VERSION,
    owner: 'orchestrator',
    reference,
    attempts,
  }
  await writeJsonAtomic(manifestPath, manifest)
  return manifest
}
