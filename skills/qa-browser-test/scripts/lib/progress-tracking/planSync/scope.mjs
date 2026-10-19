import { buildExecutionScope, validateExecutionScope, projectScenariosToScope } from '../../scenario-execution/executionScope.mjs'
import { reject } from './diagnostics.mjs'

export function rebuildScope({ contract, previousScope, excluded, task, progress, rebuild }) {
  if (!rebuild && excluded === null) return { scope: null, task }
  const candidates = contract.manifest.execution_units.filter((unit) => unit.kind === 'browser')
  const excludedIds = excluded ?? []
  if (excludedIds.some((id) => !candidates.some((unit) => unit.id === id))) reject('SYNC_EXCLUSION_INVALID')
  const selected = candidates.filter((unit) => !excludedIds.includes(unit.id)).map((unit) => unit.id)
  if (!selected.length && candidates.length) reject('SYNC_EMPTY_SCOPE_UNSUPPORTED')
  // A policy-only rebuild refreshes identity, never widens the effective filter.
  // Explicit reviewed exclusions replace that filter and must update task flags.
  const expression = excluded === null
    ? previousScope ? previousScope.expression : task.flags?.scenario_filter ?? null
    : excludedIds.length ? selected.join(',') : null
  const scope = buildExecutionScope({ expression, candidates, sourceDigest: contract.manifest.content_hash })
  validateExecutionScope(scope, { candidates, sourceDigest: contract.manifest.content_hash })
  const scenarios = progress.parsed.scenarios.map((scenario) => {
    const existing = task.scenarios.find((row) => row.id === scenario.id)
    return existing ?? { id: scenario.id, title: scenario.title, status: 'pending', testable: true }
  })
  // The shared projector's all-selector fast path intentionally preserves prior
  // state. An explicit ID projection also restores units removed from old scope.
  const projection = { ...scope, selector: { kind: 'ids', value: scope.selected_ids } }
  const flags = excluded === null ? task.flags : { ...task.flags, scenario_filter: scope.expression }
  return { scope, task: { ...task, ...(flags ? { flags } : {}), scenarios: projectScenariosToScope(scenarios, projection) } }
}
