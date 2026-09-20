import { join } from 'node:path'
import { freezeBuffer } from './evidenceBuffers.mjs'
import { digest, readJsonBytes, writeJsonAtomic } from './io.mjs'
import { readRootRelative } from './safeRootRead.mjs'

export async function stageOriginalPlanForReviewer(outputDir) {
  const state = await readJsonBytes(join(outputDir, 'replay_state.json'), 'replay state')
  const source = state.value?.reviewer_source
  if (state.value?.schema !== 'qa-plan-review-replay-state/v1'
    || state.value?.phase !== 'draft-dispatch-ready'
    || typeof source?.root !== 'string' || typeof source?.path !== 'string'
    || typeof source?.sha256 !== 'string') throw new Error('REPLAY_STATE_INVALID')
  const bytes = await readRootRelative(source.root, source.path, 'original reviewer plan')
  if (digest(bytes) !== source.sha256) throw new Error('ORIGINAL_PLAN_DRIFT')
  const reviewerDir = join(outputDir, 'reviewer')
  const copied = await freezeBuffer(outputDir, 'reviewer/original-plan.md', bytes, 'original reviewer plan destination')
  const manifest = {
    schema: 'qa-plan-review-replay-reviewer-evidence/v1',
    original_plan: { path: 'original-plan.md', sha256: copied.sha256 },
  }
  await writeJsonAtomic(join(reviewerDir, 'evidence-manifest.json'), manifest)
  return manifest
}
