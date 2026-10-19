// I/O boundary: Task 18 — idempotent migration of a run's legacy v2
// test_progress.md monolith into the canonical test_progress/ shard
// directory. See docs/adr/0027-qa-browser-test-canonical-sharded-run-artifacts.md
// decision 8 and plan-shared-context.md's on-disk contract
// (`archive/test_progress.v1.md`, `archive/run-artifact-migration.json`).
//
// Mirrors migrateObjectsArtifact.mjs's promote-verify-archive ordering, with
// two deliberate differences:
//   - NO lock: progress is single-writer by contract (plan-shared-context.md
//     "Progress mutation stays single-writer through its repository") — this
//     migration IS the single writer while it runs.
//   - The PRE-INSTALL semantic gates (header semantics + ordered unit-set
//     parity — provable from the source + context alone) run BEFORE any
//     canonical mutation on the fresh path, so a refusal from THOSE gates
//     never leaves a half-migrated coexistence state behind. The post-install
//     verification (verifyEquivalence) is a belt-and-braces internal
//     invariant: if it ever fires on the fresh path, the freshly installed
//     canon is deliberately left in place beside the source — a loud,
//     fail-closed coexistence state for a bug that needs investigating, not
//     silent cleanup.
// Because initializeProgressStore unconditionally refuses when a legacy
// monolith exists (PROGRESS_ALREADY_EXISTS — exactly the state this migrator
// acts on), construction goes through the store's migration-only internal
// installProgressFromPartition instead, partitioned from the LEGACY blocks so
// planner Setup text and runtime statuses survive verbatim (CRLF sources
// normalize to LF in canon; the archive alone preserves the exact bytes).
//
// A v1 monolith (no coverage_contract_version: 2 marker) reports 'absent'
// and is never touched: "V1 progress remains monolithic" is an explicit
// non-goal, and 'absent' here means "no migratable v2 progress artifact".
import { resolveValidationContext } from '../progress-tracking/progressContext.mjs'
import { readFile, unlink, lstat } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { progressError } from '../progress-tracking/progressErrors.mjs'
import {
  validateCanonicalProgress, installProgressFromPartition,
  PROGRESS_HEADER_MISMATCH, PROGRESS_VALIDATION_CONTEXT_MISSING,
} from '../progress-tracking/progressStore.mjs'
import { extractUnitBlocks } from '../progress-tracking/progressFragment.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { partitionProgressUnits } from '../progress-tracking/progressLayout.mjs'
import { DEFAULT_PROGRESS_POLICY } from '../progress-tracking/progressPolicy.mjs'
import { buildProgressHeader } from '../test-plan/progressScaffold.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { validateProjection } from '../coverage-contract/coverageValidator.mjs'
import { parseHeaderSemantics, compareHeaderSemantics } from './progressHeaderSemantics.mjs'

export const PROGRESS_MIGRATION_ARCHIVE_CONFLICT = 'PROGRESS_MIGRATION_ARCHIVE_CONFLICT'
export const PROGRESS_MIGRATION_COEXISTENCE_MISMATCH = 'PROGRESS_MIGRATION_COEXISTENCE_MISMATCH'
export const PROGRESS_MIGRATION_VERIFICATION_FAILED = 'PROGRESS_MIGRATION_VERIFICATION_FAILED'

const LEGACY_FILENAME = 'test_progress.md'
const CANONICAL_DIRNAME = 'test_progress'
const ARCHIVE_RELATIVE_PATH = join('archive', 'test_progress.v1.md')
const V2_MARKER_RE = /coverage_contract_version:\s*2\b/
const ANCHOR_RE = /^<!--\s*unit:\s*\S+\s*-->$/
const FENCE_RE = /^(```|~~~)/

const legacyPathOf = (runDir) => join(runDir, LEGACY_FILENAME)
const archivePathOf = (runDir) => join(runDir, ARCHIVE_RELATIVE_PATH)

// Pure: SHA-256 of raw, un-decoded bytes (same helper as migrateObjectsArtifact).
const sha256Buffer = (buffer) => createHash('sha256').update(buffer).digest('hex')

const normalizeLf = (text) => text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

async function readOptionalBuffer(path) {
  try {
    return await readFile(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function canonicalDirPresent(runDir) {
  try {
    return (await lstat(join(runDir, CANONICAL_DIRNAME))).isDirectory()
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

// Pure: the static header region — every line before the first non-fenced
// `<!-- unit: ... -->` anchor.
function headerRegionOf(normalizedText) {
  const lines = normalizedText.split('\n')
  let inFence = false
  const headerLines = []
  for (const line of lines) {
    if (FENCE_RE.test(line.trim())) inFence = !inFence
    if (!inFence && ANCHOR_RE.test(line.trim())) break
    headerLines.push(line)
  }
  return headerLines.join('\n')
}

// I/O: refuse BEFORE any canonical mutation when the fixed archive path holds
// content differing from the CURRENT source bytes — never overwrite evidence.
async function assertArchiveNotConflicting(runDir, legacyBuffer, legacyPath) {
  const existing = await readOptionalBuffer(archivePathOf(runDir))
  if (existing !== null && !existing.equals(legacyBuffer)) {
    throw progressError(
      PROGRESS_MIGRATION_ARCHIVE_CONFLICT,
      `${archivePathOf(runDir)} already exists with content that differs from the source monolith at ${legacyPath} — refusing to overwrite archived evidence`,
      { runDir, legacyPath },
    )
  }
}

// I/O: archive the EXACT source bytes (write-once; equal-bytes EEXIST covers
// crash recovery between a prior archive-write and source removal), then
// remove the source monolith.
async function archiveAndRemoveSource(runDir, legacyBuffer, legacyPath) {
  try {
    await writeFileAtomicExclusive(archivePathOf(runDir), legacyBuffer)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const existing = await readFile(archivePathOf(runDir))
    if (!existing.equals(legacyBuffer)) {
      throw progressError(
        PROGRESS_MIGRATION_ARCHIVE_CONFLICT,
        `${archivePathOf(runDir)} changed concurrently and now conflicts with the source monolith at ${legacyPath}`,
        { runDir, legacyPath },
      )
    }
  }
  await unlink(legacyPath)
}

function requireV2Manifest(context, runDir) {
  if (context.coverageManifest?.coverage_contract_version !== 2) {
    throw progressError(
      PROGRESS_VALIDATION_CONTEXT_MISSING,
      `a v2 test_progress.md exists under ${runDir} but no coverage-contract v2 manifest is available to verify the migration against`,
      { runDir },
    )
  }
}

function assertHeaderSemanticsEqual(headerRegion, canonicalHeaderText, runDir) {
  const { equal, differences } = compareHeaderSemantics(parseHeaderSemantics(headerRegion), parseHeaderSemantics(canonicalHeaderText))
  if (!equal) {
    throw progressError(
      PROGRESS_HEADER_MISMATCH,
      `legacy test_progress.md header semantics under ${runDir} differ from the canonical render — ${differences.map((d) => d.section).join(', ')}; correct the source (or its inputs) explicitly, migration never rewrites semantics`,
      { runDir, differences },
    )
  }
}

function assertOrderedUnitIdsMatch(sourceIds, coverageManifest, runDir, code) {
  const expected = (coverageManifest.execution_units || []).filter((u) => u.kind === 'browser').map((u) => u.id)
  if (canonicalLeanJson(sourceIds) !== canonicalLeanJson(expected)) {
    throw progressError(code,
      `legacy test_progress.md under ${runDir} does not contain exactly the manifest's ordered browser units`,
      { runDir, expected, actual: sourceIds })
  }
}

// I/O (read-only): the same structural-gate inputs Stage 4 uses — the source
// plan is optional (absent -> both gates degrade identically).
async function computeGate(runDir, coverageManifest, sourceParsed, canonicalParsed) {
  const qaPlanBuffer = await readOptionalBuffer(join(runDir, 'context', 'qa_plan_input.md'))
  const parsedSourcePlan = parseQaPlan(qaPlanBuffer ? qaPlanBuffer.toString('utf8') : '')
  const legacyGate = validateProjection(coverageManifest, sourceParsed, parsedSourcePlan)
  const canonicalGate = validateProjection(coverageManifest, canonicalParsed, parsedSourcePlan)
  return { legacyGate, canonicalGate, identical: canonicalLeanJson(legacyGate) === canonicalLeanJson(canonicalGate) }
}

// Pure+I/O: prove the canonical validation result is a faithful decomposition
// of the legacy source — unit bodies (after canonical CRLF->LF
// normalization), parsed deep equality, ordered unit/check ids, counts, and
// an identical structural-gate result — and build the evidence record.
async function verifyEquivalence(runDir, source, validation, context, mismatchCode) {
  const canonicalBlocks = new Map(extractUnitBlocks(validation.assembledText).map((b) => [b.id, b.text]))
  const unequalUnit = source.blocks.find((b) => canonicalBlocks.get(b.id) !== b.text)
  const parsedEqual = canonicalLeanJson(source.parsed) === canonicalLeanJson(validation.parsed)
  if (unequalUnit || !parsedEqual) {
    throw progressError(mismatchCode,
      `canonical test_progress/ content under ${runDir} does not match the legacy monolith (${unequalUnit ? `unit "${unequalUnit.id}" body differs` : 'parsed projections differ'}) — refusing to archive`,
      { runDir, unitId: unequalUnit?.id ?? null })
  }

  const checkIds = source.parsed.scenarios.flatMap((s) => (s.checks || []).map((c) => c.check_id))
  const gate = await computeGate(runDir, context.coverageManifest, source.parsed, validation.parsed)
  if (!gate.identical) {
    throw progressError(mismatchCode,
      `structural gate results for the legacy and canonical projections under ${runDir} differ — refusing to archive`,
      { runDir })
  }
  return {
    header_semantics_equal: true,
    unit_bodies_equal: true,
    parsed_deep_equal: true,
    unit_ids: validation.unitOrder,
    check_count: checkIds.length,
    counts: validation.parsed.status_summary,
    gate: { ok: gate.canonicalGate.ok, violations: gate.canonicalGate.violations.length, identical: true },
  }
}

const absentResult = () => ({ artifact: 'progress', status: 'absent', source_sha256: null, snapshot_sha256: null, verification: null })

// I/O: `source_sha256` is the archived legacy bytes' hash when an archive
// exists, and null for a canonical-from-birth run — no source monolith ever
// existed, and fabricating one from the snapshot hash would be
// indistinguishable from real archive evidence.
async function alreadyMigratedResult(runDir, validation) {
  const archiveBuffer = await readOptionalBuffer(archivePathOf(runDir))
  return {
    artifact: 'progress',
    status: 'already_migrated',
    source_sha256: archiveBuffer ? sha256Buffer(archiveBuffer) : null,
    snapshot_sha256: sha256Bytes(validation.assembledText),
    verification: { revalidated: true },
  }
}

// Pure-ish: split + parse the legacy source once (extractUnitBlocks throws
// PROGRESS_FRAGMENT_* on grammar defects — a malformed source refusal).
function parseLegacySource(legacyText) {
  const normalized = normalizeLf(legacyText)
  const blocks = extractUnitBlocks(normalized)
  return { normalized, blocks, headerRegion: headerRegionOf(normalized), parsed: parseTestProgress(normalized) }
}

/**
 * I/O: idempotently migrate `runDir`'s v2 test_progress.md monolith (if any)
 * into the canonical test_progress/ directory, archiving the EXACT source
 * bytes at archive/test_progress.v1.md only after full verification. Never
 * mutates anything outside `runDir`, and never touches a v1 monolith.
 * @returns {Promise<{ artifact: 'progress', status: 'migrated'|'already_migrated'|'absent',
 *   source_sha256: string|null, snapshot_sha256: string|null, verification: object|null }>}
 */
export async function migrateProgressArtifact(runDir) {
  const legacyPath = legacyPathOf(runDir)
  const legacyBuffer = await readOptionalBuffer(legacyPath)
  const canonicalPresent = await canonicalDirPresent(runDir)

  if (legacyBuffer === null) {
    if (!canonicalPresent) return absentResult()
    return alreadyMigratedResult(runDir, await validateCanonicalProgress(runDir))
  }

  const legacyText = legacyBuffer.toString('utf8')
  if (!V2_MARKER_RE.test(legacyText)) return absentResult() // v1 stays monolithic — see module header

  await assertArchiveNotConflicting(runDir, legacyBuffer, legacyPath)
  const context = await resolveValidationContext(runDir)
  requireV2Manifest(context, runDir)

  const source = parseLegacySource(legacyText)
  assertOrderedUnitIdsMatch(source.blocks.map((b) => b.id), context.coverageManifest, runDir, PROGRESS_MIGRATION_VERIFICATION_FAILED)

  let validation
  let mismatchCode
  if (canonicalPresent) {
    validation = await validateCanonicalProgress(runDir, context) // corrupt canon fails closed here
    mismatchCode = PROGRESS_MIGRATION_COEXISTENCE_MISMATCH
  } else {
    // Fresh path: both semantic gates provable BEFORE any canonical mutation.
    const canonicalHeader = buildProgressHeader({
      manifest: context.coverageManifest, envInfo: context.envInfo, objects: context.objectsAggregate,
    })
    assertHeaderSemanticsEqual(source.headerRegion, canonicalHeader, runDir)
    const blockById = new Map(source.blocks.map((b) => [b.id, b.text]))
    const partition = partitionProgressUnits(context.coverageManifest, (unit) => blockById.get(unit.id), DEFAULT_PROGRESS_POLICY)
    validation = await installProgressFromPartition(runDir, partition, context)
    mismatchCode = PROGRESS_MIGRATION_VERIFICATION_FAILED
  }

  assertHeaderSemanticsEqual(source.headerRegion, validation.headerText, runDir)
  const verification = await verifyEquivalence(runDir, source, validation, context, mismatchCode)
  await archiveAndRemoveSource(runDir, legacyBuffer, legacyPath)
  return {
    artifact: 'progress',
    status: 'migrated',
    source_sha256: sha256Buffer(legacyBuffer),
    snapshot_sha256: sha256Bytes(validation.assembledText),
    verification,
  }
}

// --- CLI -----------------------------------------------------------------
// Directly invokable (`node migrateProgressArtifact.mjs <runDir>`) purely for
// subprocess testability, mirroring migrateObjectsArtifact.mjs. Production
// dispatch always goes through migrateRunArtifacts.mjs's CLI (run.sh's
// `migrate-run-artifacts` verb), never this one directly.

async function main() {
  const runDir = process.argv[2]
  if (!runDir) {
    console.error('Usage: migrateProgressArtifact.mjs <runDir>')
    process.exitCode = 1
    return
  }
  const result = await migrateProgressArtifact(runDir)
  console.log(JSON.stringify(result))
}

const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  // Every domain error thrown above (progressError and the PROGRESS_FRAGMENT_*
  // grammar errors) already bakes its `code` into `.message` — print as-is.
  main().catch((error) => {
    console.error(`[migrate-progress-artifact] ${error.message}`)
    process.exitCode = 1
  })
}
