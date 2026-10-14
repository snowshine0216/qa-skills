// I/O: the outline lock at the v5 draft/refactor boundary (ADR 0037, #964).
//   - Drafting receives the approved outline (appended to the prompt).
//   - A draft whose tree differs from the outline is redone ONCE automatically
//     (output set aside, the same request redispatched); a second identical
//     mismatch is a Stall (#958).
//   - A refactor that changes the tree is refused; the previous draft is kept.
import { appendFile, readFile, rename } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'
import { runSingleAgent } from '../spawnAgents.mjs'
import { agentNameForPhase } from '../spawn/agentNames.mjs'
import { lockError, lockProblemIds, outlineLockProblems, readLockedOutline } from '../outline/outlineLock.mjs'
import { recordFailedAttempt, clearStall } from '../stall/stallRule.mjs'

const OUTLINE_MARK = 'Approved outline contract (ADR 0037):'
const LOCKED_ACTIONS = new Set(['draft', 'refactor'])
const PHASE_FOR_ACTION = { draft: 'phase_v5_draft', refactor: 'phase_v5_refactor' }

export async function appendOutlineContract(runDir, pending) {
  if (!LOCKED_ACTIONS.has(pending?.action) || !pending?.prompt_path) return
  const task = await readJson(join(runDir, 'task.json'), {})
  const outline = await readLockedOutline(runDir, task)
  if (outline === null) return
  const current = await readFile(pending.prompt_path, 'utf8')
  if (current.includes(OUTLINE_MARK)) return
  await appendFile(pending.prompt_path, [
    '', '', OUTLINE_MARK,
    `The plan outline at ${task.plan_outline.path} is approved and LOCKED. Use exactly its top layers and subcategories, in its order,`,
    'and write scenarios ONLY into those subcategories. Do not add, rename, merge, split or reorder a layer or subcategory;',
    'a layer the outline marks "Not applicable: <reason>" keeps that line. Use the outline\'s shared setups and evidence placement.',
    '', outline, '',
  ].join('\n'), 'utf8')
}

async function redispatchDraft({ runDir, pending, problems, attempt }) {
  await rename(pending.output_path, `${pending.output_path}.outline-mismatch-${attempt}`)
  await appendFile(pending.prompt_path, [
    '', '', `Outline lock: the previous draft's tree did not match the approved outline. Fix exactly these:`,
    ...problems.map((p) => `- ${p.message}`), '',
  ].join('\n'), 'utf8')
  const prompt = await readFile(pending.prompt_path, 'utf8')
  return runSingleAgent(pending.action, prompt, pending.output_path, {
    phaseId: PHASE_FOR_ACTION.draft, runDir, agentName: agentNameForPhase(PHASE_FOR_ACTION.draft),
  })
}

/** Enforce the lock on a completed draft/refactor output before it is accepted. */
export async function enforceV5OutlineLock({ runDir, action }) {
  if (!LOCKED_ACTIONS.has(action)) return
  const task = await readJson(join(runDir, 'task.json'), {})
  const outline = await readLockedOutline(runDir, task)
  const pending = task.pending_action
  if (outline === null || !pending?.output_path) return
  const problems = outlineLockProblems(await readFile(pending.output_path, 'utf8'), outline)
  const phaseId = PHASE_FOR_ACTION[action]
  if (problems.length === 0) {
    await clearStall({ runDir, phaseId })
    return
  }
  if (action === 'refactor') {
    await rename(pending.output_path, `${pending.output_path}.outline-refused`)
    throw lockError({ phaseId, outlinePath: task.plan_outline.path, problems, detail: 'The refactor output was refused and set aside; the previous draft is kept.' })
  }
  const stall = await recordFailedAttempt({
    runDir, phaseId, reasonCode: 'PLAN_TREE_OUTLINE_MISMATCH', ids: lockProblemIds(problems),
    question: `The redrafted plan still does not match the approved outline (${task.plan_outline.path}). Should the outline change, or which drafted layers/subcategories must be fixed?`,
  })
  if (stall) throw stall
  await redispatchDraft({ runDir, pending, problems, attempt: Date.now() })
}
