// Which stage a qa-wdio-author subagent belongs to (SPEC-author-metrics `subagentStage`) — PURE.
// qa-wdio-planner is dispatched by analyze and implementer by author (buildPlannerManifest.mjs,
// buildAuthorManifest.mjs). A subagent is matched by its agent type when the caller kept it, else by the
// output file its task names (the transcript's first user message, lib/task-metrics transcript.mjs),
// else by the stage window holding its first entry. A stage the trace never opened is not a match.
import { partitionByWindows } from '../../../../../lib/task-metrics/ownCost.mjs'
import { AUTHOR_COVERAGE_RECEIPT } from '../author/artifactPaths.mjs'
import { contractDraftPath } from '../contract/paths.mjs'

const AGENT_STAGE = Object.freeze({ 'qa-wdio-planner': 'analyze', implementer: 'author' })
const TASK_MARKERS = Object.freeze([[contractDraftPath(''), 'analyze'], [AUTHOR_COVERAGE_RECEIPT, 'author']])

const byName = (subagent) => AGENT_STAGE[subagent.agentType] ?? null

const byTask = (subagent) => (typeof subagent.task === 'string'
  ? TASK_MARKERS.find(([marker]) => subagent.task.includes(marker))?.[1] ?? null : null)

const firstOf = (items) => items.reduce((a, b) => (Date.parse(b.ts) < Date.parse(a.ts) ? b : a))

const byTime = (subagent, windows) => {
  const items = subagent.usage ?? []
  if (items.length === 0) return null
  const owners = windows.map((w) => ({ id: w.name, windows: [w] }))
  const { byOwner } = partitionByWindows([firstOf(items)], owners)
  return Object.keys(byOwner).find((id) => byOwner[id].length > 0) ?? null
}

/** subagent ({ agentType?, task, usage }), stage windows ([{ name, start, end }] ms) → stage name or null. */
export const subagentStageOf = (subagent, windows) => {
  const traced = new Set(windows.map((w) => w.name))
  const named = [byName(subagent), byTask(subagent)].find((stage) => stage !== null && traced.has(stage))
  return named ?? byTime(subagent, windows)
}
