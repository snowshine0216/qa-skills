// Post-publish re-entry (ADR 0037, issue #966). Phase 7 and every --refine
// commit record the published qa_plan_final.md hash in task.json. The re-entry
// command (--refine) refuses a qa_plan_final.md whose hash no longer matches —
// the file was changed outside the command — and re-runs the shared layer-tree
// check (against the approved outline when the run has one, the canonical
// layers otherwise) before it rewrites the plan.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PLAN_TREE_INVALID_EXIT, PLATFORM_FIX, assertPlanTree, parsePlanTree, publishTreeOptions } from '../layeringContracts/planTreeCheck.mjs'
import { buildCanonicalCompletenessContext } from '../postValidate/featureClassificationContext.mjs'
import { assertOutlineLock } from '../outline/outlineLock.mjs'

export const PUBLISHED_PLAN_MODIFIED = 'PUBLISHED_PLAN_MODIFIED'
export const PUBLISHED_PLAN_MODIFIED_EXIT = 13
export const PUBLISHED_PLAN_UNRECORDED = 'WARN_PUBLISHED_PLAN_UNRECORDED'

export const planSha256 = (content) => createHash('sha256').update(String(content), 'utf8').digest('hex')

/** Pure: the task with the published plan's path and hash recorded. */
// `platformGrace` marks a hash first recorded through the pre-#966 path
// (WARN_PUBLISHED_PLAN_UNRECORDED): the next --refine warns on a missing
// Platform instead of refusing, then a normal record clears the grace.
export function withPublishedPlan(task, finalPath, content, now = new Date(), { platformGrace = false } = {}) {
  return { ...task, published_plan: { path: finalPath, sha256: planSha256(content), published_at: now.toISOString(), ...(platformGrace ? { platform_grace: true } : {}) } }
}

export const PLATFORM_GRACE_WARNING = 'WARN_PLATFORM_MIGRATION_GRACE'

/** Pure: null when `content` matches the recorded hash (or none is recorded), else the refusal error. */
export function publishedPlanMismatch(task, finalPath, content) {
  const recorded = task?.published_plan?.sha256
  if (!recorded || planSha256(content) === recorded) return null
  const error = new Error([
    `${PUBLISHED_PLAN_MODIFIED}: ${finalPath} was modified outside the re-entry command (hash ${planSha256(content).slice(0, 12)} != recorded ${recorded.slice(0, 12)}).`,
    'Post-publish changes must re-enter through `run.sh --refine <ISSUE_KEY>` so the layer-tree and phase 7 gates re-run.',
    'Restore the published plan (an archived qa_plan_final_*.md copy) and supply the change as evidence, then re-run --refine.',
  ].join('\n'))
  error.code = PUBLISHED_PLAN_MODIFIED_EXIT
  error.planPath = finalPath
  return error
}

/** I/O: throw when the run's qa_plan_final.md differs from the recorded published hash. */
export async function assertPublishedPlanUnmodified(runDir, content) {
  let task = null
  try { task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')) } catch { return }
  const error = publishedPlanMismatch(task, join(runDir, 'qa_plan_final.md'), content)
  if (error) throw error
}

/** I/O: the shared publish tree gate (canonical layers + the approved outline when the run has one). */
export async function assertPublishTree({ runDir, task, content, phaseId, detail, platformGrace = false }) {
  const options = publishTreeOptions(task, buildCanonicalCompletenessContext(task).skipLayers)
  if (platformGrace && options.requirePlatform && !parsePlanTree(content).some((node) => node.layer === 'Platform')) {
    console.warn(`${PLATFORM_GRACE_WARNING}: ${join(runDir, 'qa_plan_final.md')} has no Platform layer. This --refine is the plan's one migration grace after #966 and passes;${PLATFORM_FIX} The next --refine refuses it (PLAN_TREE_INVALID, exit 14).`)
    options.requirePlatform = false
  }
  assertPlanTree(content, options)
  await assertOutlineLock({ runDir, task, content, phaseId, detail })
}

/** Pure: top layers of the published plan that `content` no longer has. */
export function droppedLayers(published, content) {
  const kept = new Set(parsePlanTree(content).map((node) => node.layer))
  return parsePlanTree(published).map((node) => node.layer).filter((layer) => !kept.has(layer))
}

// Column-0 bullets anywhere in the document. --refine appends a brand-new
// category at the end of the plan, which can land below a `##` section the
// tree parser stops at; this catches such an added top layer too.
const topBullets = (content) => String(content ?? '').split('\n')
  .map((line) => /^[-*]\s+(.*\S)\s*$/.exec(line)?.[1]).filter(Boolean)

/** Pure: column-0 entries `content` adds that the published plan does not have. */
export function addedTopLayers(published, content) {
  const before = new Set(topBullets(published))
  return [...new Set(topBullets(content))].filter((title) => !before.has(title))
}

/**
 * I/O: the gates a re-entry must pass before rewriting the plan — the shared
 * layer-tree check phase 7 runs (canonical layers; the approved outline when
 * the run has one), plus no top layer of the published plan (e.g. Platform)
 * may disappear. Runs published before #966 carry no recorded hash and keep
 * the legacy refine contract until their next phase 7.
 */
export async function assertReentryTree({ runDir, task, content }) {
  if (!task?.published_plan?.sha256) {
    console.warn(`${PUBLISHED_PLAN_UNRECORDED}: ${join(runDir, 'qa_plan_final.md')} predates #966 (no recorded published_plan hash); this --refine skips the hash, plan-tree and outline-lock gates and records the hash; the next --refine is gated, with one migration grace for a missing Platform layer.`)
    return
  }
  const published = await readFile(join(runDir, 'qa_plan_final.md'), 'utf8').catch(() => '')
  const dropped = droppedLayers(published, content)
  const added = addedTopLayers(published, content)
  if (dropped.length || added.length) {
    const error = new Error([
      'PLAN_TREE_INVALID',
      ...(dropped.length ? [`The re-entry drops published top layer(s): ${dropped.join(', ')}.`] : []),
      ...(added.length ? [`The re-entry adds top layer(s): ${added.join(', ')}.`] : []),
      'The re-entry refuses to republish.',
    ].join('\n'))
    error.code = PLAN_TREE_INVALID_EXIT
    throw error
  }
  await assertPublishTree({ runDir, task, content, phaseId: 'refine', detail: 'The re-entry refuses to republish.', platformGrace: task.published_plan.platform_grace === true })
}
