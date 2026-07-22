// Mirrored leaf test for scripts/lib/postValidate/postValidatePhase1.mjs.
// Exercises postValidatePhase1's own local check (validateSupportingContextArtifacts
// — not covered by any other test, since it is private to this leaf) end to
// end: a task with supporting_issue_keys set but none of the required
// supporting-context artifacts on disk must halt, and a task with no
// requested source families and no supporting issues (the trivial no-op
// shape) must complete cleanly.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postValidatePhase1 } from '../../lib/postValidate/postValidatePhase1.mjs'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from '../../lib/promptDrafting/sourceFamilyPolicy.mjs'

// Mirrors spawnPhase1.mjs's buildPhase1SpawnHistory shape exactly — this is
// what a real jira dispatch would have recorded before postValidatePhase1 runs.
function jiraSpawnHistoryEntry(featureId) {
  return {
    source_family: 'jira',
    approved_skill: getApprovedSkillForFamily('jira'),
    artifact_paths: getSourceFamilyArtifactPaths('jira', featureId),
    status: 'completed',
    disallowed_tools: getDisallowedToolsForFamily('jira'),
  }
}

async function buildFixture(featureId, taskOverrides, runOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase1-supporting-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, ...taskOverrides }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...runOverrides }, null, 2))
  return runDir
}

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
