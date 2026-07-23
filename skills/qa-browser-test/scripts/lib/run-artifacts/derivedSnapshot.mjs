// I/O boundary: content-addressed immutable snapshot writer. Every
// run-artifact family that publishes a `derived/` aggregate snapshot
// (test_progress, objects_to_create — see plan-shared-context.md "Approved
// On-Disk Contracts") routes through this single primitive, so every
// derived/ snapshot is produced the same way:
//   derived/<stem>.<full-sha256>.<extension>
// written exactly once via writeFileAtomicExclusive (lib/json-io.mjs).
//
// The full digest lives in the filename, so two different byte sequences
// can never collide on the same path by construction. The EEXIST branch
// below exists only to make repeated materialization of the SAME bytes
// idempotent — never to arbitrate a genuine conflict, since a real conflict
// (same path, different bytes) cannot occur here.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

// Pure: the on-disk path a given stem/extension/digest snapshot must live at.
function snapshotPath(runDir, stem, extension, sha256) {
  return join(runDir, 'derived', `${stem}.${sha256}.${extension}`)
}

/**
 * I/O: materialize `bytes` (UTF-8 text) as an immutable, content-addressed
 * snapshot at `<runDir>/derived/<stem>.<sha256>.<extension>`.
 *
 * Idempotent: a second call with the SAME bytes returns the identical path
 * without rewriting the file (verified by reading the existing bytes back,
 * not assumed from the matching digest alone — corruption or a hash
 * collision must not go unnoticed). A call with DIFFERENT bytes for the
 * same stem/extension always lands on a different (digest-derived) path.
 *
 * @returns {Promise<{ path: string, sha256: string, bytes: string }>}
 */
export async function materializeDerivedSnapshot({ runDir, stem, extension, bytes }) {
  const sha256 = sha256Bytes(bytes)
  const path = snapshotPath(runDir, stem, extension, sha256)

  try {
    await writeFileAtomicExclusive(path, bytes)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    await verifyExistingSnapshot(path, bytes)
  }

  return { path, sha256, bytes }
}

// I/O: on EEXIST, re-read the winning bytes and confirm they actually match
// what this call was about to write — the digest-in-filename scheme makes a
// genuine mismatch here mean corruption (or a sha256 collision), never a
// legitimate second writer with different content for the same path.
async function verifyExistingSnapshot(path, expectedBytes) {
  const existing = await readFile(path, 'utf8')
  if (existing === expectedBytes) return
  throw Object.assign(
    new Error(`DERIVED_SNAPSHOT_CORRUPT: ${path} exists with content that does not match its own content-addressed name`),
    { code: 'DERIVED_SNAPSHOT_CORRUPT', path },
  )
}
