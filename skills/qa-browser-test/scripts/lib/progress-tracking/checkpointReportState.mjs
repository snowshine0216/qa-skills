import { readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { resetStage } from '../run-context/workflowState.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { readProgressOrNull } from './progressRead.mjs'

const stale = () => Object.assign(new Error('FINAL_REPORT_INPUT_STALE: checkpoint publication requires current execution credit'), { code: 'FINAL_REPORT_INPUT_STALE' })

function requiresReplay(parsed, scenarios) {
  const historical = new Map((scenarios || []).map((unit) => [unit.id, unit.status]))
  return (parsed?.scenarios || []).some((unit) => unit.credit_status === 'pending' && (
    historical.get(unit.id) === 'pass' || unit.checks.some((check) =>
      ['unknown', 'mismatch'].includes(check.presentation_compatibility) && check.credit_status === 'pending')
  ))
}

// Reused reports are read artifacts, not completion authority for a new publication.
// Keep pre-presentation runs' completed shortcut, and preserve old report bytes in
// the existing immutable snapshot repository before requesting a replacement.
export async function prepareCheckpointReportState(state, { runDir }) {
  const disk = await readJson(join(runDir, 'task.json'), null)
  if ((disk?.checkpoint_publication_id ?? null) !== (state.task.checkpoint_publication_id ?? null)) throw stale()
  const id = state.task.checkpoint_publication_id
  if (!id && !state.task.user_plan_approved_checkpoint_presentation_sha256) return state
  const progress = await readProgressOrNull(runDir)
  if (requiresReplay(progress?.parsed, state.task.scenarios)) throw stale()
  if (id && (state.task.stages.review?.status !== 'completed' || state.task.stages.user_plan_approval?.status !== 'completed'
    || !['completed', 'skipped'].includes(state.task.stages.execution?.status))) throw stale()
  if (progress?.checkpointPresentation && state.task.user_plan_approved_checkpoint_presentation_sha256 !== progress.checkpointPresentationSha256) throw stale()
  if (!id || state.task.final_report_checkpoint_publication_id === id) return state
  const path = join(runDir, 'final_report.md')
  const bytes = await readFile(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (bytes !== null) {
    const text = bytes.toString('utf8')
    if (!Buffer.from(text).equals(bytes)) throw stale()
    await materializeDerivedSnapshot({ runDir, stem: 'final_report', extension: 'md', bytes: text })
    await unlink(path)
  }
  return { ...state, task: { ...resetStage(state.task, 'final_report'), final_report_checkpoint_publication_id: id } }
}
