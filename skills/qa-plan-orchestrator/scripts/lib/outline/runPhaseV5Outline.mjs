// I/O: the simplified-path v5-outline step (ADR 0037, issue #962). Runs
// between v5-analyze and v5-draft and settles the plan's structure before any
// scenario is written:
//   1. an existing plan_outline.md is RE-CHECKED, never regenerated (the
//      operator's edits are the answer to a gate halt);
//   2. otherwise a materialized outline-agent proposal is merged into the
//      code-built skeleton and written;
//   3. otherwise the outline agent is dispatched (SPAWN_MANIFEST).
// A clean outline continues without asking and records its hash; a problem is
// an operator-ask halt naming the outline path and each problem.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { loadState, saveState } from '../workflowState/runStateIO.mjs'
import { clearPhaseHalt, persistPhaseHalt } from '../workflowState/phaseHaltPersistence.mjs'
import { buildOutlineMarkdown } from './outlineMarkdown.mjs'
import { checkOutline, renderOutlineHalt } from './outlineGate.mjs'
import { collectOutlineEvidence } from './outlineEvidence.mjs'
import { OUTLINE_PHASE, OUTLINE_PROPOSAL_FILE, PLAN_OUTLINE_FILE, outlineTreeOptions } from './outlineContext.mjs'
import { buildOutlinePrompt } from './outlinePrompt.mjs'
import { runXfSelectionBeforeOutline } from '../xfAudit/xfSelectionBeforeOutline.mjs'

export const OUTLINE_GATE_EXIT_CODE = 11
export const OUTLINE_AGENT = 'qa-coverage-mapper'
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

async function materializeOutline({ featureId, runDir, task, outlinePath, env }) {
  const proposalPath = join(runDir, 'context', OUTLINE_PROPOSAL_FILE)
  await mkdir(join(runDir, 'context'), { recursive: true })
  const evidence = await collectOutlineEvidence({ runDir, featureId, env })
  const options = outlineTreeOptions(task)
  const { output } = await runSingleAgent(`plan-outline-${featureId}`,
    buildOutlinePrompt({ featureId, runDir, evidence, options, proposalPath }), proposalPath,
    { phaseId: OUTLINE_PHASE, runDir, agentName: OUTLINE_AGENT })
  let proposal
  try {
    proposal = JSON.parse(output)
  } catch {
    throw new Error(`OUTLINE_PROPOSAL_INVALID: ${proposalPath} is not valid JSON`)
  }
  await writeFile(outlinePath, buildOutlineMarkdown({ featureId, ...options, evidence, proposal }), 'utf8')
}

export async function runPhaseV5Outline(featureId, runDir, env = process.env, dependencies = {}) {
  const state = await loadState(featureId, runDir)
  const outlinePath = join(runDir, PLAN_OUTLINE_FILE)
  // #963: XF patterns are selected BEFORE the outline so they are planned items.
  if (!(await fileExists(outlinePath)) && state.task.generator === 'simplified') {
    await runXfSelectionBeforeOutline({ featureId, runDir, state, env, dependencies: dependencies.xf ?? {} })
  }
  if (!(await fileExists(outlinePath))) await materializeOutline({ featureId, runDir, task: state.task, outlinePath, env })
  const markdown = await readFile(outlinePath, 'utf8')
  const result = checkOutline(markdown, outlineTreeOptions(state.task))
  if (!result.ok) {
    const error = new Error(renderOutlineHalt({ outlinePath, problems: result.problems }))
    error.code = OUTLINE_GATE_EXIT_CODE
    await persistPhaseHalt({ featureId, runDir, phaseId: OUTLINE_PHASE, state, error })
    throw error
  }
  clearPhaseHalt({ phaseId: OUTLINE_PHASE, state })
  const approved = { path: outlinePath, sha256: sha256(markdown), approved_at: new Date().toISOString() }
  state.task.plan_outline = approved
  state.run.plan_outline_sha256 = approved.sha256
  state.task.current_phase = OUTLINE_PHASE
  state.task.overall_status = 'in_progress'
  await saveState(state)
  console.log('PHASE_V5_OUTLINE_COMPLETE')
}

/** Read the approved outline for later phases; null when the run has none. */
export async function readApprovedOutline(runDir, task = {}) {
  if (!task.plan_outline?.sha256) return null
  const markdown = await readFile(join(runDir, PLAN_OUTLINE_FILE), 'utf8')
  return { markdown, sha256: task.plan_outline.sha256, current: sha256(markdown) === task.plan_outline.sha256 }
}
