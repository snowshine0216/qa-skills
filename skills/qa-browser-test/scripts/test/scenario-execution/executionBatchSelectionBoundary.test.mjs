import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const sourcePath = new URL('../../lib/scenario-execution/executionBatchSelection.mjs', import.meta.url)

describe('executionBatchSelection module boundary', () => {
  it('does not own synthetic commit, workflow mutation, or sidecar persistence I/O', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).not.toContain('unit-commit/syntheticScenarioCommit.mjs')
    expect(source).not.toContain('run-context/workflowState.mjs')
    expect(source).not.toContain('./executionRequests.mjs')
    expect(source).not.toContain('unit-commit/unitContainer.mjs')
  })
})
