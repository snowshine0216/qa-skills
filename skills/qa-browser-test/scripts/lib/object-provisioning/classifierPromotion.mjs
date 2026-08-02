// I/O boundary: promote the qa-dep-classifier subagent's staged output into
// the canonical objects_to_create/ store (Task 8 of run-dir-sharding, ADR
// 0027 decision 4). The subagent writes ONE flat JSON file to a staging
// path this module owns (classifierStagingOutputPath) — never to
// objects_to_create/ directly. promoteClassifierOutput parses and validates
// those staging bytes (JSON shape, size policy) OUTSIDE any lock, then
// delegates the actual mutation to repository installObjectsManifest — the
// ONLY thing allowed to touch objects_to_create/, always under
// withCommitLock (see plan-shared-context.md Global Constraints: "Use the
// existing unit commit lock for object mutations. Do not add an
// inventory-style second global lock."). A parse failure, a size-ceiling
// violation, or a conflicting pre-existing aggregate all leave the staging
// file exactly as written for diagnosis — only a verified successful
// promotion deletes it.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { installObjectsManifest, readObjectsManifest } from './objectsRepository.mjs'
import { canonicalObjectsDirectory } from './objectsRecovery.mjs'
import { partitionObjectsAggregate, assembleObjectsAggregate } from './objectsLayout.mjs'
import { DEFAULT_OBJECTS_POLICY } from './objectsPolicy.mjs'
import { appendEvent } from '../unit-commit/eventsLogger.mjs'
import { objectsError } from './objectsErrors.mjs'
import { objectArtifactPaths } from './objectArtifactPaths.mjs'
import { recordObservedOutputs } from '../trace/observedIo.mjs'
import { applyInventoryReuse, reconcileInventoryReuseManifest } from './inventoryReuseDecision.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const STAGING_DIRNAME = '.staging'
const STAGING_SUBDIR = 'objects-to-create'
const STAGING_FILENAME = 'classifier-output.json'

// plan-shared-context.md Global Constraints, "Object policy": "warn at 128
// KiB aggregate classifier output and fail at 256 KiB" — measured on the
// same canonical-lean-JSON UTF-8 bytes every other size ceiling in this
// store is measured on (objectsPolicy.mjs), never the raw staging bytes.
const CLASSIFIER_WARN_BYTES = 128 * 1024
const CLASSIFIER_CEILING_BYTES = 256 * 1024

/**
 * Pure: the one flat JSON file the qa-dep-classifier subagent writes its raw
 * output to — `<runDir>/.staging/objects-to-create/classifier-output.json`.
 * Shared by depClassifierBuilder.mjs (which tells the agent to write here)
 * and the pipeline's dependency_classification resume check (which looks
 * for it before promoting).
 */
export function classifierStagingOutputPath(runDir) {
  return join(runDir, STAGING_DIRNAME, STAGING_SUBDIR, STAGING_FILENAME)
}

/** Stable raw-output archive used by the trace after staging is cleaned up. */
export function classifierArchivedOutputPath(runDir) {
  return join(runDir, 'context', 'dependency_classifier_output.json')
}

// Pure: normalize `aggregate` through the same partition/assemble round trip
// the store itself applies on every write, so a byte comparison against a
// freshly-read canonical directory sees the same normal form on both sides —
// a real agent-authored aggregate commonly omits a key the store always
// materializes back in (e.g. iteration_fixture_bindings).
function normalizeForComparison(aggregate) {
  return assembleObjectsAggregate(partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY))
}

// I/O: BCIN-8194 Phase 3a Step 1 (plans/2026-07-27-bcin-8194-phase3a-stale-fixture-reconcile.md)
// — the plan revision objects_to_create was derived from, so a later step
// can compare it against the frozen v3 manifest's plan_sha256. Reuses
// verifyPlanDigest's exact hash pattern (executionContractV3.mjs):
// createHash('sha256').update(planBytes ?? '').digest('hex'), including its
// same "absent plan file hashes as empty" fallback — never a separate hash
// dialect for the same provenance concept.
async function resolveSourcePlanSha256(runDir) {
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  return createHash('sha256').update(planBytes ?? '').digest('hex')
}

function parseStagingJson(raw, runDir, stagingPath) {
  try {
    return JSON.parse(raw)
  } catch {
    throw objectsError(
      'CLASSIFIER_OUTPUT_MALFORMED',
      `classifier staging output at ${stagingPath} is not valid JSON`,
      { runDir, stagingPath },
    )
  }
}

function enforceSizePolicy(aggregate, runDir, stagingPath) {
  const bytes = Buffer.byteLength(canonicalLeanJson(aggregate), 'utf8')
  if (bytes >= CLASSIFIER_CEILING_BYTES) {
    throw objectsError(
      'CLASSIFIER_OUTPUT_TOO_LARGE',
      `classifier staging output at ${stagingPath} is ${bytes} canonical bytes, at or above the ${CLASSIFIER_CEILING_BYTES}-byte hard ceiling`,
      { runDir, stagingPath, bytes, ceilingBytes: CLASSIFIER_CEILING_BYTES },
    )
  }
  return bytes
}

async function inventoryAwareAggregate(runDir, parsedAggregate) {
  const manifestPath = join(runDir, 'context', 'inventory_reuse_manifest.json')
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : null
  const reconciled = reconcileInventoryReuseManifest(parsedAggregate, manifest)
  if (reconciled) await writeJsonAtomic(manifestPath, reconciled)
  return applyInventoryReuse(parsedAggregate, reconciled)
}

async function recordSizeWarning(runDir, stagingPath, bytes) {
  if (bytes < CLASSIFIER_WARN_BYTES) return
  await appendEvent(runDir, {
    kind: 'classifier_output_size_warning', stage: 'dependency_classification', attempt: 1,
    id: stagingPath, bytes, warn_bytes: CLASSIFIER_WARN_BYTES,
    ceiling_bytes: CLASSIFIER_CEILING_BYTES, timestamp: new Date().toISOString(),
  })
}

/**
 * I/O: promote one staged classifier output file into the canonical
 * objects_to_create/ store.
 *
 * 1. Reads and parses the staging bytes — malformed JSON throws
 *    CLASSIFIER_OUTPUT_MALFORMED and leaves the file in place.
 * 2. Measures the aggregate's canonical byte size — at/above 256 KiB throws
 *    CLASSIFIER_OUTPUT_TOO_LARGE (leaves the file in place, never installs);
 *    at/above 128 KiB appends a `classifier_output_size_warning` event and
 *    proceeds.
 * 2.5. Stamps `source_plan_sha256` (sha256 of `context/qa_plan_input.md`,
 *    verifyPlanDigest's exact hash pattern) onto a NEW aggregate object via
 *    spread — BCIN-8194 Phase 3a Step 1. Rides through objectsLayout.mjs
 *    untouched as opaque top-level metadata; a later step compares it
 *    against the frozen v3 manifest's plan_sha256 to gate staleness.
 * 3. Calls repository `installObjectsManifest(runDir, stampedAggregate, {
 *    expectedFormat: 'missing' })` — the only call in this module that ever
 *    touches `objects_to_create/`, always under its own withCommitLock. A
 *    conflicting pre-existing aggregate (or a pre-existing legacy monolith)
 *    throws OBJECTS_ALREADY_EXISTS and leaves the staging file in place.
 * 4. Re-reads the canonical store fresh from disk and deep-compares it
 *    (canonical lean bytes) against the staged aggregate, normalized the
 *    same way the store itself normalizes on write — never trusts
 *    installObjectsManifest's in-memory return value alone.
 * 5. Only on a verified match does it delete the staging file.
 *
 * @returns {Promise<{ aggregate: object, canonicalDirectory: string }>}
 */
export async function promoteClassifierOutput(runDir, stagingPath, { attempt = null } = {}) {
  const raw = await readFile(stagingPath, 'utf8')
  const parsedAggregate = parseStagingJson(raw, runDir, stagingPath)
  const aggregate = await inventoryAwareAggregate(runDir, parsedAggregate)
  const bytes = enforceSizePolicy(aggregate, runDir, stagingPath)
  await recordSizeWarning(runDir, stagingPath, bytes)

  // BCIN-8194 Phase 3a Step 1: stamp plan provenance onto a NEW object (never
  // mutate the parsed `aggregate` in place) so the installed store and the
  // "expected" normalized comparison below both see the same stamped shape.
  const sourcePlanSha256 = await resolveSourcePlanSha256(runDir)
  const stampedAggregate = { ...aggregate, source_plan_sha256: sourcePlanSha256 }

  await installObjectsManifest(runDir, stampedAggregate, { expectedFormat: 'missing' })

  const installed = await readObjectsManifest(runDir)
  const expected = normalizeForComparison(stampedAggregate)
  if (canonicalLeanJson(installed) !== canonicalLeanJson(expected)) {
    throw objectsError(
      'CLASSIFIER_PROMOTION_VERIFICATION_FAILED',
      `canonical objects store at ${runDir} does not match the staged classifier output after promotion`,
      { runDir, stagingPath },
    )
  }

  const archivePath = classifierArchivedOutputPath(runDir)
  await mkdir(dirname(archivePath), { recursive: true })
  await writeFile(archivePath, raw, 'utf8')
  await rm(stagingPath, { force: true })
  const canonicalDirectory = canonicalObjectsDirectory(runDir)
  const canonicalManifest = JSON.parse(await readFile(join(canonicalDirectory, 'manifest.json'), 'utf8'))
  const artifactPaths = objectArtifactPaths(canonicalDirectory, canonicalManifest)
  if (attempt !== null) {
    await recordObservedOutputs(runDir, {
      stage: 'dependency_classification',
      attempt,
      paths: [...artifactPaths, archivePath],
    })
  }
  return {
    aggregate: installed,
    canonicalDirectory,
    artifactPaths,
  }
}
