// I/O: alias the v5 plan to drafts/qa_plan_phase4b_r1.md so Phase 4.5 can find it.
// Phase 7 owns root qa_plan_final.md — do not leave that as the only copy.
import { access, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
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
  return null
}

async function stampAliasMetadata({ featureId, runDir }) {
  const state = await loadState(featureId, runDir)
  updateLatestDraftMetadata(state.task, V5_PHASE4B_ALIAS, 'phase4b')
  await saveState(state)
}

async function copySourceOntoAlias(source, dest) {
  const sourceBytes = await readFile(source)
  await writeFileAtomic(dest, sourceBytes)
  return sourceBytes
}

async function destMatchesSource(dest, sourceBytes) {
  if (!(await exists(dest))) return false
  return Buffer.compare(await readFile(dest), sourceBytes) === 0
}

export async function aliasV5Draft({ featureId, runDir }) {
  const dest = join(runDir, V5_PHASE4B_ALIAS)
  const source = await v5PlanSource(runDir)
  if (!source) {
    if (await exists(dest)) {
      await stampAliasMetadata({ featureId, runDir })
      return
    }
    throw new Error('missing v5 plan to alias for Phase 4.5')
  }
  const sourceBytes = await copySourceOntoAlias(source, dest)
  const final = join(runDir, 'qa_plan_final.md')
  if (await exists(final) && await destMatchesSource(dest, sourceBytes)) await unlink(final)
  await stampAliasMetadata({ featureId, runDir })
}
