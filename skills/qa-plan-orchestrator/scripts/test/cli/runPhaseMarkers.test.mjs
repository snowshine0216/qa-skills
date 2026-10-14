import { TWO_SPAWN_BUDGET_MS, tempDir, runPhase } from './runPhaseMatrix.fixtures.mjs'
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'

import { join } from 'node:path'

import { markerSequence, streamTrace } from '../cliMatrix.markerTrace.mjs'

describe('runPhase.mjs — marker-order traces', () => {

  it('spawn-handoff path: a fresh phase1 dispatch emits exactly one SPAWN_MANIFEST marker on stdout, exit 0', () => {
    const runDir = tempDir('runphase-spawnhandoff-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-102', current_phase: 'phase_0_5_ux_preflight', requested_source_families: ['jira'] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const res = runPhase(['phase1', 'TSTP1-102', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Stream-pinned (markerSequence alone is stream-blind — the real
    // orchestrator greps stdout specifically for SPAWN_MANIFEST; an extraction
    // that rerouted this to stderr must fail here).
    expect(streamTrace(res)).toEqual([{ stream: 'stdout', marker: 'SPAWN_MANIFEST' }])
  }, TWO_SPAWN_BUDGET_MS)

  it('resume path: current_phase already past the phase1 gate emits exactly one PHASE_ALREADY_COMPLETE marker, exit 0', () => {
    const runDir = tempDir('runphase-resume-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-103', current_phase: 'phase_2_artifact_index', requested_source_families: ['jira'] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const res = runPhase(['phase1', 'TSTP1-103', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    expect(res.stdout.trim()).toBe('PHASE_ALREADY_COMPLETE: phase1')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['PHASE_ALREADY_COMPLETE'])
  }, TWO_SPAWN_BUDGET_MS)

  it('success path: a recognized family completes, full ordered marker trace, all four markers on stdout, exit 0', () => {
    const runDir = tempDir('runphase-success-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'TSTP1-104', current_phase: 'phase_0_5_ux_preflight', requested_source_families: ['jira'], supporting_issue_keys: [] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    writeFileSync(join(runDir, 'phase1_jira_output.md'), 'dummy jira output')
    writeFileSync(join(runDir, 'context', 'spine_source_candidates_jira.json'), JSON.stringify({ sources: [], obligations: [] }))
    const res = runPhase(['phase1', 'TSTP1-104', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(0)
    // Measured (finding 6): sibling-plan + PHASE_1_ARTIFACT_WARNING (the stub
    // wrote no context/ artifacts) are now in vocabulary — the full real
    // sequence, not just the terminal marker. Stream-pinned: all on stdout.
    expect(streamTrace(res)).toEqual([
      { stream: 'stdout', marker: 'PHASE_1_SIBLING_PLANS' },
      { stream: 'stdout', marker: 'PHASE_1_ARTIFACT_WARNING' },
      { stream: 'stdout', marker: 'PHASE_1_COMPLETE' },
    ])
  }, TWO_SPAWN_BUDGET_MS)
})

describe('runPhase.mjs — marker-order traces', () => {

  it('one validation failure: phase4a resume with an under-specified draft halts with the ordered HALT_REASON/PHASE/NEXT_ACTION/VALIDATOR_FAILURES block on stderr, exit 1', () => {
    const runDir = tempDir('runphase-valfail-')
    const draftDir = join(runDir, 'drafts')
    const contextDir = join(runDir, 'context')
    mkdirSync(draftDir, { recursive: true })
    mkdirSync(contextDir, { recursive: true })
    mkdirSync(join(runDir, 'eval'), { recursive: true })

    const minimalDraft = '# QA Plan — phase4a\n\n## Phase 4a Subcategory Draft\n\n### Sample Subcategory\n- <P1> Sample scenario\n  - **Action:** Open the dossier from a Library card.\n  - **Expected:** Dossier renders with all panels.\n\n## Explicit Exclusions\n\n1. Out-of-scope item one\n'
    writeFileSync(join(draftDir, 'qa_plan_phase4a_r1.md'), minimalDraft)
    writeFileSync(join(runDir, 'phase4a_output_r1.md'), minimalDraft)
    writeFileSync(join(contextDir, 'artifact_lookup_TEST-VALFAIL-1.md'), '# artifact lookup\n')

    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: 'TEST-VALFAIL-1', primary_feature_id: 'TEST-VALFAIL-1', run_key: 'valfail-1',
      overall_status: 'in_progress', current_phase: 'phase_3_coverage_mapping', report_state: 'DRAFT_EXISTS',
      selected_mode: 'auto', requested_source_families: ['jira'], completed_source_families: ['jira'],
      has_supporting_artifacts: false, spawn_plan: [], artifacts: {}, latest_draft_version: null,
      latest_draft_path: 'drafts/qa_plan_phase4a_r1.md', latest_draft_phase: 'phase4a',
      latest_review_version: null, latest_validation_version: null,
      phase4a_round: 0, phase4b_round: 0, phase5a_round: 0, phase5b_round: 0, phase6_round: 0,
      phase4a_disk_round: 0, phase4b_disk_round: 0, phase5a_disk_round: 0, phase5b_disk_round: 0, phase6_disk_round: 0,
      return_to_phase: null, rerun_active_for_phase: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'valfail-1', blocking_issues: [], advisories: [], bypass_audit_log: [], spawn_history: [], updated_at: new Date().toISOString(),
    }, null, 2))

    const res = runPhase(['phase4a', 'TEST-VALFAIL-1', runDir], { SPAWN_BRIDGE: 'orchestrator' })
    expect(res.status, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`).toBe(1)
    expect(res.stdout).toBe('')
    expect(markerSequence(res.stdout, res.stderr)).toEqual(['HALT_REASON', 'PHASE:', 'NEXT_ACTION', 'VALIDATOR_FAILURES'])
    expect(res.stderr).toContain('HALT_REASON: validation-failed')
    expect(res.stderr).toContain('PHASE: phase4a')
    expect(res.stderr).toMatch(/is missing a scenario layer/)
  }, TWO_SPAWN_BUDGET_MS)
})
