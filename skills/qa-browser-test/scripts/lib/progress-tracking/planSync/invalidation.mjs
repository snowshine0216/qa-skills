import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { canonicalLeanJson } from '../../../../../../lib/canonical-json.mjs'
import { buildHeaderReviewRequest, buildLocalReviewRequest } from '../../review/reviewPromptBuilder.mjs'
import { headerApplicableRubrics, localApplicableRubrics } from '../../review/reviewRubrics.mjs'
import { resetStage } from '../../run-context/workflowState.mjs'
import { reviewResultSummaryFile } from '../../review/shardedReviewStage.mjs'
import { parseJson, optionalBytes } from './inputs.mjs'

function expectedReviews(progress, contract, strategyTestRunDir) {
  const common = { checkpointPresentation: progress.checkpointPresentation, manifest: contract.manifest, objects: contract.objects, strategyTestRunDir, headerText: progress.headerText }
  const header = buildHeaderReviewRequest({ ...common, envInfo: contract.envInfo, rubrics: headerApplicableRubrics() })
  return { header, ...Object.fromEntries(progress.shards.map((shard) => [shard.id,
    buildLocalReviewRequest({ ...common, shard: { id: shard.id, unitIds: shard.unit_ids, text: shard.text },
      parsedPlan: contract.parsedPlan, rubrics: localApplicableRubrics() })])) }
}

function matchingHashes(result, hashes) {
  return result?.input_hashes && canonicalLeanJson(result.input_hashes) === canonicalLeanJson(hashes)
}

async function staleReviewPaths(runDir, hashes) {
  const checks = await Promise.all(Object.entries(hashes).flatMap(([id, expected]) =>
    ['reviews/test-plan', '.staging/reviews/test-plan'].map(async (dir) => {
      const path = `${dir}/${id}.json`
      const bytes = await optionalBytes(join(runDir, path))
      if (!bytes) return null
      let result
      try { result = parseJson(bytes) } catch { return { path, id } }
      return matchingHashes(result, expected.inputHashes) ? null : { path, id }
    })))
  return checks.filter(Boolean)
}

async function existingPaths(runDir, paths) {
  const entries = await Promise.all(paths.map(async (path) => await optionalBytes(join(runDir, path)) ? path : null))
  return entries.filter(Boolean)
}

async function reviewControl(runDir, built) {
  const path = 'spawn_manifest_review.json'
  const bytes = await optionalBytes(join(runDir, path))
  if (!bytes) return { archive: [], replacements: {}, stale: false }
  let manifest
  try { manifest = parseJson(bytes) } catch { return { archive: [path], replacements: {}, stale: true } }
  const retained = manifest.requests?.filter((request) => built[request.target_id]?.prompt
    && request.dispatch?.args?.task === built[request.target_id].prompt) ?? []
  if (retained.length === manifest.requests?.length) return { archive: [], replacements: {}, stale: false }
  return { archive: [path], stale: true,
    replacements: retained.length ? { [path]: Buffer.from(JSON.stringify({ ...manifest, requests: retained }, null, 2) + '\n') } : {} }
}

export async function invalidateStaleArtifacts(runDir, { progress, contract, snapshot, task }) {
  const run = parseJson(await optionalBytes(join(runDir, 'run.json'))) ?? {}
  const hashes = expectedReviews(progress, contract, run.strategy_test_run_dir)
  const stale = await staleReviewPaths(runDir, hashes)
  const canonicalMissing = await Promise.all(Object.keys(hashes).map((id) => optionalBytes(join(runDir, 'reviews/test-plan', `${id}.json`))))
  const controls = await reviewControl(runDir, hashes)
  const reviewStale = stale.length > 0 || controls.stale || task.stages.review?.status === 'completed' && canonicalMissing.some((value) => !value)
  const summary = reviewStale ? await existingPaths(runDir, [relative(runDir, reviewResultSummaryFile(runDir))]) : []
  const approvalPaths = ['user_approval_result.json', 'spawn_manifest_user_approval.json',
    'user_feedback_scope_result.json', 'spawn_manifest_user_feedback_scope.json']
  const approvals = await existingPaths(runDir, approvalPaths)
  const staleApprovals = []
  for (const path of approvals) {
    let result
    try { result = parseJson(await readFile(join(runDir, path))) } catch { /* malformed is stale */ }
    if (reviewStale || result?.snapshot_sha256 !== snapshot.sha256) staleApprovals.push(path)
  }
  const approvalStale = reviewStale || staleApprovals.length > 0
    || task.user_plan_approved_snapshot_sha256 && task.user_plan_approved_snapshot_sha256 !== snapshot.sha256
  const reviewedTask = reviewStale ? resetStage(task, 'review') : task
  const reset = approvalStale ? resetStage(reviewedTask, 'user_plan_approval') : reviewedTask
  const { user_plan_approved_snapshot_sha256: oldDigest, user_plan_approved_checkpoint_presentation_sha256: oldPresentation, ...withoutApproval } = reset
  const nextTask = approvalStale ? withoutApproval : reset
  return { task: nextTask, archive: [...stale.map((entry) => entry.path), ...summary, ...controls.archive, ...staleApprovals],
    replacements: controls.replacements, staleReviews: stale.length, staleApprovals: staleApprovals.length }
}
