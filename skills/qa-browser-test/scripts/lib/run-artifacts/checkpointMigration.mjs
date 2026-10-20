import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError, checkpointPresentationSha256, createCheckpointPresentation } from '../test-plan/checkpointPresentation.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { resolveValidationContext } from '../progress-tracking/progressContext.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { stageProgressReplacement } from '../progress-tracking/progressStore.mjs'
import { assertProgressRecoveryClear } from '../progress-tracking/progressRecovery.mjs'
import { checkpointGenerationFingerprint } from '../progress-tracking/presentationPublication.mjs'
import { captureMigrationInputs, migrationInputsEqual, readMigrationJson, reserveMigrationOutput, safePath } from './checkpointMigrationFiles.mjs'
import { loadMigrationBaseline, stageMigrationCandidate, compareMigrationHistory } from './checkpointMigrationCandidate.mjs'
import { convertCheckpointSemanticReview } from './checkpointMigrationReview.mjs'
import { applyMigration, recoverMigration } from './checkpointMigrationApply.mjs'
import { assertMigrationHistory, inspectLiveMigrationShape } from './checkpointMigrationHistory.mjs'
import { legacyObjectsManifestFile } from '../object-provisioning/objectsRepository.mjs'

export const applyCheckpointMigration = (runDir, options) => applyMigration(runDir, options, migrationContext)
export const recoverCheckpointMigration = (runDir, options = {}) => recoverMigration(runDir, options, migrationContext)

const COPY_INPUTS = ['context', 'coverage_execution_manifest.json', 'execution_scope.json', 'objects_to_create', 'task.json', 'run.json', 'events.jsonl', 'scenarios', 'objects', 'screenshots']
async function copyPreviewInputs(runDir, output, captured) {
  for (const path of [...COPY_INPUTS, basename(legacyObjectsManifestFile(runDir))]) {
    if (captured[path] || captured[`${path}/`]) await cp(join(runDir, path), join(output, path), { recursive: true, errorOnExist: true, force: false })
  }
}
async function liveDisposition(runDir, context, historical) {
  try {
    await readProgress(runDir, context)
    return historical ? [{ code: 'CHECKPOINT_MIGRATION_HISTORICAL_ONLY', gate: 'live_adoption' }] : []
  } catch (error) {
    if (!historical) throw checkpointError(error.code ?? 'CHECKPOINT_MIGRATION_BASELINE_INVALID')
    return [{ code: error.code ?? 'CHECKPOINT_MIGRATION_BASELINE_INVALID', gate: 'live_adoption' },
      { code: 'CHECKPOINT_MIGRATION_LIVE_SOURCE_SCOPE_REVIEW_REQUIRED', gate: 'live_adoption' }]
  }
}
function countsFor(manifest, progress) {
  const count = (rows, key) => rows.reduce((out, row) => ({ ...out, [row[key]]: (out[row[key]] ?? 0) + 1 }), {})
  const checks = progress.parsed.scenarios.flatMap((unit) => unit.checks)
  return { units: progress.parsed.scenarios.length, checks: checks.length, by_kind: count(manifest.checks, 'check_kind'),
    by_depth: count(manifest.execution_units, 'coverage_depth'), by_status: count(checks, 'status') }
}
export async function migrationContext(runDir, options = {}) {
  const context = await resolveValidationContext(runDir, { planAccessOptions: options.configRoot ? { root: options.configRoot } : undefined }).catch((error) => {
    if (/^(?:Missing required config:|PLAN_ACCESS_)/.test(error.message ?? '')) throw checkpointError('CHECKPOINT_MIGRATION_DISPLAY_CONTEXT_REQUIRED')
    throw error
  })
  const sourcePlanBytes = await readFile(join(runDir, 'context/qa_plan_input.md'))
  return { ...context, sourcePlanBytes, sourcePlanSha256: sha256Bytes(sourcePlanBytes), parsedPlan: parseQaPlan(sourcePlanBytes.toString('utf8')) }
}

export async function previewCheckpointMigration(inputRunDir, options) {
  const runDir = await safePath(inputRunDir)
  await assertProgressRecoveryClear(runDir)
  const captured = await captureMigrationInputs(runDir)
  const context = await migrationContext(runDir, options)
  const supplied = await readMigrationJson(options.presentation, 'CHECKPOINT_PRESENTATION_UNSUPPORTED')
  const presentation = createCheckpointPresentation({ manifest: context.coverageManifest, parsedPlan: context.parsedPlan, sourcePlanSha256: context.sourcePlanSha256, entries: supplied.entries })
  if (canonicalLeanJson(presentation) !== canonicalLeanJson(supplied)) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  const semanticReview = await convertCheckpointSemanticReview(options.reviewArtifact, presentation, context)
  const historicalOriginals = options.historicalOriginals ? await safePath(options.historicalOriginals) : null
  const baseline = await loadMigrationBaseline(runDir, historicalOriginals)
  const adoptionBlockers = await liveDisposition(runDir, context, baseline.historical)
  const output = await reserveMigrationOutput(runDir, options.output)
  try {
    const baselineDirectory = join(output, '.historical-baseline')
    const before = await stageProgressReplacement(baselineDirectory, baseline, context)
    await assertMigrationHistory(runDir, before)
    const { progress, header, humanReferences } = await stageMigrationCandidate(join(output, 'test_progress'), baseline, context, presentation)
    const comparison = compareMigrationHistory(before, progress, captured)
    await copyPreviewInputs(runDir, output, captured)
    await readProgress(output, { ...context, checkpointPresentation: presentation })
    if (!migrationInputsEqual(captured, await captureMigrationInputs(runDir))) throw checkpointError('CHECKPOINT_GENERATION_STALE')
    await rm(baselineDirectory, { recursive: true })
    const generation = await checkpointGenerationFingerprint(join(output, 'test_progress'))
    const receipt = { schema: 'qa-browser-checkpoint-migration/v1', source: runDir, destination: output,
      baseline: baseline.historical ? 'verified_historical_originals' : 'current_live', apply_ready: adoptionBlockers.length === 0,
      publication_state: 'preview', coverage_manifest_content_hash: context.coverageManifest.content_hash,
      source_plan_sha256: context.sourcePlanSha256, input_file_digests: captured,
      external_inputs: { presentation: { path: await safePath(options.presentation), sha256: sha256Bytes(await readFile(options.presentation)) },
        review: { path: await safePath(options.reviewArtifact), sha256: semanticReview.review_artifact_sha256 },
        ...Object.fromEntries(semanticReview.input_files.map((ref, i) => [`semantic_evidence_${i}`, ref])),
        ...(historicalOriginals ? { historical_originals: { path: historicalOriginals, sha256: sha256Bytes(await readFile(historicalOriginals)) } } : {}) },
      baseline_inputs: baseline.inputs, current_generation: await checkpointGenerationFingerprint(join(runDir, 'test_progress')),
      current_live: await inspectLiveMigrationShape(runDir, baseline.descriptor),
      candidate_generation: generation, old_presentation: null, new_presentation: { sha256: checkpointPresentationSha256(presentation) },
      old_snapshot: { sha256: sha256Bytes(before.assembledText) }, new_snapshot: { sha256: sha256Bytes(progress.assembledText) },
      comparison, header, human_references: humanReferences, counts: countsFor(context.coverageManifest, progress), validation: { ok: true, complete_staged_tree: true },
      semantic_review_sha256: sha256Bytes(canonicalLeanJson(semanticReview)), readiness_blockers: semanticReview.readiness_blockers,
      adoption_blockers: adoptionBlockers, executable_ready: false, config_root: options.configRoot ?? null,
      changed_paths: ['test_progress/manifest.json', 'test_progress/header.md', 'test_progress/checkpoints.json', ...baseline.shards.map((shard) => `test_progress/shards/${shard.file}`)] }
    await writeFile(join(output, 'semantic-review-conversion.json'), canonicalLeanJson(semanticReview), { flag: 'wx' })
    await writeFile(join(output, 'checkpoint-migration.json'), canonicalLeanJson(receipt), { flag: 'wx' })
    return receipt
  } catch (error) {
    await rm(output, { recursive: true, force: true })
    throw error
  }
}
