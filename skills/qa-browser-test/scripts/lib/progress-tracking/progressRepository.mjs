// I/O boundary: the single legacy-compatible read/write seam for
// test_progress artifacts (Increment 1 of run-dir-sharding — runs stay
// legacy on disk; this module only adds the repository seam that later
// increments route through). See plan-shared-context.md Global Constraints:
//   - "Legacy monoliths remain readable. Any workflow that would mutate a
//     legacy artifact must require explicit migration."
//   - "If canonical and legacy forms coexist, ordinary reads fail closed;
//     only migration/recovery code may compare and resolve them."
//
// `writeLegacyProgress` is the ONLY sanctioned writer of test_progress.md —
// it exists so this module can own that mutation boundary, not so other
// code gains a new way to touch the legacy file directly.

import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { parseTestProgress } from './parseTestProgress.mjs'
import { progressError } from './progressErrors.mjs'

const LEGACY_FILENAME = 'test_progress.md'
const CANONICAL_DIRNAME = 'test_progress'

// I/O: lstat that resolves to null on ENOENT instead of throwing, so callers
// can branch on presence without a try/catch at every call site.
async function statOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// I/O: read the legacy monolith and parse it. The only branch that produces
// real assembledText/parsed content in this increment.
async function readLegacy(legacyPath) {
  const assembledText = await readFile(legacyPath, 'utf8')
  return {
    format: 'legacy',
    assembledText,
    parsed: parseTestProgress(assembledText),
    sourcePaths: { legacyPath },
  }
}

// Pure: canonical-only detection stub. Increment 1 only proves that a
// canonical directory is recognized as 'sharded' — full shard/manifest
// assembly (unit_order extraction across shards/, requireComplete
// validation) is Task 12's concern, not this one's.
function readCanonicalStub(canonicalDir) {
  return {
    format: 'sharded',
    assembledText: null,
    parsed: null,
    sourcePaths: { canonicalDir },
  }
}

/**
 * I/O: read the progress repository aggregate for `runDir`, detecting
 * on-disk layout and failing closed on ambiguity.
 *
 * `requireComplete` is reserved for Task 12's full sharded-assembly
 * validation (whether every declared unit must be present to return
 * successfully); it is accepted here for forward interface compatibility
 * but does not yet change behavior — this increment's canonical branch is a
 * detection stub only.
 *
 * @returns {Promise<{ format: 'legacy'|'sharded', assembledText: string|null, parsed: object|null, sourcePaths: object }>}
 */
export async function readProgress(runDir, { requireComplete = true } = {}) {
  void requireComplete // see doc comment above — plumbed through for Task 12

  const legacyPath = join(runDir, LEGACY_FILENAME)
  const canonicalDir = join(runDir, CANONICAL_DIRNAME)

  const [legacyStat, canonicalStat] = await Promise.all([statOrNull(legacyPath), statOrNull(canonicalDir)])
  const legacyPresent = legacyStat !== null && legacyStat.isFile()
  const canonicalPresent = canonicalStat !== null && canonicalStat.isDirectory()

  if (legacyPresent && canonicalPresent) {
    throw progressError(
      'PROGRESS_LAYOUT_AMBIGUOUS',
      `both legacy file and canonical directory exist under ${runDir} — refusing to guess which is authoritative`,
      { runDir, legacyPath, canonicalDir },
    )
  }
  if (!legacyPresent && !canonicalPresent) {
    throw progressError(
      'PROGRESS_MISSING',
      `no test_progress artifact found under ${runDir} (checked ${legacyPath} and ${canonicalDir})`,
      { runDir, legacyPath, canonicalDir },
    )
  }

  return legacyPresent ? readLegacy(legacyPath) : readCanonicalStub(canonicalDir)
}

/**
 * I/O: internal transitional writer — the ONLY sanctioned way to write
 * test_progress.md. No production caller outside this repository module may
 * write the legacy artifact directly; every other module that currently
 * touches test_progress.md predates this repository boundary and is
 * migrated onto it in a later task, not this one.
 */
export async function writeLegacyProgress(runDir, text) {
  await writeFileAtomic(join(runDir, LEGACY_FILENAME), text)
}

/**
 * I/O: progress-specific wrapper over `materializeDerivedSnapshot` — reads
 * the current repository aggregate (`readProgress`) and snapshots its
 * assembled text immutably at `derived/test_progress.<sha256>.md`.
 *
 * Throws `PROGRESS_SNAPSHOT_UNAVAILABLE` when `readProgress` has no assembled
 * text to snapshot (today, only the canonical-only detection stub — see
 * `readCanonicalStub` above) — a named domain error instead of letting
 * `sha256Bytes(null)` fail with a raw crypto `TypeError`.
 *
 * @returns {Promise<{ path: string, sha256: string, bytes: string }>}
 */
export async function materializeProgressSnapshot(runDir) {
  const { assembledText } = await readProgress(runDir)
  if (typeof assembledText !== 'string') {
    throw progressError(
      'PROGRESS_SNAPSHOT_UNAVAILABLE',
      `no assembled progress text available to snapshot under ${runDir} (canonical-only runs are not yet assembled — see Task 12)`,
      { runDir },
    )
  }
  return materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes: assembledText })
}
