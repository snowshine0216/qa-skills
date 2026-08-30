// I/O: alias the v5 plan to drafts/qa_plan_phase4b_r1.md so Phase 4.5 can find it.
// Phase 7 owns root qa_plan_final.md — do not leave that as the only copy.
import { access, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { updateLatestDraftMetadata } from '../workflowState/draftDiscovery.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { stripTrailingUsageSection } from './stripTrailingUsageSection.mjs'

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
  updateLatestDraftMetadata(state.task, V5_PHASE4B_ALIAS, 'phase4b', { stampRound: false })
  await saveState(state)
}

async function copySourceOntoAlias(source, dest) {
  const destText = stripTrailingUsageSection(await readFile(source, 'utf8'))
  await writeFileAtomic(dest, destText)
  return destText
}

async function destMatchesText(dest, text) {
  if (!(await exists(dest))) return false
  return (await readFile(dest, 'utf8')) === text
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
  const destText = await copySourceOntoAlias(source, dest)
  const final = join(runDir, 'qa_plan_final.md')
  if (await exists(final) && await destMatchesText(dest, destText)) await unlink(final)
  await stampAliasMetadata({ featureId, runDir })
}
