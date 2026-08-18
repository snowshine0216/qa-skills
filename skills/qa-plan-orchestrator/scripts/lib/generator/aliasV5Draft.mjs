// I/O: alias the v5 plan to drafts/qa_plan_phase4b_r1.md so Phase 4.5 can find it.
// Phase 7 owns root qa_plan_final.md — do not leave that as the only copy.
import { access, copyFile, mkdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'

export const V5_PHASE4B_ALIAS = 'drafts/qa_plan_phase4b_r1.md'

async function exists(path) {
  try { await access(path); return true } catch { return false }
}

async function v5PlanSource(runDir) {
  const refactored = join(runDir, 'qa_plan_refactored.md')
  if (await exists(refactored)) return refactored
  const final = join(runDir, 'qa_plan_final.md')
  if (await exists(final)) return final
  throw new Error('missing v5 plan to alias for Phase 4.5')
}

export async function aliasV5Draft({ featureId, runDir }) {
  const dest = join(runDir, V5_PHASE4B_ALIAS)
  if (!(await exists(dest))) {
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await copyFile(await v5PlanSource(runDir), dest)
  }
  const final = join(runDir, 'qa_plan_final.md')
  if (await exists(final)) await unlink(final)
  const state = await loadState(featureId, runDir)
  updateLatestDraftMetadata(state.task, V5_PHASE4B_ALIAS, 'phase4b')
  await saveState(state)
}
