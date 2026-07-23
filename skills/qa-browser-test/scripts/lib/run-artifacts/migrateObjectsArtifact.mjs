// I/O boundary: Task 9 (Increment 2 close) — idempotent migration of a run's
// legacy objects_to_create.json monolith into the canonical objects_to_create/
// shard directory. See docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md
// decision 8 and plan-shared-context.md's on-disk contract (`archive/*.v1.*`,
// `archive/run-artifact-migration.json`).
//
// Promote-verify-archive ordering: the canonical directory is built (or
// already present) and its assembled aggregate is proven deep-equal to the
// legacy source BEFORE the source monolith's exact bytes are archived. The
// source is only ever removed after that verification succeeds — never
// before, and never on faith in the store's own internal round-trip checks
// alone (those prove shard bytes match their manifest descriptors; this
// module additionally proves the canonical form is a faithful decomposition
// of the ORIGINAL legacy content, per the ADR's own migration requirement).
// A pre-existing conflicting archive is detected BEFORE any canonical
// mutation is attempted (assertArchiveNotConflicting runs ahead of both the
// fresh-migration and coexistence-recovery branches) — a refusal here must
// never leave a half-migrated side effect behind.
//
// Lock design (see plan-shared-context.md Global Constraints — "Use the
// existing unit commit lock for object mutations"): this module holds
// withCommitLock ONCE, for its entire detect-build-verify-archive sequence,
// and drives the STORE'S LOCKED INTERNALS DIRECTLY (recoverObjectsState,
// readObjectsDirectory, writeObjectsStagingSnapshot, promoteObjectsStaging —
// all of which assume an already-held lock and never acquire their own)
// rather than the public installObjectsManifest/updateObjectsManifest
// wrappers, which EACH acquire that same non-reentrant lock themselves. This
// is a deliberate choice over the "install first via the public API, then a
// separate locked phase" alternative the task brief also allows:
// installObjectsManifest's own precondition unconditionally throws
// OBJECTS_ALREADY_EXISTS whenever a legacy monolith is present and the
// canonical directory is not — exactly the primary state this migrator
// exists to act on — so the public API cannot be the install step here.
// Driving the locked internals directly, inside one lock acquisition
// covering install AND archive, also removes any window where a concurrent
// ordinary reader could observe a half-migrated (canonical done, monolith
// not yet archived) state as anything other than the OBJECTS_LAYOUT_AMBIGUOUS
// fail-closed case readObjectsManifest already handles.
//
// This migrator never calls readObjectsManifest (the ordinary fail-closed
// reader): per plan-shared-context.md — "only migration/recovery code may
// compare and resolve" canonical/legacy coexistence — it reads the legacy
// monolith's raw bytes and the canonical directory (readObjectsDirectory)
// directly.

import { readFile, unlink } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { objectsError } from '../object-provisioning/objectsErrors.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { writeObjectsStagingSnapshot, readObjectsDirectory } from '../object-provisioning/objectsStore.mjs'
import { recoverObjectsState, canonicalObjectsDirectory, promoteObjectsStaging } from '../object-provisioning/objectsRecovery.mjs'
import { partitionObjectsAggregate, assembleObjectsAggregate } from '../object-provisioning/objectsLayout.mjs'
import { DEFAULT_OBJECTS_POLICY } from '../object-provisioning/objectsPolicy.mjs'

export const OBJECTS_MIGRATION_MALFORMED_SOURCE = 'OBJECTS_MIGRATION_MALFORMED_SOURCE'
export const OBJECTS_MIGRATION_COEXISTENCE_MISMATCH = 'OBJECTS_MIGRATION_COEXISTENCE_MISMATCH'
export const OBJECTS_MIGRATION_ARCHIVE_CONFLICT = 'OBJECTS_MIGRATION_ARCHIVE_CONFLICT'
export const OBJECTS_MIGRATION_VERIFICATION_FAILED = 'OBJECTS_MIGRATION_VERIFICATION_FAILED'

const LEGACY_FILENAME = 'objects_to_create.json'
const ARCHIVE_RELATIVE_PATH = join('archive', 'objects_to_create.v1.json')

const legacyPathOf = (runDir) => join(runDir, LEGACY_FILENAME)
const archivePathOf = (runDir) => join(runDir, ARCHIVE_RELATIVE_PATH)

// Pure: SHA-256 of raw, un-decoded bytes — the archive/source-fidelity hash.
// Distinct from lib/canonical-json.mjs's sha256Bytes (which hashes a UTF-8
// *string*, always canonical lean JSON in this codebase); this hashes a
// Buffer exactly as read from disk, so text encoding never enters it.
function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

// Pure: same round trip as objectsRepository.mjs's (private) normalizeObjectsAggregate
// — the canonical store always materializes every declared collection key of
// its schema, so a raw legacy aggregate that omits one (e.g.
// iteration_fixture_bindings) must be rounded through partition/assemble
// before a canonical-lean-JSON comparison against an assembled aggregate is
// meaningful.
function normalizeObjectsAggregate(aggregate, policy = DEFAULT_OBJECTS_POLICY) {
  return assembleObjectsAggregate(partitionObjectsAggregate(aggregate, policy))
}

async function readOptionalBuffer(path) {
  try {
    return await readFile(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function parseLegacyAggregate(buffer, legacyPath) {
  let parsed
  try {
    parsed = JSON.parse(buffer.toString('utf8'))
  } catch (error) {
    throw objectsError('OBJECTS_MIGRATION_MALFORMED_SOURCE', `legacy monolith at ${legacyPath} is not valid JSON`, { legacyPath }, { cause: error })
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw objectsError(
      'OBJECTS_MIGRATION_MALFORMED_SOURCE',
      `legacy monolith at ${legacyPath} must be a JSON object, got ${Array.isArray(parsed) ? 'array' : typeof parsed}`,
      { legacyPath },
    )
  }
  return parsed
}

// I/O: refuse BEFORE any canonical mutation is attempted when the fixed
// archive path already holds content that differs from the CURRENT source
// monolith's raw bytes — never silently overwrite archived evidence, and
// never leave a promoted-but-unarchived side effect behind on refusal.
async function assertArchiveNotConflicting(runDir, legacyBuffer, legacyPath) {
  const archivePath = archivePathOf(runDir)
  const existing = await readOptionalBuffer(archivePath)
  if (existing !== null && !existing.equals(legacyBuffer)) {
    throw objectsError(
      'OBJECTS_MIGRATION_ARCHIVE_CONFLICT',
      `${archivePath} already exists with content that differs from the source monolith at ${legacyPath} — refusing to overwrite archived evidence`,
      { runDir, archivePath, legacyPath },
    )
  }
}

// I/O: archive `legacyBuffer`'s EXACT bytes at the fixed archive path (write-
// once via exclusive create, never a plain overwrite), then remove the
// source monolith. Conflicting pre-existing content was already ruled out by
// assertArchiveNotConflicting before this is ever called; the EEXIST branch
// here only covers byte-identical content (idempotent recovery from a crash
// between a prior archive-write and source-removal).
async function archiveAndRemoveSource(runDir, legacyBuffer, legacyPath) {
  const archivePath = archivePathOf(runDir)
  try {
    await writeFileAtomicExclusive(archivePath, legacyBuffer)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readFile(archivePath)
    if (!existing.equals(legacyBuffer)) {
      throw objectsError(
        'OBJECTS_MIGRATION_ARCHIVE_CONFLICT',
        `${archivePath} changed concurrently and now conflicts with the source monolith at ${legacyPath}`,
        { runDir, archivePath, legacyPath },
      )
    }
  }
  await unlink(legacyPath)
}

function absentResult() {
  return { artifact: 'objects', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null }
}

async function migratedResult(runDir, legacyBuffer, legacyPath, canonicalAggregate) {
  await archiveAndRemoveSource(runDir, legacyBuffer, legacyPath)
  return {
    artifact: 'objects',
    status: 'migrated',
    source_sha256: sha256Buffer(legacyBuffer),
    snapshot_sha256: sha256Bytes(canonicalLeanJson(canonicalAggregate)),
    verification: { deep_equal: true },
  }
}

async function alreadyMigratedResult(runDir, canonicalAggregate) {
  const archiveBuffer = await readOptionalBuffer(archivePathOf(runDir))
  const snapshotBytes = canonicalLeanJson(canonicalAggregate)
  return {
    artifact: 'objects',
    status: 'already_migrated',
    source_sha256: archiveBuffer ? sha256Buffer(archiveBuffer) : sha256Bytes(snapshotBytes),
    snapshot_sha256: sha256Bytes(snapshotBytes),
    verification: { deep_equal: true },
  }
}

// I/O: no canonical directory yet — build one from the legacy source via the
// store's own staging + promotion primitives (NOT installObjectsManifest;
// see module header), then prove the assembled result is deep-equal to the
// legacy source before archiving it.
async function performFreshMigration(runDir, legacyBuffer, legacyPath) {
  const legacyAggregate = parseLegacyAggregate(legacyBuffer, legacyPath)
  const staging = await writeObjectsStagingSnapshot(runDir, legacyAggregate)
  await promoteObjectsStaging(runDir, staging)
  const canonicalAggregate = await readObjectsDirectory(canonicalObjectsDirectory(runDir))
  const expected = normalizeObjectsAggregate(legacyAggregate)
  if (canonicalLeanJson(canonicalAggregate) !== canonicalLeanJson(expected)) {
    throw objectsError(
      'OBJECTS_MIGRATION_VERIFICATION_FAILED',
      `canonical assembly at ${runDir} does not deep-equal the legacy source at ${legacyPath} after promotion`,
      { runDir, legacyPath },
    )
  }
  return migratedResult(runDir, legacyBuffer, legacyPath, canonicalAggregate)
}

// I/O: both a legacy monolith and a valid canonical directory already exist.
// Equal content completes the interrupted migration (archive + remove);
// different content is a hard, fail-closed refusal — never guess which form
// is authoritative.
async function resolveCoexistence(runDir, legacyBuffer, legacyPath, canonicalAggregate) {
  const legacyAggregate = parseLegacyAggregate(legacyBuffer, legacyPath)
  const normalizedLegacy = normalizeObjectsAggregate(legacyAggregate)
  if (canonicalLeanJson(canonicalAggregate) !== canonicalLeanJson(normalizedLegacy)) {
    throw objectsError(
      'OBJECTS_MIGRATION_COEXISTENCE_MISMATCH',
      `both a legacy monolith (${legacyPath}) and a canonical objects_to_create/ directory exist under ${runDir}, and their content differs — refusing to guess which is authoritative`,
      { runDir, legacyPath },
    )
  }
  return migratedResult(runDir, legacyBuffer, legacyPath, canonicalAggregate)
}

async function migrateObjectsArtifactLocked(runDir) {
  const legacyPath = legacyPathOf(runDir)
  const recovery = await recoverObjectsState(runDir)
  const legacyBuffer = await readOptionalBuffer(legacyPath)

  if (legacyBuffer === null) {
    if (recovery.status !== 'valid') return absentResult()
    const canonicalAggregate = await readObjectsDirectory(canonicalObjectsDirectory(runDir))
    return alreadyMigratedResult(runDir, canonicalAggregate)
  }

  await assertArchiveNotConflicting(runDir, legacyBuffer, legacyPath)

  if (recovery.status !== 'valid') {
    return performFreshMigration(runDir, legacyBuffer, legacyPath)
  }
  const canonicalAggregate = await readObjectsDirectory(canonicalObjectsDirectory(runDir))
  return resolveCoexistence(runDir, legacyBuffer, legacyPath, canonicalAggregate)
}

/**
 * I/O: idempotently migrate `runDir`'s objects_to_create.json monolith (if
 * any) into the canonical objects_to_create/ shard directory. Never mutates
 * anything outside `runDir`. Runs its entire detect/build/verify/archive
 * sequence under one withCommitLock acquisition — see module header.
 * @returns {Promise<{ artifact: 'objects', status: 'migrated'|'already_migrated'|'absent',
 *   source_sha256: string|null, snapshot_sha256: string|null, verification: object|null }>}
 */
export async function migrateObjectsArtifact(runDir) {
  return withCommitLock(runDir, () => migrateObjectsArtifactLocked(runDir))
}

// --- CLI -----------------------------------------------------------------
// Directly invokable (`node migrateObjectsArtifact.mjs <runDir>`) purely for
// subprocess testability, mirroring showStatus.mjs's dual library/CLI shape.
// Production dispatch always goes through migrateRunArtifacts.mjs's own CLI
// (run.sh's `migrate-run-artifacts` verb), never this one directly.

async function main() {
  const runDir = process.argv[2]
  if (!runDir) {
    console.error('Usage: migrateObjectsArtifact.mjs <runDir>')
    process.exitCode = 1
    return
  }
  const result = await migrateObjectsArtifact(runDir)
  console.log(JSON.stringify(result))
}

const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  // Every domain error thrown above (objectsError, and commitLock's own
  // LOCK_TIMEOUT) already bakes its `code` into `.message` — print it as-is
  // rather than prefixing `.code` a second time.
  main().catch((error) => {
    console.error(`[migrate-objects-artifact] ${error.message}`)
    process.exitCode = 1
  })
}
