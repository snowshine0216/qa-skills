import { describe, expect, it } from 'vitest'
import { rebuildScope } from '../../../lib/progress-tracking/planSync/scope.mjs'

describe('explicit exclusion scope adoption', () => {
  it('restores a previously scope-excluded unit when explicit exclusions become empty', () => {
    const id = 'scenario-01--Library-Report--authoring'
    const unit = { id, kind: 'browser' }
    const result = rebuildScope({ contract: { manifest: { execution_units: [unit], content_hash: 'new-digest' } },
      previousScope: { excluded_ids: [id] }, excluded: [], rebuild: true,
      progress: { parsed: { scenarios: [{ id }] } }, task: { scenarios: [{ id, status: 'out_of_scope', testable: false,
        status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED', detail: 'previous scope' } }] } })
    expect(result.scope.selected_ids).toEqual([id])
    expect(result.scope.excluded_ids).toEqual([])
    expect(result.task.scenarios[0]).toMatchObject({ id, status: 'pending', testable: true })
  })
})
