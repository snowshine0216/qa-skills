// Mirrored leaf test for scripts/lib/spawn/spawnPhase4c.mjs (batch-9 Finding
// 1 — this leaf had no test at its own mirrored path). spawnPhase4cAgents
// dispatches agents (runSourceFamilyAgents, mocked here — the same external
// I/O boundary runPhase.test.mjs already mocks for the spawnAgents module)
// ONLY when duplicate candidate groups actually exist; the "nothing to
// compress" path is fully deterministic (no dispatch at all) and is
// exercised here with zero mocking.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState } from '../../lib/workflowState/runStateIO.mjs'
import { spawnPhase4cAgents } from '../../lib/spawn/spawnPhase4c.mjs'

vi.mock('../../lib/spawnAgents.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, runSourceFamilyAgents: vi.fn() }
})

const FEATURE_ID = 'BCIN-9003'

const NO_DUPLICATES_DRAFT = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> Sort ascending by currency',
  '            - Applies to: Library-Report/grid',
  '            - apply sort ascending set metric currency confirm result',
  '- Deletion',
  '    - <P2> Delete a saved view',
  '        - Applies to: Library-Report/grid',
  '        - open saved view menu click delete confirm dialog',
  '',
].join('\n')

// Two scenarios differing only in the iterated metric — high token overlap,
// well above compressEngine's 0.8 COMPRESS_GROUP_THRESHOLD (same shape the
// project's own scenarioOps/duplicateGate.test.mjs fixture uses, pushed
// further so this clears the higher phase4c-specific bar).
const DUPLICATE_PAIR_DRAFT = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> Sort ascending by currency',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type = currency',
  '            - apply sort ascending set metric currency confirm result',
  '        - <P1> Sort ascending by date',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type = date',
  '            - apply sort ascending set metric date confirm result',
  '',
].join('\n')

function makeRunDir(draft) {
  const runDir = mkdtempSync(join(tmpdir(), 'spawn-phase4c-'))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), draft)
  return runDir
}

describe('spawnPhase4cAgents — no duplicate candidates (deterministic passthrough, no dispatch)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('writes the candidate draft verbatim to qa_plan_phase4c_r1.md and an empty audit sidecar, without dispatching any agent', async () => {
    runDir = makeRunDir(NO_DUPLICATES_DRAFT)
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    const state = await loadState(FEATURE_ID, runDir)

    await spawnPhase4cAgents(FEATURE_ID, runDir, state)

    expect(runSourceFamilyAgents).not.toHaveBeenCalled()
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase4c_r1.md')
    expect(readFileSync(draftPath, 'utf8')).toBe(NO_DUPLICATES_DRAFT)
    const audit = JSON.parse(readFileSync(join(runDir, 'context', 'coverage_preservation_audit_phase4c_r1.json'), 'utf8'))
    expect(audit).toEqual({ round: 'phase4c', removed: [] })
  })

  it('persists compress_groups: [] onto task.json (RD-Q3 bookkeeping, even when there is nothing to compress)', async () => {
    runDir = makeRunDir(NO_DUPLICATES_DRAFT)
    const state = await loadState(FEATURE_ID, runDir)

    await spawnPhase4cAgents(FEATURE_ID, runDir, state)

    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.compress_groups).toEqual([])
  })
})

describe('spawnPhase4cAgents — a multi-member duplicate group is dispatched and its merge disposition applied', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
    vi.restoreAllMocks()
  })

  it('dispatches one qa-compress agent for the group, merges the survivor, and removes the merged scenario with an audit entry', async () => {
    runDir = makeRunDir(DUPLICATE_PAIR_DRAFT)
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockImplementation(async (agents) => agents.map((agent) => ({
      agentId: agent.agentId,
      status: 'completed',
      output: JSON.stringify({
        group_id: 'g0',
        disposition: 'merge',
        survivor_title: 'Sort ascending by currency',
        merged_titles: ['Sort ascending by currency', 'Sort ascending by date'],
        iterated_dimension: 'metric-data-type',
        iterated_values: ['currency', 'date'],
        reason: 'identical steps modulo the iterated metric data type',
      }),
    })))

    const state = await loadState(FEATURE_ID, runDir)
    await spawnPhase4cAgents(FEATURE_ID, runDir, state)

    expect(runSourceFamilyAgents).toHaveBeenCalledTimes(1)
    const dispatchedAgents = runSourceFamilyAgents.mock.calls[0][0]
    expect(dispatchedAgents).toHaveLength(1)
    expect(dispatchedAgents[0].agentName).toBe('qa-compress')
    expect(dispatchedAgents[0].prompt).toContain('Do NOT spawn or dispatch any subagents.')

    const compressedDraft = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'), 'utf8')
    expect(compressedDraft).toContain('Sort ascending by currency')
    expect(compressedDraft).not.toContain('Sort ascending by date')

    const audit = JSON.parse(readFileSync(join(runDir, 'context', 'coverage_preservation_audit_phase4c_r1.json'), 'utf8'))
    expect(audit.round).toBe('phase4c')
    expect(audit.removed).toEqual([
      { removed_title: 'Sort ascending by date', disposition: 'merged-into', target_title: 'Sort ascending by currency', reason: 'identical steps modulo the iterated metric data type' },
    ])
  })

  it('throws a named PHASE_4C_INVALID_DISPOSITION error (never a silent partial apply) when the agent hallucinates a title outside its own group', async () => {
    runDir = makeRunDir(DUPLICATE_PAIR_DRAFT)
    const { runSourceFamilyAgents } = await import('../../lib/spawnAgents.mjs')
    runSourceFamilyAgents.mockResolvedValue([{
      agentId: 'phase4c-g0',
      status: 'completed',
      output: JSON.stringify({
        group_id: 'g0',
        disposition: 'merge',
        survivor_title: 'Sort ascending by currency',
        merged_titles: ['Sort ascending by currency', 'a scenario from a completely different group'],
        iterated_dimension: 'metric-data-type',
        iterated_values: ['currency', 'other'],
        reason: 'bogus',
      }),
    }])

    const state = await loadState(FEATURE_ID, runDir)
    await expect(spawnPhase4cAgents(FEATURE_ID, runDir, state)).rejects.toThrow('PHASE_4C_INVALID_DISPOSITION')
    // No draft/audit written on the reject — a bad disposition must never partially apply.
    expect(existsSync(join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'))).toBe(false)
  })
})
