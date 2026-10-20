import { readCanonicalGeneration } from './checkpointGenerationReader.mjs'
import { assertCheckpointHumanText } from './checkpointHumanReferences.mjs'
import { writeCanonicalStaging, copyCheckpointPreparation } from './checkpointStorage.mjs'
import { projectCheckpointCredit } from './checkpointCredit.mjs'
import { checkpointDescriptor, readCheckpointSidecar } from './checkpointContext.mjs'
import { checkpointError, checkpointPresentationSha256, validateCheckpointPresentation } from '../test-plan/checkpointPresentation.mjs'
import { validateProjection } from '../coverage-contract/coverageValidator.mjs'
import { assertProgressRecoveryClear } from './progressRecovery.mjs'
import { randomUUID } from 'node:crypto'
import { cp, lstat, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { resolveUnitAccessSlots } from '../test-plan/planAccessSlots.mjs'
import { buildProgressHeader, renderUnitScaffold } from '../test-plan/progressScaffold.mjs'
import { assertUnitParity, assertUnitAccess } from './progressParity.mjs'
import { resolveValidationContext } from './progressContext.mjs'
import { partitionProgressUnits, assembleProgress } from './progressLayout.mjs'
import { DEFAULT_PROGRESS_POLICY } from './progressPolicy.mjs'
import { extractUnitBlocks, validateUnitBlock } from './progressFragment.mjs'
import { validateProgressEdit } from './progressEditPolicy.mjs'
import { parseTestProgress } from './parseTestProgress.mjs'
import { progressError, PROGRESS_MISSING, PROGRESS_LAYOUT_AMBIGUOUS } from './progressErrors.mjs'

export const PROGRESS_ARTIFACT_TYPE = 'test_progress'
export const PROGRESS_LAYOUT_VERSION = 1
// Global constraint: "hard planner-prompt and staged-shard ceilings 64 KiB
// UTF-8 each" — enforced at promote time, where staged bytes become canon.
export const HARD_STAGED_SHARD_CEILING_BYTES = 64 * 1024

// Stable error codes (same local-constant pattern as progressLayout.mjs).
export const PROGRESS_DIRECTORY_MISSING = 'PROGRESS_DIRECTORY_MISSING'
export const PROGRESS_DIRECTORY_INVALID = 'PROGRESS_DIRECTORY_INVALID'
export const PROGRESS_HEADER_MISMATCH = 'PROGRESS_HEADER_MISMATCH'
export const PROGRESS_UNIT_PARITY_VIOLATION = 'PROGRESS_UNIT_PARITY_VIOLATION'
export const PROGRESS_VALIDATION_CONTEXT_MISSING = 'PROGRESS_VALIDATION_CONTEXT_MISSING'
export const PROGRESS_ALREADY_EXISTS = 'PROGRESS_ALREADY_EXISTS'
export const PROGRESS_SHARD_NOT_FOUND = 'PROGRESS_SHARD_NOT_FOUND'
export const PROGRESS_UNIT_NOT_FOUND = 'PROGRESS_UNIT_NOT_FOUND'
export const PROGRESS_STALE_CHECKOUT = 'PROGRESS_STALE_CHECKOUT'
export const PROGRESS_STAGING_MISSING = 'PROGRESS_STAGING_MISSING'
export const PROGRESS_STAGED_SHARD_TOO_LARGE = 'PROGRESS_STAGED_SHARD_TOO_LARGE'
export const PROGRESS_EDIT_REJECTED = 'PROGRESS_EDIT_REJECTED'
export const PROGRESS_MIGRATION_REQUIRED = 'PROGRESS_MIGRATION_REQUIRED'
export const PROGRESS_V1_MONOLITH = 'PROGRESS_V1_MONOLITH'

const LEGACY_FILENAME = 'test_progress.md'
const CANONICAL_DIRNAME = 'test_progress'
const STAGING_DIRNAME = '.staging'
const TOP_LEVEL_ENTRIES = ['header.md', 'manifest.json', 'shards']
const MANIFEST_REQUIRED_FIELDS = ['artifact_type', 'layout_version', 'policy', 'unit_order', 'shards']
const V2_MONOLITH_MARKER_RE = /coverage_contract_version:\s*2\b/

const canonicalProgressDirectory = (runDir) => join(runDir, CANONICAL_DIRNAME)
const shardCheckoutPath = (runDir, shardId) => join(runDir, STAGING_DIRNAME, CANONICAL_DIRNAME, `${shardId}.md`)

function requireCoverageManifest(context, runDir) {
  if (context.coverageManifest?.coverage_contract_version !== 2) {
    throw progressError(
      PROGRESS_VALIDATION_CONTEXT_MISSING,
      `no coverage-contract v2 manifest available for ${runDir} — canonical sharded progress exists only for v2 runs`,
      { runDir },
    )
  }
}

// ── Structural directory read ───────────────────────────────────────────────

async function statOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function detectLayout(runDir) {
  const legacyPath = join(runDir, LEGACY_FILENAME)
  const canonicalDir = canonicalProgressDirectory(runDir)
  const [legacyStat, canonicalStat] = await Promise.all([statOrNull(legacyPath), statOrNull(canonicalDir)])
  return {
    legacyPath,
    canonicalDir,
    legacyPresent: legacyStat !== null && legacyStat.isFile(),
    canonicalPresent: canonicalStat !== null && canonicalStat.isDirectory(),
  }
}

async function readdirOrThrow(dir, canonicalDir) {
  try {
    return await readdir(dir)
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw progressError(PROGRESS_DIRECTORY_MISSING, `no canonical progress directory at ${canonicalDir}`, { canonicalDir })
    }
    throw error
  }
}

function assertExactEntries(actual, expected, canonicalDir, where) {
  const actualSet = new Set(actual)
  const expectedSet = new Set(expected)
  const extra = actual.filter((name) => !expectedSet.has(name))
  const missing = expected.filter((name) => !actualSet.has(name))
  if (extra.length > 0 || missing.length > 0) {
    throw progressError(
      PROGRESS_DIRECTORY_INVALID,
      `${where} entries do not match the manifest at ${canonicalDir} (extra: ${extra.join(', ') || 'none'}; missing: ${missing.join(', ') || 'none'})`,
      { canonicalDir, extra, missing },
    )
  }
}

async function readRequiredText(path, canonicalDir) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw progressError(PROGRESS_DIRECTORY_INVALID, `missing required file ${path}`, { canonicalDir, path })
    }
    throw error
  }
}

function parseManifestJson(raw, canonicalDir) {
  try {
    return JSON.parse(raw)
  } catch {
    throw progressError(PROGRESS_DIRECTORY_INVALID, `malformed JSON in manifest.json at ${canonicalDir}`, { canonicalDir })
  }
}

function invalid(canonicalDir, detail, context = {}) {
  return progressError(PROGRESS_DIRECTORY_INVALID, `${detail} at ${canonicalDir}`, { canonicalDir, ...context })
}

// Pure: manifest.json self-consistency — required fields, per-shard shape,
// and exact-once membership (every unit_order id owned by exactly one shard,
// each shard's local order an order-preserving slice of the global order).
function validateManifestShape(manifest, canonicalDir) {
  const missing = MANIFEST_REQUIRED_FIELDS.filter((key) => manifest?.[key] === undefined)
  if (manifest?.artifact_type !== PROGRESS_ARTIFACT_TYPE || manifest?.layout_version !== PROGRESS_LAYOUT_VERSION || missing.length > 0) {
    throw invalid(canonicalDir, `manifest.json is missing required fields or has the wrong identity (missing: ${missing.join(', ') || 'none'})`, { missing })
  }
  const unitOrder = manifest.unit_order
  if (!Array.isArray(unitOrder) || new Set(unitOrder).size !== unitOrder.length) {
    throw invalid(canonicalDir, 'manifest.json unit_order must be an array of unique unit ids')
  }
  const orderIndex = new Map(unitOrder.map((id, i) => [id, i]))
  const seen = new Set()
  for (const shard of manifest.shards) {
    if (shard.file !== `${shard.id}.md` || !Array.isArray(shard.unit_ids) || shard.count !== shard.unit_ids.length) {
      throw invalid(canonicalDir, `shard descriptor "${shard.id}" is inconsistent (file/count/unit_ids)`, { shardId: shard.id })
    }
    const positions = shard.unit_ids.map((id) => orderIndex.get(id))
    if (positions.some((p) => p === undefined) || positions.some((p, i) => i > 0 && p <= positions[i - 1])) {
      throw invalid(canonicalDir, `shard "${shard.id}" membership is not an order-preserving subset of unit_order`, { shardId: shard.id })
    }
    for (const id of shard.unit_ids) {
      if (seen.has(id)) throw invalid(canonicalDir, `unit "${id}" is declared by more than one shard`, { unitId: id })
      seen.add(id)
    }
  }
  if (seen.size !== unitOrder.length) {
    throw invalid(canonicalDir, 'shard membership does not cover unit_order exactly')
  }
}

// I/O: read one shard and prove exact unit ownership/order against its
// descriptor — the read-time proof plan-shared-context.md mandates instead of
// content digests. Fragment-grammar violations (extractUnitBlocks) propagate
// with their own PROGRESS_FRAGMENT_* codes.
async function readVerifiedShard(canonicalDir, descriptor) {
  const path = join(canonicalDir, 'shards', descriptor.file)
  const text = await readRequiredText(path, canonicalDir)
  const blocks = extractUnitBlocks(text)
  const actualIds = blocks.map((b) => b.id)
  const declared = descriptor.unit_ids
  if (actualIds.length !== declared.length || actualIds.some((id, i) => id !== declared[i])) {
    throw invalid(canonicalDir, `shard "${descriptor.id}" contains units [${actualIds.join(', ')}] but declares [${declared.join(', ')}]`, {
      shardId: descriptor.id, actual: actualIds, declared,
    })
  }
  return { descriptor, path, text, blocks }
}

// I/O: full structural read of a canonical progress tree — strict visible
// entries at both levels, manifest self-consistency, per-shard membership and
// local order, fragment grammar. No validationContext needed at this layer.
async function readCanonicalDirectory(canonicalDir) {
  const topEntries = await readdirOrThrow(canonicalDir, canonicalDir)


  const manifestRaw = await readRequiredText(join(canonicalDir, 'manifest.json'), canonicalDir)
  const manifest = parseManifestJson(manifestRaw, canonicalDir)
  validateManifestShape(manifest, canonicalDir)
  assertExactEntries(topEntries, manifest.checkpoint_presentation ? [...TOP_LEVEL_ENTRIES, 'checkpoints.json'] : TOP_LEVEL_ENTRIES, canonicalDir, 'top-level')
  const checkpointPresentation = await readCheckpointSidecar(canonicalDir, manifest.checkpoint_presentation)

  const headerText = await readRequiredText(join(canonicalDir, 'header.md'), canonicalDir)

  const shardEntries = await readdirOrThrow(join(canonicalDir, 'shards'), canonicalDir)
  assertExactEntries(shardEntries, manifest.shards.map((s) => s.file), canonicalDir, 'shards/')

  const shards = []
  for (const descriptor of manifest.shards) {
    shards.push(await readVerifiedShard(canonicalDir, descriptor))
  }
  return { canonicalDir, manifest, headerText, shards, checkpointPresentation }
}

// ── Context parity + assembly ───────────────────────────────────────────────

function browserUnitsOf(coverageManifest) {
  return (coverageManifest.execution_units || []).filter((u) => u.kind === 'browser')
}

function assertUnitOrderParity(structural, coverageManifest) {
  const expected = browserUnitsOf(coverageManifest).map((u) => u.id)
  const actual = structural.manifest.unit_order
  if (actual.length !== expected.length || actual.some((id, i) => id !== expected[i])) {
    throw invalid(structural.canonicalDir, 'manifest.json unit_order does not match the coverage manifest browser units', {
      expected, actual,
    })
  }
}

function assertHeaderParity(structural, context) {
  const fresh = buildProgressHeader({
    manifest: context.coverageManifest,
    envInfo: context.envInfo,
    objects: context.objectsAggregate, planAccess: context.planAccess, checkpointPresentation: context.checkpointPresentation,
  })
  if (structural.headerText !== fresh) {
    throw progressError(
      PROGRESS_HEADER_MISMATCH,
      `header.md at ${structural.canonicalDir} does not match the freshly rendered deterministic header`,
      { canonicalDir: structural.canonicalDir },
    )
  }
}

// Pure-ish: every unit's on-disk block, diffed against a freshly rendered
// scaffold via the actor edit policy. Runtime-owned (Status, glyphs) and
// planner-owned (Setup, Notes) drift is tolerated; any manifest-owned drift
// (title/source mapping, depth, fixture, dependencies, check id/text/order)
// is a read-time rejection.
// Pure: the derived Status Summary block — never persisted, always computed
// from parsed statuses at assembly time (summaries are derived artifacts).
function renderStatusSummary(summary) {
  return [
    '## Status Summary',
    `- Total: ${summary.total}`,
    `- Completed: ${summary.completed}`,
    `- Failed: ${summary.failed}`,
    `- Blocked: ${summary.blocked}`,
    `- No Result: ${summary.no_result}`,
    `- Skipped: ${summary.skipped}`,
    `- Pending: ${summary.pending}`,
  ].join('\n')
}

// Pure: assemble the global interleaved document, then re-assemble with the
// summary derived from the first pass's parsed statuses.
function assembleCanonical(structural, context, creditSummary) {
  const shardTexts = structural.shards.map((s) => s.text)
  const base = { headerText: structural.headerText, unitOrder: structural.manifest.unit_order, shardTexts }
  const draft = assembleProgress(base)
  const summary = renderStatusSummary(creditSummary ?? parseTestProgress(draft, context).status_summary)
  const assembledText = assembleProgress({ ...base, summary })
  return { assembledText, parsed: parseTestProgress(assembledText, context) }
}

// Shared validation body for a canonical tree at any path (the run's live
// test_progress/ or an init staging directory pre-publication).
async function validateCanonicalTree(canonicalDir, context, runDir) {
  const structural = await readCanonicalDirectory(canonicalDir)
  assertCheckpointHumanText([structural.headerText, ...structural.shards.map((shard) => shard.text)].join('\n'), context.checkpointPresentation)
  if (checkpointPresentationSha256(structural.checkpointPresentation ?? null) !== checkpointPresentationSha256(context.checkpointPresentation ?? null)) throw checkpointError('CHECKPOINT_PRESENTATION_DIGEST_MISMATCH')
  if (context.checkpointPresentation) {
    const proof = validateCheckpointPresentation(context.checkpointPresentation, { manifest: context.coverageManifest, parsedPlan: context.parsedPlan, sourcePlanSha256: context.sourcePlanSha256 })
    if (!proof.ok) throw checkpointError(proof.violations[0].kind, { violations: proof.violations })
  }
  assertUnitOrderParity(structural, context.coverageManifest)
  assertHeaderParity(structural, context)
  assertUnitParity(structural, context.coverageManifest, context.planAccess, context.checkpointPresentation)
  const { assembledText, parsed } = assembleCanonical(structural, context)
  const credited = runDir ? await projectCheckpointCredit(runDir, parsed, context) : parsed
  const projectedText = credited.scenarios.some((s) => s.credit_status !== undefined) ? assembleCanonical(structural, context, credited.status_summary).assembledText : assembledText
  if (context.checkpointPresentation) {
    const proof = validateProjection(context.coverageManifest, parsed, context.parsedPlan, context)
    if (!proof.ok) throw checkpointError('CHECKPOINT_PRESENTATION_MEMBERSHIP', { violations: proof.violations })
  }
  return {
    format: 'sharded',
    checkpointPresentation: context.checkpointPresentation ?? null,
    checkpointPresentationSha256: context.checkpointPresentationSha256 ?? (context.checkpointPresentation ? checkpointPresentationSha256(context.checkpointPresentation) : null),
    coverageManifest: context.coverageManifest,
    manifest: structural.manifest,
    headerText: structural.headerText,
    unitOrder: structural.manifest.unit_order,
    shards: structural.shards.map((s) => ({ ...s.descriptor, text: s.text })),
    assembledText: projectedText,
    parsed: credited,
    sourcePaths: {
      canonicalDir,
      manifestPath: join(canonicalDir, 'manifest.json'),
      headerPath: join(canonicalDir, 'header.md'),
      shardPaths: Object.fromEntries(structural.shards.map((s) => [s.descriptor.id, s.path])),
    },
  }
}

/** Read and validate one canonical generation; explicit context supports isolated fixtures. */
export async function validateCanonicalProgress(runDir, validationContext = {}) {
  await assertProgressRecoveryClear(runDir, validationContext.syncOperationId)
  return readCanonicalGeneration(runDir, canonicalProgressDirectory(runDir), async () => {
    const context = await resolveValidationContext(runDir, validationContext)
    requireCoverageManifest(context, runDir)
    return validateCanonicalTree(canonicalProgressDirectory(runDir), context, runDir)
  }, validationContext.syncOperationId)
}

// Preparation callers validate a complete external staging tree before publication.
export async function validateProgressReplacement(stagedDirectory, validationContext) {
  requireCoverageManifest(validationContext, stagedDirectory)
  return validateCanonicalTree(stagedDirectory, validationContext)
}

// Raw-byte staging is owned here too; callers supply declared files, never raw
// live-path writes. Staging is outside the named run for read-only sync previews.
export async function stageProgressReplacement(stagedDirectory, { descriptorBytes, headerBytes, shards, checkpointBytes }, context) {
  await mkdir(join(stagedDirectory, 'shards'), { recursive: true })
  await writeFile(join(stagedDirectory, 'manifest.json'), descriptorBytes)
  await writeFile(join(stagedDirectory, 'header.md'), headerBytes)
  if (checkpointBytes) await writeFile(join(stagedDirectory, 'checkpoints.json'), checkpointBytes)
  for (const shard of shards) await writeFile(join(stagedDirectory, 'shards', shard.file), shard.bytes)
  return validateProgressReplacement(stagedDirectory, context)
}

// Caller owns withCommitLock and the hash-bound recovery journal. This boundary
// alone replaces live progress; the original tree (including sidecars) is retained.
export async function replaceCanonicalProgressLocked(runDir, { stagedDirectory, archiveDirectory, validationContext }) {
  await assertProgressRecoveryClear(runDir, validationContext?.syncOperationId)
  await mkdir(archiveDirectory, { recursive: true })
  const localStaging = join(archiveDirectory, '.progress-candidate')
  await cp(stagedDirectory, localStaging, { recursive: true, errorOnExist: true, force: false })
  await validateProgressReplacement(localStaging, validationContext)
  await rename(canonicalProgressDirectory(runDir), join(archiveDirectory, CANONICAL_DIRNAME))
  await rename(localStaging, canonicalProgressDirectory(runDir))
}

// ── Initialization ──────────────────────────────────────────────────────────

function buildProgressManifest(partition) {
  return {
    artifact_type: PROGRESS_ARTIFACT_TYPE,
    layout_version: PROGRESS_LAYOUT_VERSION,
    policy: partition.policy,
    unit_order: partition.unitOrder,
    shards: partition.shards.map((s) => ({
      id: s.id, family: s.family, file: `${s.id}.md`, unit_ids: s.unitIds, count: s.unitIds.length, bytes: s.bytes,
    })),
  }
}

// I/O: write a complete canonical tree into a fresh init staging directory.
// Plain writes are fine here — the directory-level rename in
// initializeProgressStore is the atomicity boundary, mirroring objectsStore's
// staging-then-promote shape.

/**
 * I/O: create the canonical test_progress/ directory for a v2 run. `inputs`
 * may explicitly supply `{ coverageManifest, envInfo, objectsAggregate,
 * policy }`; absent context fields load through the SAME loader
 * validateCanonicalProgress uses, so the header init renders is byte-for-byte
 * the header every later read re-renders and compares against.
 *
 * A pre-existing legacy monolith throws PROGRESS_ALREADY_EXISTS (a v2
 * monolith needs explicit migration, never silent re-initialization; a v1 run
 * never gets a canonical directory at all). An already-canonical run is
 * validated against the context and returned as-is — idempotent, and never a
 * reset of runtime-owned state.
 */
export async function initializeProgressStore(runDir, inputs = {}) {
  await assertProgressRecoveryClear(runDir)
  const context = await resolveValidationContext(runDir, inputs)
  requireCoverageManifest(context, runDir)

  const layout = await detectLayout(runDir)
  if (layout.legacyPresent) {
    throw progressError(
      PROGRESS_ALREADY_EXISTS,
      `a legacy test_progress.md already exists under ${runDir} — v2 monoliths require explicit migration and v1 runs stay monolithic`,
      { runDir, legacyPath: layout.legacyPath },
    )
  }
  if (layout.canonicalPresent) return validateCanonicalTree(layout.canonicalDir, context)

  const policy = inputs.policy ?? DEFAULT_PROGRESS_POLICY
  const renderScaffold = (unit, manifest) => renderUnitScaffold(unit, manifest, { planAccess: context.planAccess, checkpointPresentation: context.checkpointPresentation })
  const partition = partitionProgressUnits(context.coverageManifest, renderScaffold, policy)
  return installProgressFromPartition(runDir, partition, context)
}

/**
 * I/O: install a canonical test_progress/ tree at `runDir` from an
 * already-computed partition — staging write, construction proof
 * (validateCanonicalTree on the staged tree), atomic directory rename, and a
 * final on-disk validation. The partition's unit texts need not be fresh
 * scaffolds: the progress migrator (run-artifacts/migrateProgressArtifact.mjs,
 * Task 18 — the only caller besides initializeProgressStore above) partitions
 * the LEGACY monolith's actual blocks so planner Setup text and runtime
 * statuses survive migration. Deliberately performs NO legacy-monolith check:
 * per plan-shared-context.md, "only migration/recovery code may compare and
 * resolve" coexistence — ordinary construction must go through
 * initializeProgressStore, which refuses a coexisting legacy file outright.
 */
export async function installProgressFromPartition(runDir, partition, context) {
  await assertProgressRecoveryClear(runDir)
  const descriptor = checkpointDescriptor(context.checkpointPresentation)
  const manifest = { ...buildProgressManifest(partition), ...(descriptor ? { checkpoint_presentation: descriptor } : {}) }
  const headerText = buildProgressHeader({
    manifest: context.coverageManifest, envInfo: context.envInfo, objects: context.objectsAggregate, planAccess: context.planAccess, checkpointPresentation: context.checkpointPresentation,
  })
  const canonicalDir = canonicalProgressDirectory(runDir)
  const stagingDir = await writeCanonicalStaging(runDir, manifest, headerText, partition, context)
  await validateCanonicalTree(stagingDir, context) // construction proof before publication
  await rename(stagingDir, canonicalDir)
  return validateCanonicalTree(canonicalDir, context, runDir)
}

// ── Checkout / promote ──────────────────────────────────────────────────────

function findShard(structural, shardId) {
  const shard = structural.shards.find((s) => s.descriptor.id === shardId)
  if (!shard) {
    throw progressError(PROGRESS_SHARD_NOT_FOUND, `no shard "${shardId}" in the progress manifest at ${structural.canonicalDir}`, {
      shardId, canonicalDir: structural.canonicalDir,
    })
  }
  return shard
}

function assertEditAllowed(args) {
  const { ok, violations } = validateProgressEdit(args)
  if (!ok) {
    throw progressError(
      PROGRESS_EDIT_REJECTED,
      `edit rejected for actor "${args.actor}": ${violations.map((v) => v.kind).join(', ')}`,
      { actor: args.actor, violations },
    )
  }
}

// I/O: publish new shard bytes — atomic write into .staging/ first, then a
// single rename into shards/, so a crash can never leave a temp file (or a
// torn shard) inside the strictly-validated canonical tree.
async function publishShardText(runDir, fileName, text) {
  const publishPath = join(runDir, STAGING_DIRNAME, CANONICAL_DIRNAME, `${fileName}.publish`)
  await writeFileAtomic(publishPath, text)
  await rename(publishPath, join(canonicalProgressDirectory(runDir), 'shards', fileName))
}

/**
 * I/O: check one shard out for agent editing. Staging begins as the shard's
 * exact current bytes (deterministic — a repeated checkout rewrites the same
 * path with the same bytes) at `<runDir>/.staging/test_progress/<shardId>.md`.
 * The returned descriptor is what promoteProgressShard later verifies:
 * `{ stagingPath, shardId, expectedSha256, allowedUnitIds, actor }` —
 * `allowedUnitIds` defaults to the shard's full membership.
 */
export async function checkoutProgressShard(runDir, shardId, editSpec = {}, validationContext = {}) {
  await assertProgressRecoveryClear(runDir)
  const structural = await readCanonicalDirectory(canonicalProgressDirectory(runDir))
  if (structural.checkpointPresentation) {
    if (editSpec.actor === 'migration') throw progressError(PROGRESS_EDIT_REJECTED, 'prose requires whole-generation publication', {})
    await validateCanonicalTree(structural.canonicalDir, await resolveValidationContext(runDir, validationContext), runDir)
  }
  const shard = findShard(structural, shardId)
  const stagingPath = shardCheckoutPath(runDir, shardId)
  await writeFileAtomic(stagingPath, shard.text)
  return {
    stagingPath,
    shardId,
    expectedSha256: sha256Bytes(shard.text),
    allowedUnitIds: editSpec.allowedUnitIds ?? [...shard.descriptor.unit_ids],
    actor: editSpec.actor,
  }
}

async function readStagedText(stagingPath) {
  try {
    return await readFile(stagingPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw progressError(PROGRESS_STAGING_MISSING, `no staged shard at ${stagingPath}`, { stagingPath })
    }
    throw error
  }
}

/**
 * I/O: promote a checked-out shard edit. Fails closed — leaving the staged
 * bytes in place for inspection/retry — on a stale checkout digest, an
 * oversized staged shard (64 KiB ceiling), a fragment-grammar violation, or
 * any actor-policy violation (including unit set/order changes and edits to
 * units outside `allowedUnitIds`). A valid edit is normalized to the strict
 * block-joined shard shape, atomically published, and its staging removed.
 */
export async function promoteProgressShard(runDir, checkout, validationContext = {}) {
  await assertProgressRecoveryClear(runDir)
  const structural = await readCanonicalDirectory(canonicalProgressDirectory(runDir))
  const shard = findShard(structural, checkout.shardId)
  if (sha256Bytes(shard.text) !== checkout.expectedSha256) {
    throw progressError(
      PROGRESS_STALE_CHECKOUT,
      `shard "${checkout.shardId}" changed after checkout — re-checkout against the current bytes`,
      { shardId: checkout.shardId, stagingPath: checkout.stagingPath },
    )
  }

  const staged = await readStagedText(checkout.stagingPath)
  const stagedBytes = Buffer.byteLength(staged, 'utf8')
  if (stagedBytes > HARD_STAGED_SHARD_CEILING_BYTES) {
    throw progressError(
      PROGRESS_STAGED_SHARD_TOO_LARGE,
      `staged shard "${checkout.shardId}" is ${stagedBytes} bytes — over the ${HARD_STAGED_SHARD_CEILING_BYTES}-byte staged-shard ceiling`,
      { shardId: checkout.shardId, bytes: stagedBytes, ceilingBytes: HARD_STAGED_SHARD_CEILING_BYTES },
    )
  }

  const blocks = extractUnitBlocks(staged) // PROGRESS_FRAGMENT_* propagate; staging stays
  assertEditAllowed({ before: shard.text, after: staged, actor: checkout.actor, allowedUnitIds: checkout.allowedUnitIds })

  const context = await resolveValidationContext(runDir, validationContext)
  if (context.checkpointPresentation && checkout.actor === 'migration') throw progressError(PROGRESS_EDIT_REJECTED, 'prose requires whole-generation publication', {})
  const renderedBlocks = blocks.map((block) => {
    const unit = context.coverageManifest?.execution_units?.find((u) => u.id === block.id)
    if (!unit) return block
    const text = resolveUnitAccessSlots(block.text, unit, context.planAccess)
    assertUnitAccess(text, unit, context.planAccess)
    return { ...block, text }
  })
  const promoted = renderedBlocks.map((b) => b.text).join('\n')
  assertCheckpointHumanText(promoted, context.checkpointPresentation)
  assertEditAllowed({ before: shard.text, after: promoted, actor: checkout.actor, allowedUnitIds: checkout.allowedUnitIds })
  if (context.checkpointPresentation) parseTestProgress(promoted, context)
  await publishShardText(runDir, shard.descriptor.file, promoted)
  await unlink(checkout.stagingPath)
  return { shardId: checkout.shardId, text: promoted, changed: promoted !== shard.text }
}

// ── Runtime unit mutation (single-writer) ───────────────────────────────────

// I/O: the activation flip. A v2 monolith must be explicitly migrated before
// any mutation; a v1 monolith is never migrated at all — its runs stay on the
// legacy repository path (pure transforms + writeLegacyProgress).
async function refuseLegacyMutation(legacyPath, runDir) {
  const text = await readFile(legacyPath, 'utf8')
  if (V2_MONOLITH_MARKER_RE.test(text)) {
    throw progressError(
      PROGRESS_MIGRATION_REQUIRED,
      `cannot mutate the v2 legacy monolith at ${legacyPath} — migrate it to the canonical test_progress/ directory first (reads remain allowed) — run: bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts ${runDir}`,
      { runDir, legacyPath },
    )
  }
  throw progressError(
    PROGRESS_V1_MONOLITH,
    `v1 progress at ${legacyPath} stays on its monolithic repository path (pure transforms + writeLegacyProgress) — the sharded store never mutates it`,
    { runDir, legacyPath },
  )
}

/**
 * I/O: mutate exactly one unit's fragment through the single-writer
 * repository path. `transform(blockText)` must be pure and return the full
 * replacement block text; the result is grammar-validated
 * (validateUnitBlock) and actor-validated (validateProgressEdit with
 * `allowedUnitIds: [unitId]`) before the owning shard is atomically
 * rewritten. Deterministic: an identical repeated mutation is a byte-
 * identical no-op that never rewrites the shard.
 */
export async function mutateProgressUnit(runDir, unitId, actor, transform, validationContext = {}) {
  await assertProgressRecoveryClear(runDir)
  const layout = await detectLayout(runDir)
  if (layout.legacyPresent && layout.canonicalPresent) {
    throw progressError(
      PROGRESS_LAYOUT_AMBIGUOUS,
      `both legacy file and canonical directory exist under ${runDir} — refusing to guess which is authoritative`,
      { runDir, legacyPath: layout.legacyPath, canonicalDir: layout.canonicalDir },
    )
  }
  if (layout.legacyPresent) await refuseLegacyMutation(layout.legacyPath, runDir)
  if (!layout.canonicalPresent) {
    throw progressError(PROGRESS_MISSING, `no test_progress artifact found under ${runDir}`, { runDir })
  }

  await validateCanonicalProgress(runDir, validationContext)
  const structural = await readCanonicalDirectory(layout.canonicalDir)
  const shard = structural.shards.find((s) => s.descriptor.unit_ids.includes(unitId))
  if (!shard) {
    throw progressError(PROGRESS_UNIT_NOT_FOUND, `no shard owns unit "${unitId}" under ${runDir}`, { runDir, unitId })
  }

  const before = shard.blocks.find((b) => b.id === unitId).text
  const after = transform(before)
  if (structural.checkpointPresentation) {
    if (actor === 'migration') throw progressError(PROGRESS_EDIT_REJECTED, 'prose changes require whole-generation publication', {})
    const context = await resolveValidationContext(runDir, validationContext)
    parseTestProgress(after, context)
  }
  validateUnitBlock(after, unitId) // PROGRESS_FRAGMENT_* on malformed transform output
  assertEditAllowed({ before, after, actor, allowedUnitIds: [unitId] })

  if (after === before) return { unitId, shardId: shard.descriptor.id, changed: false, text: before }

  const nextShardText = shard.blocks.map((b) => (b.id === unitId ? after : b.text)).join('\n')
  await publishShardText(runDir, shard.descriptor.file, nextShardText)
  return { unitId, shardId: shard.descriptor.id, changed: true, text: after }
}

// Static reuse never imports the source run's observed glyphs or attempt history.
export function copyProgressPreparation(sourceRunDir, destRunDir) {
  return copyCheckpointPreparation(sourceRunDir, destRunDir, { validateCanonicalProgress, validateProgressReplacement, resolveValidationContext })
}
