import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedLedgerFromSpine } from '../../lib/spine/coverageSpine.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

describe('seedLedgerFromSpine', () => {
  it('adds a ledger candidate row per spine value + interaction', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }], interactions: [{ id: 'subtotal-x-hierarchy' }] }
    const rows = seedLedgerFromSpine(spine, [])
    const ids = rows.map(r => r.id)
    expect(ids).toContain('metric-data-type:Integer')
    expect(ids).toContain('metric-data-type:HTML')
    expect(ids).toContain('subtotal-x-hierarchy')
  })
})

// Task 4.6 Step 3 — preparePhase3Artifacts wiring: coverage_spine.json rows
// (BCIN-8337 missing dimensions — metric data-type values, subtotal×hierarchy
// interaction) must appear as rows in the seeded coverage_ledger_*.json
// candidates BEFORE the phase-3 agent dispatches, with knowledge_pack_row_id
// set to exactly the spine row id (the id-chain contract expandSpineToLedgerRows
// -> validateSpineCoverage -> buildLedgerMappingTable relies on).
describe('preparePhase3Artifacts consumes coverage_spine.json (fresh dispatch)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('seeds ledger candidates from spine dimension values + interactions', () => {
    const featureId = 'TEST-SPINE-LEDGER-1'
    runDir = mkdtempSync(join(tmpdir(), 'phase3-spine-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    mkdirSync(join(runDir, 'eval'), { recursive: true })

    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({
      dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
      interactions: [{ id: 'subtotal-x-hierarchy' }],
    }))

    // assertPhasePrerequisites requires artifact_lookup to exist for phase3
    // (mirrors runPhase.priorityBudgetPersisted.test.mjs's fixture).
    writeFileSync(
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      '# Artifact Lookup\n\n| Artifact | Status |\n|---|---|\n| coverage_ledger.md | present |\n'
    )

    const task = {
      feature_id: featureId,
      primary_feature_id: featureId,
      run_key: 'test-run-spine-1',
      overall_status: 'in_progress',
      current_phase: 'phase_1_evidence_gathering',
      report_state: 'CONTEXT_ONLY',
      selected_mode: 'auto',
      requested_source_families: ['jira'],
      completed_source_families: ['jira'],
      deep_research_topics: [],
      supporting_issue_keys: [],
      has_supporting_artifacts: false,
      spawn_plan: [],
      artifacts: {},
      latest_draft_version: null,
      latest_draft_path: null,
      latest_draft_phase: null,
      latest_review_version: null,
      latest_validation_version: null,
      phase3_attempts: 0,
      phase4a_round: 0,
      phase4b_round: 0,
      phase5a_round: 0,
      phase5b_round: 0,
      phase6_round: 0,
      phase4a_disk_round: 0,
      phase4b_disk_round: 0,
      phase5a_disk_round: 0,
      phase5b_disk_round: 0,
      phase6_disk_round: 0,
      return_to_phase: null,
      rerun_active_for_phase: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'test-run-spine-1',
      wiki_knowledge_slugs: [],
      blocking_issues: [],
      advisories: [],
      bypass_audit_log: [],
      spawn_history: [],
      updated_at: new Date().toISOString(),
    }, null, 2))

    // Fresh dispatch (no phase3_output.md cached-output marker): preparePhase3Artifacts
    // seeds the ledger BEFORE the agent-dispatch attempt throws OrchestratorSpawnSignal
    // (caught by runPhaseCli's outer catch -> SPAWN_MANIFEST + exit 0).
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase3', featureId, runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 20_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)

    const ledgerJson = JSON.parse(readFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.json`), 'utf8'))
    const ids = ledgerJson.candidates.map((c) => c.knowledge_pack_row_id)
    expect(ids).toContain('metric-data-type:Integer')
    expect(ids).toContain('metric-data-type:HTML')
    expect(ids).toContain('subtotal-x-hierarchy')

    const unconfirmedRow = ledgerJson.candidates.find((c) => c.knowledge_pack_row_id === 'metric-data-type:Integer')
    expect(unconfirmedRow.status).toBe('unconfirmed')
  })
})
