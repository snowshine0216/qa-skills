import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
import { validateShardReviewResult } from '../review/shardReviewResult.mjs'

export async function assertCheckpointReviewBindings(runDir, progress) {
  if (!progress.checkpointPresentation) return
  const knownShardIds = progress.shards.map((s) => s.id)
  for (const id of ['header', ...knownShardIds]) {
    const review = await readJson(join(runDir, 'reviews/test-plan', `${id}.json`), null)
    const shard = progress.shards.find((s) => s.id === id)
    const proof = validateShardReviewResult(review, { knownShardIds, shardUnitIds: shard?.unit_ids,
      checkpointPresentationSha256: progress.checkpointPresentationSha256 })
    if (!proof.ok || review.verdict !== 'PASS' || review.target.kind !== (id === 'header' ? 'header' : 'shard')
      || id !== 'header' && review.target.shard_id !== id) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  }
}
export async function assertCheckpointApproval(input, task, authority, progress) {
  const hash = task.user_plan_approved_snapshot_sha256
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  const path = join(input.runDir, 'derived', `test_progress.${hash}.md`)
  const presentationPath = join(input.runDir, 'derived', `checkpoints.${authority.checkpoint_presentation_sha256}.json`)
  for (const [file, expected] of [[path, hash], [presentationPath, authority.checkpoint_presentation_sha256]]) {
    const stat = await lstat(file).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    if (!stat?.isFile() || stat.isSymbolicLink() || sha256Bytes(await readFile(file)) !== expected) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  }
  const approved = await readFile(path, 'utf8')
  if (!approved.startsWith(`${progress.headerText.trimEnd()}\n\n`)
    || staticUnitBytes(approved) !== staticUnitBytes(progress.assembledText)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  await assertCheckpointReviewBindings(input.runDir, progress)
}

function staticUnitBytes(text) {
  const start = text.indexOf('<!-- unit: ')
  if (start < 0) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
  let section = null
  return text.slice(start).split('\n').map((line) => {
    const field = /^\*\*([^*]+):\*\*/.exec(line)
    if (field) section = field[1]
    if (section === 'Status' && field) return '**Status:** <runtime>'
    if (section === 'Setup') return line.replace(/^(\s*\d+\.\s*)\[[ xX!~]\]/, '$1[ ]')
    if (section === 'Checks') return line.replace(/^(- )\[[ xX!~]\]/, '$1[ ]')
    return line
  }).join('\n')
}
