// Pure: credentials enter only explicitly authorized local plan Markdown.
import { hasUnresolvedLibrarySlots } from './planAccessSlots.mjs'
import { hasDeclaredToken, hasCredentialOccurrence } from './credentialContext.mjs'
import { laneForLibraryScenario } from '../environment/libraryExecutionPolicy.mjs'
export const LIBRARY_ACCESS_HEADING = '## Library Access and Mandatory Parallel Execution'

export function laneForScenario(scenarioId) {
  return laneForLibraryScenario(scenarioId)
}

function assignedScenarios(manifest, laneId) {
  const ids = [...new Set((manifest.execution_units || [])
    .filter((u) => u.kind === 'browser' && /^Library(?:-|$)/i.test(u.surface))
    .map((u) => u.source_scenario_id))]
  return ids.filter((id) => laneForScenario(id) === laneId).join(', ') || '(none)'
}

export function renderPlanAccess(planAccess, manifest) {
  if (!planAccess?.library) return ''
  const { url, lanes } = planAccess.library
  const rows = lanes.map(({ laneId, user, password }) =>
    `| ${laneId} | ${url} | ${user} | ${password} | ${assignedScenarios(manifest, laneId)} |`)
  return [LIBRARY_ACCESS_HEADING, '',
    '| Lane | Library URL | User | Password | Assigned scenarios |',
    '| --- | --- | --- | --- | --- |', ...rows, '',
    '- Parallel execution is mandatory: run up to five eligible, independent units concurrently, with each unit pinned to its assigned lane, account, and browser session.',
    '- The lane assignment is deterministic: `lane = ((scenario number - 1) mod 5) + 1`; each unit repeats its concrete lane credentials in Setup.',
    '- Explicit dependencies and shared-fixture safety take precedence over concurrency. Honor every `Depends on` edge, serialize units that reset or mutate the same fixture, and launch only independent eligible work in parallel.',
    '- Restricted-role branches keep their separately declared no-read, no-use, no-modify, or no-privilege credentials. Never replace those branches with a lane administrator; mark the affected check blocked when the required restricted account is unavailable.',
  ].join('\n')
}

export function renderUnitAccess(unit, planAccess) {
  if (!planAccess?.library || !/^Library(?:-|$)/i.test(unit.surface)) return ''
  const laneId = laneForScenario(unit.source_scenario_id)
  const lane = planAccess.library.lanes.find((row) => row.laneId === laneId)
  if (!lane) throw new Error('PLAN_ACCESS_LANE_MISSING')
  return `1. [ ] Lane ${laneId}: navigate to ${planAccess.library.url}; sign in as ${lane.user} using password ${lane.password}.\n`
}

export function hasUnitAccess(text, unit, planAccess) {
  if (!planAccess?.library || !/^Library(?:-|$)/i.test(unit.surface)) return true
  if (hasUnresolvedLibrarySlots(text)) return false
  const lane = planAccess.library.lanes.find((row) => row.laneId === laneForScenario(unit.source_scenario_id))
  const setup = /\*\*Setup:\*\*\n([\s\S]*?)(?=\n\*\*[A-Z]|$)/.exec(text)?.[1] || ''
  return Boolean(lane && [planAccess.library.url, lane.user].every((value) => hasDeclaredToken(setup, value))
    && hasCredentialOccurrence(setup, { ...lane, url: planAccess.library.url }))
}
