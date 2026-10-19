import { describe, expect, it } from 'vitest'
import { buildExecutionScope } from '../../../lib/scenario-execution/executionScope.mjs'
import { rebuildScope } from '../../../lib/progress-tracking/planSync/scope.mjs'

describe('explicit exclusion scope adoption', () => {
  it('restores a previously scope-excluded unit when explicit exclusions become empty', () => {
    const id = 'scenario-01--Library-Report--authoring'
    const unit = { id, kind: 'browser' }
    const result = rebuildScope({ contract: { manifest: { execution_units: [unit], content_hash: 'new-digest' } },
      previousScope: { excluded_ids: [id] }, excluded: [], rebuild: true,
      progress: { parsed: { scenarios: [{ id }] } }, task: { flags: { scenario_filter: 'priority:P1', other: true }, scenarios: [{ id, status: 'out_of_scope', testable: false,
        status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED', detail: 'previous scope' } }] } })
    expect(result.scope.selected_ids).toEqual([id])
    expect(result.task.flags.scenario_filter).toBeNull()
    expect(result.scope.excluded_ids).toEqual([])
    expect(result.task.scenarios[0]).toMatchObject({ id, status: 'pending', testable: true })
  })
  it('retains the frozen selector through a rebuild when no exclusions are requested', () => {
    const candidates = [1, 2].map((n) => ({ id: `unit-${n}`, kind: 'browser', priority: `P${n}` }))
    const previousScope = buildExecutionScope({ expression: 'priority:P1', candidates, sourceDigest: 'old' })
    const result = rebuildScope({ contract: { manifest: { execution_units: candidates, content_hash: 'new' } },
      previousScope, excluded: null, rebuild: true, task: { flags: { scenario_filter: 'priority:P1' }, scenarios: candidates },
      progress: { parsed: { scenarios: candidates } } })
    expect(result.scope.expression).toBe('priority:P1')
    expect(result.scope.selected_ids).toEqual(['unit-1'])
    expect(result.task.flags.scenario_filter).toBe('priority:P1')
  })

  it('reconciles the saved filter with explicit narrower exclusions', () => {
    const candidates = [1, 2].map((n) => ({ id: `unit-${n}`, kind: 'browser' }))
    const result = rebuildScope({ contract: { manifest: { execution_units: candidates, content_hash: 'new' } },
      previousScope: null, excluded: ['unit-2'], rebuild: true,
      task: { flags: { scenario_filter: 'unit-1,unit-2', other: true }, scenarios: candidates },
      progress: { parsed: { scenarios: candidates } } })
    expect(result.task.flags).toEqual({ scenario_filter: 'unit-1', other: true })
    expect(result.scope.selected_ids).toEqual(['unit-1'])
    expect(result.task.scenarios[1].status).toBe('out_of_scope')
  })

})
