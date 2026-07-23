// I/O boundary: Tasks 9 + 18 — orchestrates the run-artifact migration CLI
// verb (`migrate-run-artifacts <runDir>`, wired in run.sh) and owns the
// combined evidence file `archive/run-artifact-migration.json`. Task 9 wired
// the objects sub-migrator (migrateObjectsArtifact.mjs); Task 18 adds the
// progress sub-migrator (migrateProgressArtifact.mjs) into the SAME
// `artifacts` map — see plan-shared-context.md's on-disk contract and
// docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md decision 8.
//
// Evidence merge is atomic and additive: one call only ever ADDS or REPLACES
// its own artifact's entry (e.g. `artifacts.objects`) — it never deletes or
// rewrites any OTHER artifact's already-recorded entry (e.g. a pre-existing
// `artifacts.progress` written by a prior run of the future progress
// migrator). The merge runs under its own, SEPARATE withCommitLock
// acquisition — never nested inside migrateObjectsArtifact's own lock, which
// has already been acquired and released by the time this runs (sequential
// composition, not nesting; see migrateObjectsArtifact.mjs's module header
// for why nesting withCommitLock must be avoided).
//
// A sub-migrator that throws (a genuine refusal — unequal coexistence, a
// malformed source, a conflicting pre-existing archive) aborts BEFORE any
// evidence write: no partial/failed result is ever recorded, and whatever
// evidence already existed on disk (including another artifact's entry)
// stays exactly as it was.

import { readFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { migrateObjectsArtifact } from './migrateObjectsArtifact.mjs'
import { migrateProgressArtifact } from './migrateProgressArtifact.mjs'

const LAYOUT_VERSION = 1
const EVIDENCE_RELATIVE_PATH = join('archive', 'run-artifact-migration.json')

const evidencePathOf = (runDir) => join(runDir, EVIDENCE_RELATIVE_PATH)

// I/O: the existing evidence file's `artifacts` map, or an empty one when no
// evidence file exists yet. A pre-existing file that fails to parse is a
// real fault (corrupted evidence) and must propagate, never be silently
// discarded and overwritten.
async function readExistingArtifacts(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
  const parsed = JSON.parse(raw)
  return parsed && typeof parsed === 'object' && parsed.artifacts && typeof parsed.artifacts === 'object'
    ? parsed.artifacts
    : {}
}

// I/O: read-modify-write the combined evidence file under its own commit-
// lock acquisition. Only `key` is replaced in the `artifacts` map; every
// other artifact entry already on disk is carried through byte-for-byte.
// Written as canonicalLeanJson (lean, one trailing LF) — evidence is a
// repository-owned artifact, not agent staging output.
async function mergeEvidence(runDir, key, result) {
  return withCommitLock(runDir, async () => {
    const path = evidencePathOf(runDir)
    const existingArtifacts = await readExistingArtifacts(path)
    const merged = { layout_version: LAYOUT_VERSION, artifacts: { ...existingArtifacts, [key]: result } }
    await writeFileAtomic(path, canonicalLeanJson(merged))
    return merged
  })
}

/**
 * I/O: orchestrate every independent, idempotent run-artifact sub-migration
 * for `runDir` and atomically merge each verified result into the combined
 * evidence file. Objects first, then progress — each result is merged
 * IMMEDIATELY after its own sub-migration verifies, so a later progress
 * refusal exits with the objects half already committed AND recorded
 * (rerunning reports objects `already_migrated` and repeats only the
 * progress refusal). A refusal aborts before its own evidence write; it
 * never truncates the other artifact's already-verified entry.
 * @returns {Promise<{ layout_version: 1, artifacts: { objects: object, progress: object } }>}
 */
export async function migrateRunArtifacts(runDir) {
  const objectsResult = await migrateObjectsArtifact(runDir)
  await mergeEvidence(runDir, 'objects', objectsResult)
  const progressResult = await migrateProgressArtifact(runDir)
  return mergeEvidence(runDir, 'progress', progressResult)
}

// --- CLI -----------------------------------------------------------------
// The production dispatch target for run.sh's `migrate-run-artifacts <runDir>`
// verb (see run.sh). Prints the merged evidence as JSON and exits non-zero
// on any sub-migrator refusal.

async function main() {
  const runDir = process.argv[2]
  if (!runDir) {
    console.error('Usage: migrateRunArtifacts.mjs <runDir>')
    process.exitCode = 1
    return
  }
  const result = await migrateRunArtifacts(runDir)
  console.log(JSON.stringify(result, null, 2))
}

const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  // Every domain error a sub-migrator throws already bakes its `code` into
  // `.message` (see migrateObjectsArtifact.mjs) — print it as-is.
  main().catch((error) => {
    console.error(`[migrate-run-artifacts] ${error.message}`)
    process.exitCode = 1
  })
}
