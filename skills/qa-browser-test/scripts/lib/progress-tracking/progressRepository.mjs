import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
// I/O boundary: the single legacy-compatible read/write seam for
// test_progress artifacts. Since Task 12 the canonical branch is a REAL
// sharded read — full structural + parity validation and interleaved
// assembly through progressStore.mjs — not a detection stub. See
// plan-shared-context.md Global Constraints:
//   - "Legacy monoliths remain readable. Any workflow that would mutate a
//     legacy artifact must require explicit migration."
//   - "If canonical and legacy forms coexist, ordinary reads fail closed;
//     only migration/recovery code may compare and resolve them."
//
// `writeLegacyProgress` is the ONLY sanctioned writer of test_progress.md —
// it exists so this module can own that mutation boundary, not so other
// code gains a new way to touch the legacy file directly. It serves v1 runs
// (which stay monolithic forever) and, transitionally, v2 runs that have not
// migrated to the canonical directory yet; it fails closed rather than ever
// writing a monolith beside an existing canonical directory.

import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { parseTestProgress } from './parseTestProgress.mjs'
import { progressError } from './progressErrors.mjs'
import { validateCanonicalProgress } from './progressStore.mjs'
import { assertProgressRecoveryClear } from './progressRecovery.mjs'

const LEGACY_FILENAME = 'test_progress.md'
const CANONICAL_DIRNAME = 'test_progress'

/**
 * Pure: the on-disk path a v1 (or transitionally, a not-yet-migrated v2)
 * planner dispatch should target for its legacy `test_progress.md` output —
 * `join(outputDir, LEGACY_FILENAME)` when `outputDir` is truthy, else the
 * bare filename (same fallback the pre-Task-13 callers computed inline).
 * Centralizing this here — the sole module the repository boundary scan
 * (repositoryBoundary.test.mjs) allowlists as owning the legacy literal —
 * lets testPlanBuilder.mjs's v1 prompt/manifest builders stop embedding the
 * literal filename themselves, without changing a single byte they emit.
 */
export function legacyPlannerOutputFile(outputDir) {
  return outputDir ? join(outputDir, LEGACY_FILENAME) : LEGACY_FILENAME
}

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

// I/O: read the legacy monolith and parse it.
async function readLegacy(legacyPath) {
  const assembledText = await readFile(legacyPath, 'utf8')
  return {
    format: 'legacy',
    checkpointPresentation: null, checkpointPresentationSha256: null,
    assembledText,
    parsed: parseTestProgress(assembledText),
    sourcePaths: { legacyPath },
  }
}

/**
 * I/O: read the progress repository aggregate for `runDir`, detecting
 * on-disk layout and failing closed on ambiguity.
 *
 * A canonical (sharded) run is fully validated on every read — strict
 * directory entries, manifest membership/order proof, per-unit and header
 * parity against context loaded through the existing repositories (coverage
 * manifest, environment, objects) — and returned with its interleaved
 * assembled text plus a derived Status Summary. Canonical reads are
 * all-or-nothing: any structural or parity defect throws (PROGRESS_*
 * codes from progressStore.mjs); there is no partial-read mode and never a
 * fallback to a coexisting legacy monolith.
 *
 * @returns {Promise<{ format: 'legacy'|'sharded', assembledText: string, parsed: object, sourcePaths: object }>}
 */
export async function readProgress(runDir, validationContext = {}) {
  await assertProgressRecoveryClear(runDir, validationContext.syncOperationId)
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

  return legacyPresent ? readLegacy(legacyPath) : validateCanonicalProgress(runDir, validationContext)
}

/**
 * I/O: internal transitional writer — the ONLY sanctioned way to write
 * test_progress.md. No production caller outside this repository module's
 * consumers may write the legacy artifact directly; since Task 12 the direct
 * file-writing helpers progressMdWriter.mjs used to export are gone, and
 * every legacy write routes through here. Fails closed with
 * PROGRESS_LAYOUT_AMBIGUOUS rather than ever writing a monolith beside an
 * existing canonical test_progress/ directory (mirrors objectsRepository's
 * replaceObjectsManifest hardening).
 */
export async function writeLegacyProgress(runDir, text) {
  await assertProgressRecoveryClear(runDir)
  const canonicalDir = join(runDir, CANONICAL_DIRNAME)
  const canonicalStat = await statOrNull(canonicalDir)
  if (canonicalStat !== null && canonicalStat.isDirectory()) {
    throw progressError(
      'PROGRESS_LAYOUT_AMBIGUOUS',
      `refusing to write legacy test_progress.md at ${runDir} — a canonical test_progress/ directory already exists there`,
      { runDir, canonicalDir },
    )
  }
  await writeFileAtomic(join(runDir, LEGACY_FILENAME), text)
}

/**
 * I/O: progress-specific wrapper over `materializeDerivedSnapshot` — reads
 * the current repository aggregate (`readProgress`) and snapshots its
 * assembled text immutably at `derived/test_progress.<sha256>.md`. Works for
 * both formats: a sharded run snapshots its validated interleaved assembly
 * (normalized to exactly one trailing LF for digest stability).
 *
 * The PROGRESS_SNAPSHOT_UNAVAILABLE guard is defensive — both read branches
 * now return a real assembled string or throw — kept so a future regression
 * surfaces as a named domain error instead of a raw crypto TypeError from
 * sha256Bytes(null) (mirrors materializeObjectsSnapshot's guard).
 *
 * @returns {Promise<{ path: string, sha256: string, bytes: string }>}
 */
export async function materializeProgressSnapshot(runDir, validationContext = {}) {
  const { assembledText, checkpointPresentation } = await readProgress(runDir, validationContext)
  if (typeof assembledText !== 'string') {
    throw progressError(
      'PROGRESS_SNAPSHOT_UNAVAILABLE',
      `no assembled progress text available to snapshot under ${runDir}`,
      { runDir },
    )
  }
  const presentation = checkpointPresentation ? await materializeDerivedSnapshot({ runDir, stem: 'checkpoints', extension: 'json', bytes: canonicalLeanJson(checkpointPresentation) }) : null
  const snapshot = await materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes: assembledText })
  return { ...snapshot, checkpoint_presentation: presentation ? { path: presentation.path, sha256: presentation.sha256 } : null }
}
