// skills/qa-browser-test/scripts/lib/pipeline/initSeedIngestion.mjs
// Stage 1 seed ingestion, extracted from initStage.mjs's runInit: validate the supplied
// --objects-to-create file, then copy and normalize it into the run dir.
//
// Runs AFTER initSeedLock.mjs's enforceSeedLock, which owns the resume path entirely.
// By the time this is reached a present lock file means "same seed, already ingested",
// and sidecar recovery has already happened in the guard — so there is nothing left to
// do and the task is returned unchanged.
import { readFile, cp } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { normalizeSeed } from '../object-provisioning/seedNormalizer.mjs'
import { assertSeedShape, isMatrixSeed } from './initSeedValidation.mjs'
import { seedLockPath, seedNormalizedPath } from './initSeedLock.mjs'

// Parse and validate the seed. Kept separate from the write half so nothing touches the
// run dir until the seed is known good: the lock file is what makes a run's seed
// permanent, so writing it before validation would make a bad seed unretryable.
async function readValidatedSeed(sourcePath) {
  let raw
  try {
    raw = JSON.parse(await readFile(sourcePath, 'utf8'))
  } catch (err) {
    throw new Error(`Stage 1: seed file failed to parse as JSON (${sourcePath}): ${err.message}`)
  }
  assertSeedShape(raw)
  // F9: for sub-object-v1 manifests, validate structure early in Stage 1 so the error is
  // surfaced with a clear "Stage 1 validation" message rather than a raw internal throw
  // from parseMatrix deep inside objectMatrixDispatch.mjs.
  if (isMatrixSeed(raw)) {
    const { parseMatrix: validateMatrixSeed } = await import('../test-plan/subObjectV1.mjs')
    try {
      validateMatrixSeed(raw)
    } catch (err) {
      throw new Error(`Stage 1: sub-object-v1 seed validation failed: ${err.message}`)
    }
  }
  return raw
}

// Pure: the debug-log payload describing an ingested seed. Every count defaults to 0
// rather than undefined, so one schema's absent collections read as empty instead of
// disappearing from the entry.
export function seedDebugFields(sourcePath, normalized) {
  return {
    seed_source: sourcePath,
    schema: normalized.schema_version || 'legacy',
    strategy_objects_count: (normalized.strategy_objects || []).length,
    standalone_files_count: (normalized.standalone_files || []).length,
    objects_count: (normalized.objects || []).length,
    chapters_count: (normalized.chapters || []).length,
    typed_index: normalized.typed_index,
    warnings: normalized.warnings || [],
  }
}

// Ingest the seed and return the task recording it. Returns `task` UNCHANGED — by
// identity — when no seed was supplied or one is already locked, so the caller carries
// a single task value through either path. Never mutates the task it is given.
export async function ingestSeed(opts, task) {
  if (!opts.objectsToCreate) return task
  if (existsSync(seedLockPath(opts.runDir))) return task

  const raw = await readValidatedSeed(opts.objectsToCreate)
  // Normalize first — if normalization throws, we haven't written the lock
  // file yet, so a retry will re-validate and re-normalize cleanly.
  const normalized = normalizeSeed(raw, task.run_id || 'UNKNOWN')
  await cp(opts.objectsToCreate, seedLockPath(opts.runDir))
  await writeJson(seedNormalizedPath(opts.runDir), normalized)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:seed', seedDebugFields(opts.objectsToCreate, normalized)))
  return {
    ...task,
    inputs: { ...(task.inputs || {}), objects_to_create_seed: 'objects_to_create.seed.json' },
  }
}
