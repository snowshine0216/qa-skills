// skills/qa-browser-test/scripts/lib/pipeline/initSeedLock.mjs
// The Stage 1 seed lock, extracted from initStage.mjs's runInit.
//
// ORDERING IS THE POINT. runInit calls this BEFORE its
// `stages.init.status === 'completed'` short-circuit, so it runs on every resume of an
// already-completed init too, and both halves below depend on that. Moving the
// short-circuit above the call reads like a tidy-up and silently accepts a swapped
// --objects-to-create file while leaving a corrupt sidecar in place.
// test/pipeline/initStageOrdering.test.mjs is what enforces it.
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { normalizeSeed } from '../object-provisioning/seedNormalizer.mjs'

// The two run-dir artifacts the seed owns: the verbatim copy that IS the lock, and the
// deterministic normalized sidecar Stage 2 reads. Note the `.seed.` infix — the bare
// objects_to_create.json is a different (flagged legacy) artifact, and the infix is
// what keeps the two apart at every site that names either one.
export const seedLockPath = (runDir) => join(runDir, 'objects_to_create.seed.json')
export const seedNormalizedPath = (runDir) => join(runDir, 'objects_to_create.seed.normalized.json')

// Whether the normalized sidecar is present AND parseable. existsSync alone would call
// a half-written file present, which is the shape that stranded resumes: Stage 2 reads
// this file and has nothing to fall back on.
async function sidecarIsUsable(path) {
  if (!existsSync(path)) return false
  try { JSON.parse(await readFile(path, 'utf8')); return true } catch { return false }
}

// Reject a --objects-to-create that disagrees with the one already locked for this run,
// then repair the normalized sidecar if it went missing or corrupt. A no-op when no
// seed was supplied or none is locked yet — taking the FIRST lock is ingestion's job.
//
// The lock comparison runs before the sidecar repair so a rejected call leaves the run
// dir exactly as it found it.
export async function enforceSeedLock(opts, runId) {
  if (!opts.objectsToCreate) return
  const lockPath = seedLockPath(opts.runDir)
  if (!existsSync(lockPath)) return

  const incoming = await readFile(opts.objectsToCreate, 'utf8')
  const existing = await readFile(lockPath, 'utf8')
  if (incoming !== existing) {
    throw new Error(
      `Stage 1: seed already locked for this run (${lockPath}). ` +
      `Re-passing --objects-to-create with a different file is not supported. Start a fresh run instead.`
    )
  }

  const sidecarPath = seedNormalizedPath(opts.runDir)
  if (await sidecarIsUsable(sidecarPath)) return
  await writeJson(sidecarPath, normalizeSeed(JSON.parse(existing), runId || 'UNKNOWN'))
}
