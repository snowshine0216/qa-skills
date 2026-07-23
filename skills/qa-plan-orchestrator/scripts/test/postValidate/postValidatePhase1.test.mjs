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

// Fix round 1, Finding 2: evidence_state_<KEY>.json was write-once at Phase 0 (a
// tool/auth-reachability guess) and never reconciled once the github evidence agent
// actually searched something. postValidatePhase1 is the seam where phase-1 artifacts
// are validated/recorded after dispatch — it must reconcile the real classification
// (parsed from the artifact's Evidence-Status marker) back into evidence_state_<KEY>.json.
function githubSpawnHistoryEntry(featureId) {
  return {
    source_family: 'github',
    approved_skill: getApprovedSkillForFamily('github'),
    artifact_paths: getSourceFamilyArtifactPaths('github', featureId),
    status: 'completed',
    disallowed_tools: getDisallowedToolsForFamily('github'),
  }
}

describe('postValidatePhase1 — reconciles evidence_state_<KEY>.json from the landed github artifact', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('rewrites the github entry from unavailable (Phase 0 guess) to the real classified status', async () => {
    const featureId = 'TEST-1-EVIDENCE-RECONCILE'
    runDir = await buildFixture(
      featureId,
      { requested_source_families: ['github'], supporting_issue_keys: [] },
      { spawn_history: [githubSpawnHistoryEntry(featureId)] },
    )
    writeFileSync(
      join(runDir, 'context', `evidence_state_${featureId}.json`),
      JSON.stringify({
        feature_id: featureId,
        generated_at: '2026-01-01T00:00:00.000Z',
        sources: { github: { status: 'unavailable', cutoff: '2026-01-01T00:00:00.000Z', update_marker: null, artifact_digest: null, failure_reason: 'gh auth status failed' } },
      }, null, 2)
    )
    writeFileSync(join(runDir, 'context', `github_diff_${featureId}.md`), 'Evidence-Status: legitimately_empty\n\nNo matches.')
    writeFileSync(join(runDir, 'context', `github_traceability_${featureId}.md`), '## GitHub Traceability\n\n_no matching changes found_')
    const state = await loadState(featureId, runDir)

    await postValidatePhase1(state)

    const evidenceState = JSON.parse(readFileSync(join(runDir, 'context', `evidence_state_${featureId}.json`), 'utf8'))
    expect(evidenceState.sources.github.status).toBe('legitimately_empty')
    expect(evidenceState.sources.github.failure_reason).toBeNull()
    expect(evidenceState.sources.github.artifact_digest).toMatch(/^[a-f0-9]{64}$/)
    expect(typeof evidenceState.sources.github.update_marker).toBe('string')
  })

  it('leaves evidence_state_<KEY>.json untouched when github was not a requested source family', async () => {
    const featureId = 'TEST-1-EVIDENCE-NOT-REQUESTED'
    runDir = await buildFixture(
      featureId,
      { requested_source_families: ['jira'], supporting_issue_keys: [] },
      { spawn_history: [jiraSpawnHistoryEntry(featureId)] },
    )
    const evidenceStatePath = join(runDir, 'context', `evidence_state_${featureId}.json`)
    const before = { feature_id: featureId, generated_at: '2026-01-01T00:00:00.000Z', sources: {} }
    writeFileSync(evidenceStatePath, JSON.stringify(before, null, 2))
    const state = await loadState(featureId, runDir)

    await postValidatePhase1(state)

    expect(JSON.parse(readFileSync(evidenceStatePath, 'utf8'))).toEqual(before)
  })
})
