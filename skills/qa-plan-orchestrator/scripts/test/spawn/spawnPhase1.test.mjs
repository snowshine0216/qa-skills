// Mirrored leaf test for scripts/lib/spawn/spawnPhase1.mjs (batch-9 Finding
// 1 — this leaf had no test at its own mirrored path; its only exercise was
// indirectly through the runPhase.mjs facade's phase1 CLI dispatch in
// scripts/test/runPhase.test.mjs's OrchestratorSpawnSignal characterization
// test, which mocks runSourceFamilyAgents to THROW and never reaches
// buildPhase1SpawnHistory/finalizePhase1State's own bookkeeping logic at all).
//
// spawnPhase1Agents itself spawns agents (runSourceFamilyAgents, a real
// subagent dispatch — an external I/O boundary this project's testing
// convention says to mock, same as runPhase.test.mjs already does for the
// spawnAgents module). Everything else here is real: real temp-dir task.json
// /run.json via loadState/saveState, real buildPhase1Agents, real
// spawn-history bookkeeping. EVAL_FIXTURES_DIR skips the sibling-plan lane
// (network/Jira dependent, already covered independently by
// scripts/test/spawn/siblingBackfill.test.mjs).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, saveState } from '../../lib/workflowState/runStateIO.mjs'
import { finalizeFrozenPhase1, finalizePhase1State, spawnPhase1Agents } from '../../lib/spawn/spawnPhase1.mjs'

vi.mock('../../lib/spawnAgents.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, runSourceFamilyAgents: vi.fn() }
})

const FEATURE_ID = 'BCIN-9002'
const fetchTree = async () => ({
  members: [{ key: FEATURE_ID, type: 'Feature', created: '2026-07-01T00:00:00Z' }],
  failures: [],
})

describe('spawnPhase1Agents', () => {
  let runDir
  let previousEval

  beforeEach(() => {
    previousEval = process.env.EVAL_FIXTURES_DIR
    process.env.EVAL_FIXTURES_DIR = '1'
    runDir = mkdtempSync(join(tmpdir(), 'spawn-phase1-'))
  })

  afterEach(() => {
    if (previousEval === undefined) delete process.env.EVAL_FIXTURES_DIR
    else process.env.EVAL_FIXTURES_DIR = previousEval
    rmSync(runDir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('records a completed spawn_history entry per requested source family and persists it to run.json', async () => {
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockResolvedValue([{ agentId: 'jira', status: 'completed' }])

    const state = await loadState(FEATURE_ID, runDir)
    expect(state.task.requested_source_families).toEqual(['jira']) // defaultTask's default

    await spawnPhase1Agents(FEATURE_ID, runDir, state, { fetchTree })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.spawn_history).toHaveLength(1)
    expect(savedRun.spawn_history[0]).toMatchObject({ source_family: 'jira', status: 'completed' })
    expect(JSON.parse(readFileSync(join(runDir, 'context', `phase1_key_inventory_${FEATURE_ID}.json`), 'utf8')))
      .toMatchObject({ status: 'ok', retained_keys: [FEATURE_ID], excluded_keys: [] })
  })

  it('preserves an unrelated family\'s prior spawn_history entry (only the requested family\'s entries are replaced)', async () => {
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockResolvedValue([{ agentId: 'jira', status: 'completed' }])

    const state = await loadState(FEATURE_ID, runDir)
    state.run.spawn_history = [{ source_family: 'confluence', status: 'completed' }]

    await spawnPhase1Agents(FEATURE_ID, runDir, state, { fetchTree })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    const families = savedRun.spawn_history.map((e) => e.source_family)
    expect(families).toEqual(expect.arrayContaining(['confluence', 'jira']))
    expect(families).toHaveLength(2)
  })

  it('replaces (not duplicates) a stale prior entry for the SAME requested family', async () => {
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockResolvedValue([{ agentId: 'jira', status: 'completed' }])

    const state = await loadState(FEATURE_ID, runDir)
    state.run.spawn_history = [{ source_family: 'jira', status: 'failed' }]

    await spawnPhase1Agents(FEATURE_ID, runDir, state, { fetchTree })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    const jiraEntries = savedRun.spawn_history.filter((e) => e.source_family === 'jira')
    expect(jiraEntries).toHaveLength(1)
    expect(jiraEntries[0].status).toBe('completed')
  })

  it('warns and records missing_phase1_artifacts when an expected agent output file was never written', async () => {
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockResolvedValue([{ agentId: 'jira', status: 'completed' }])
    // Deliberately never write context/jira_issue_<id>.md or
    // context/jira_related_issues_<id>.md — the two expected 'jira' artifacts.

    const state = await loadState(FEATURE_ID, runDir)
    await spawnPhase1Agents(FEATURE_ID, runDir, state, { fetchTree })

    const savedRun = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(savedRun.missing_phase1_artifacts).toEqual([
      join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`),
      join(runDir, 'context', `jira_related_issues_${FEATURE_ID}.md`),
    ])
  })

  it('finalizes frozen Phase 1 evidence as completed while preserving frozen provenance', async () => {
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    vi.clearAllMocks()
    const state = await loadState(FEATURE_ID, runDir)
    state.task.requested_source_families = ['jira']
    const frozenEvidence = {
      manifest_path: '/fixture/frozen-evidence-manifest.json',
      manifest_digest: 'a'.repeat(64), lane: 'fixture_only', trial: 2,
    }
    state.task.frozen_evidence = frozenEvidence
    state.run.frozen_evidence = frozenEvidence
    await saveState(state)
    writeFileSync(join(runDir, 'context', `jira_issue_${FEATURE_ID}.md`), '# frozen jira')
    writeFileSync(join(runDir, 'context', `jira_related_issues_${FEATURE_ID}.md`), '# frozen related')
    await finalizeFrozenPhase1(FEATURE_ID, runDir, state, {
      families: { jira: { status: 'frozen', files: [{ target_path: `context/jira_issue_${FEATURE_ID}.md` }] } },
    })
    expect(runSourceFamilyAgents).not.toHaveBeenCalled()
    const saved = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(saved.spawn_history[0]).toMatchObject({ source_family: 'jira', status: 'completed' })
    expect(saved.frozen_evidence).toEqual(frozenEvidence)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).frozen_evidence).toEqual(frozenEvidence)
  })

  it('rewrites a blocked confluence runtime-setup row after a successful design artifact', async () => {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `confluence_design_${FEATURE_ID}.md`), '# Design\n')
    writeFileSync(join(runDir, 'context', `runtime_setup_${FEATURE_ID}.json`), `${JSON.stringify({
      ok: false,
      feature_id: FEATURE_ID,
      setup_entries: [{
        source_family: 'confluence',
        approved_skill: 'confluence',
        availability_validation: 'confluence spaces',
        auth_validation: 'failed',
        status: 'blocked',
        route_approved: false,
        blockers: 'command failed',
        reference_classifications: ['primary'],
      }],
      has_supporting_artifacts: false,
      warnings: [],
      failures: ['Runtime setup for confluence must have pass status.'],
    }, null, 2)}\n`)
    const state = await loadState(FEATURE_ID, runDir)
    await finalizePhase1State(FEATURE_ID, runDir, state, ['confluence'])
    const saved = JSON.parse(readFileSync(join(runDir, 'context', `runtime_setup_${FEATURE_ID}.json`), 'utf8'))
    expect(saved.setup_entries[0]).toMatchObject({
      status: 'pass',
      route_approved: true,
      blockers: '—',
    })
  })
})
