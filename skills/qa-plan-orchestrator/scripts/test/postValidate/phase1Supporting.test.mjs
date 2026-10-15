import { jiraSpawnHistoryEntry, buildFixture } from './phase1.fixtures.mjs'
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'

import { join } from 'node:path'
import { postValidatePhase1 } from '../../lib/postValidate/postValidatePhase1.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'

describe('postValidatePhase1 — supporting-context artifact gate is wired to a real halt', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('halts when supporting_issue_keys is set but none of the required supporting artifacts exist on disk', async () => {
    const featureId = 'TEST-1-SUPPORTING-MISSING'
    runDir = await buildFixture(featureId, { requested_source_families: [], supporting_issue_keys: ['BCIN-2'] })
    const state = await loadState(featureId, runDir)

    let caught = null
    try {
      await postValidatePhase1(state)
    } catch (err) {
      caught = err
    }

    expect(caught, 'postValidatePhase1 must reject missing supporting-context artifacts').not.toBeNull()
    expect(caught.message).toContain('Missing required supporting context artifact')
    expect(caught.message).toContain(`supporting_issue_relation_map_${featureId}.md`)
    expect(caught.code).toBe(2)
  })

  it('completes cleanly (PHASE_1_COMPLETE) when the single requested family has a valid, complete spawn record', async () => {
    const featureId = 'TEST-1-NOOP'
    runDir = await buildFixture(
    featureId,
    { requested_source_families: ['jira'], supporting_issue_keys: [] },
    { spawn_history: [jiraSpawnHistoryEntry(featureId)] },
    )
    const state = await loadState(featureId, runDir)

    await postValidatePhase1(state)

    const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfter.current_phase).toBe('phase_1_evidence_gathering')
    expect(taskAfter.overall_status).toBe('in_progress')
  })
})
