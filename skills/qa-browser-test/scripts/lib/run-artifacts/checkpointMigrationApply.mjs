import { readFile, lstat, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration, recoverCheckpointGeneration } from '../progress-tracking/presentationPublication.mjs'
import { validateProgressReplacement } from '../progress-tracking/progressStore.mjs'
import { captureMigrationInputs, migrationInputsEqual, readMigrationJson, safePath } from './checkpointMigrationFiles.mjs'
import { convertCheckpointSemanticReview } from './checkpointMigrationReview.mjs'
import { loadMigrationBaseline, migrationCandidateFiles } from './checkpointMigrationCandidate.mjs'

const stale = () => { throw checkpointError('CHECKPOINT_GENERATION_STALE') }
async function revalidateExternalInputs(receipt, baseline = false) {
  for (const ref of [...Object.values(receipt.external_inputs), ...(baseline ? receipt.baseline_inputs : [])]) {
    if (sha256Bytes(await readFile(await safePath(ref.path))) !== ref.sha256) stale()
  }
}
async function assertCandidateBytes(directory, baseline, context, presentation) {
  const files = migrationCandidateFiles(baseline, context, presentation)
  const expected = { 'manifest.json': files.descriptorBytes, 'header.md': files.headerBytes, 'checkpoints.json': files.checkpointBytes,
    ...Object.fromEntries(files.shards.map((shard) => [`shards/${shard.file}`, shard.bytes])) }
  for (const [name, bytes] of Object.entries(expected)) {
    if (!(await readFile(join(directory, name))).equals(Buffer.from(bytes))) stale()
  }
}
function receiptShape(receipt, path, runDir) {
  if (receipt.schema !== 'qa-browser-checkpoint-migration/v1' || receipt.source !== runDir
    || receipt.destination !== dirname(path) || dirname(receipt.destination) !== dirname(runDir)
    || receipt.publication_state !== 'preview' || !receipt.input_file_digests || !receipt.external_inputs
    || !Array.isArray(receipt.baseline_inputs)) stale()
  if (receipt.apply_ready !== true || receipt.baseline !== 'current_live' || receipt.adoption_blockers?.length) throw checkpointError('CHECKPOINT_MIGRATION_ADOPTION_BLOCKED')
}
async function repeatedPublication(runDir, receipt, archiveRoot) {
  if (await checkpointGenerationFingerprint(join(runDir, 'test_progress')) !== receipt.candidate_generation) return false
  await safePath(archiveRoot, { missing: true })
  const archives = await readdir(archiveRoot).catch((error) => { if (error.code === 'ENOENT') return []; throw error })
  const old = await Promise.all(archives.map((name) => checkpointGenerationFingerprint(join(archiveRoot, name, 'test_progress')).catch(() => null)))
  if (!old.includes(receipt.current_generation)) stale()
  const current = await captureMigrationInputs(runDir)
  for (const [path, digest] of Object.entries(receipt.input_file_digests)) {
    if (path === 'task.json' || path.startsWith('test_progress/') || path === 'derived') continue
    if (path === 'derived/' && current[path] !== digest) continue
    if (current[path] !== digest) stale()
  }
  return true
}

export async function applyMigration(runDir, options, loadContext) {
  runDir = await safePath(runDir)
  await assertProgressRecoveryClear(runDir)
  const path = await safePath(options.candidate)
  const receipt = await readMigrationJson(path, 'CHECKPOINT_GENERATION_STALE')
  receiptShape(receipt, path, runDir)
  await safePath(receipt.destination)
  await revalidateExternalInputs(receipt)
  const context = await loadContext(runDir, { configRoot: receipt.config_root })
  const presentation = await readMigrationJson(receipt.external_inputs.presentation.path, 'CHECKPOINT_PRESENTATION_UNSUPPORTED')
  const semantic = await convertCheckpointSemanticReview(receipt.external_inputs.review.path, presentation, context)
  if (sha256Bytes(canonicalLeanJson(semantic)) !== receipt.semantic_review_sha256) stale()
  const validationContext = { ...context, checkpointPresentation: presentation }
  const stagedDirectory = join(receipt.destination, 'test_progress')
  await validateProgressReplacement(stagedDirectory, validationContext)
  if (await checkpointGenerationFingerprint(stagedDirectory) !== receipt.candidate_generation) stale()
  const archiveRoot = join(runDir, 'archive', `checkpoint-presentation-${sha256Bytes(canonicalLeanJson(receipt))}`)
  if (await repeatedPublication(runDir, receipt, archiveRoot)) return { publication_state: 'already_published', generation: receipt.candidate_generation }
  const archiveDirectory = join(archiveRoot, randomUUID())
  const baseline = await loadMigrationBaseline(runDir)
  await assertCandidateBytes(stagedDirectory, baseline, context, presentation)
  const revalidate = async () => {
    await assertProgressRecoveryClear(runDir)
    if (!migrationInputsEqual(receipt.input_file_digests, await captureMigrationInputs(runDir))) stale()
    await revalidateExternalInputs(receipt, true)
    await assertCandidateBytes(stagedDirectory, baseline, context, presentation)
  }
  const published = await publishCheckpointGeneration(runDir, { stagedDirectory, archiveDirectory, validationContext,
    expectedCurrentGeneration: receipt.current_generation, revalidate, recoveryExternal: receipt.external_inputs,
    recoveryFences: Object.fromEntries(Object.entries(receipt.input_file_digests).filter(([path]) =>
      path !== 'task.json' && !path.startsWith('test_progress/') && !['derived', 'derived/', 'checkpoint_generation_recovery.json'].includes(path))) }, { faultPoint: options.faultPoint })
  return { publication_state: 'published', generation: published.generation, snapshot: { path: published.snapshot.path, sha256: published.snapshot.sha256 },
    archive_directory: published.archiveDirectory, executable_ready: false }
}

export async function recoverMigration(runDir, options, loadContext) {
  runDir = await safePath(runDir)
  const sync = await lstat(join(runDir, 'sync_plan_recovery.json')).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (sync) throw checkpointError('SYNC_RECOVERY_REQUIRED')
  const context = await loadContext(runDir, options)
  return recoverCheckpointGeneration(runDir, { validationContext: context,
    revalidate: (intent) => revalidateExternalInputs({ external_inputs: intent.recovery_external ?? {}, baseline_inputs: [] }) })
}
