import { loadReviewedFixtureInputs, captureReviewedFixtureInputs } from '../review/reviewedFixtureInputs.mjs'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { isFenceDelimiter, isSectionHeader, isBlockTerminator, V2_SECTION_KEYS } from './progressGrammar.mjs'
import { resolveValidationContext } from './progressContext.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { buildLocalReviewInputHashes, buildHeaderReviewInputHashes } from '../review/reviewPromptBuilder.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../review/reviewRubrics.mjs'
import { validateShardReviewResult } from '../review/shardReviewResult.mjs'

// Approval checks exact live review bytes. Admission checks the exact immutable
// reviewed bytes and separately proves live static content still matches them.
export async function assertCheckpointReviewBindings(runDir, progress, { validationContext, admitted = false } = {}) {
  if (!progress.checkpointPresentation) return
  const context = await resolveValidationContext(runDir, validationContext)
  const fixtures = await loadReviewedFixtureInputs(runDir, context.objectsAggregate, progress.checkpointPresentation, context.coverageManifest, { admitted })
  const common = { headerText: progress.headerText, manifest: context.coverageManifest,
    parsedPlan: parseQaPlan(context.sourcePlanBytes.toString('utf8')), envInfo: context.envInfo,
    ...fixtures, checkpointPresentation: progress.checkpointPresentation }
  const knownShardIds = progress.shards.map((s) => s.id)
  for (const id of ['header', ...knownShardIds]) {
    const review = await readJson(join(runDir, 'reviews/test-plan', `${id}.json`), null)
    const shard = progress.shards.find((s) => s.id === id)
    const proof = validateShardReviewResult(review, { knownShardIds, shardUnitIds: shard?.unit_ids,
      checkpointPresentationSha256: progress.checkpointPresentationSha256 })
    if (!proof.ok || review.verdict !== 'PASS' || review.target.kind !== (id === 'header' ? 'header' : 'shard')
      || id !== 'header' && review.target.shard_id !== id) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
    const text = shard && (admitted || sha256Bytes(shard.text) !== review.input_hashes.target_sha256)
      ? await verifiedSnapshot(runDir, 'reviewed_progress_shard', review.input_hashes.target_sha256, 'md') : shard?.text
    if (shard && normalizeRuntimeFields(text) !== normalizeRuntimeFields(shard.text)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
    const expected = shard ? buildLocalReviewInputHashes({ ...common,
      shard: { id, unitIds: shard.unit_ids, text }, rubrics: localApplicableRubrics() })
      : buildHeaderReviewInputHashes({ ...common, rubrics: headerApplicableRubrics() })
    if (Object.keys(expected).some((key) => review.input_hashes[key] !== expected[key])) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  }
  return fixtures
}

// Immutable raw targets retain the review's exact target hash despite runtime
// glyph/Status projections. Their static content must also match the approved
// aggregate, checked below; a new target can never authorize a stale snapshot.
export async function captureCheckpointReviewBindings(runDir, progress, validationContext) {
  const fixtures = await assertCheckpointReviewBindings(runDir, progress, { validationContext })
  if (!progress.checkpointPresentation) return
  await captureReviewedFixtureInputs(runDir, fixtures, progress.checkpointPresentation)
  for (const shard of progress.shards) {
    const review = await readJson(join(runDir, 'reviews/test-plan', `${shard.id}.json`), null)
    if (sha256Bytes(shard.text) !== review.input_hashes.target_sha256) continue
    await materializeDerivedSnapshot({ runDir, stem: 'reviewed_progress_shard', extension: 'md', bytes: shard.text })
  }
}
async function verifiedSnapshot(runDir, stem, hash, extension) {
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  const path = join(runDir, 'derived', `${stem}.${hash}.${extension}`)
  const stat = await lstat(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (!stat?.isFile() || stat.isSymbolicLink()) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  const bytes = await readFile(path, 'utf8')
  if (sha256Bytes(bytes) !== hash) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  return bytes
}
export async function assertCheckpointApproval(input, task, authority, progress) {
  if (task.user_plan_approved_checkpoint_presentation_sha256 !== authority.checkpoint_presentation_sha256
    || task.stages?.review?.status !== 'completed') throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  const approved = await verifiedSnapshot(input.runDir, 'test_progress', task.user_plan_approved_snapshot_sha256, 'md')
  await verifiedSnapshot(input.runDir, 'checkpoints', authority.checkpoint_presentation_sha256, 'json')
  if (!approved.startsWith(`${progress.headerText.trimEnd()}\n\n`)
    || staticUnitBytes(approved) !== staticUnitBytes(progress.assembledText)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  await assertCheckpointReviewBindings(input.runDir, progress, { validationContext: input.validationContext, admitted: true })
}

function staticUnitBytes(text) {
  const start = text.indexOf('<!-- unit: ')
  if (start < 0) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  return normalizeRuntimeFields(text.slice(start))
}
function normalizeRuntimeFields(text) {
  let section = null
  let inFence = false
  return text.split('\n').map((line) => {
    const fence = isFenceDelimiter(line)
    if (fence) inFence = !inFence
    if (inFence || fence) return line
    if (isBlockTerminator(line) || /^<!-- unit: \S+ -->$/.test(line)) section = null
    const field = isSectionHeader(line, V2_SECTION_KEYS)
    if (field) section = field
    if (field === 'Status') return '**Status:** <runtime>'
    if (section === 'Setup') return line.replace(/^(\s*\d+\.\s*)\[[ xX!~]\]/, '$1[ ]')
    if (section === 'Checks') return line.replace(/^(- )\[[ xX!~]\]/, '$1[ ]')
    return line
  }).join('\n')
}
