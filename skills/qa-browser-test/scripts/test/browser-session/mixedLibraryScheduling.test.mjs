import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { planBatchSlotFill } from '../../lib/batch/slotFillPlan.mjs'
import { planV3PoolLaunches } from '../../lib/coverage-contract/v3PoolSelection.mjs'
import { buildExecutionRequests } from '../../lib/scenario-execution/executionRequests.mjs'
import { requiredLibraryLane } from '../../lib/browser-session/requiredLibraryScheduling.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'
import { applyInventoryLaneDefaults } from '../../lib/browser-session/inventoryLaneDefaults.mjs'

const policy = { library_execution_policy: 'required-five-ai-admin-v1' }
const library = { id: 'scenario-04--Library-Report--authoring', surface: 'Library-Report', title: 'Library report', steps: [] }
const web = { id: 'scenario-02--BIWeb-Report--authoring', surface: 'BIWeb-Report', title: 'Web report', steps: [] }
const roots = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const plan = (extra = {}) => planBatchSlotFill({ runDir: '/tmp/mixed', envInfo: policy, testable: [web, library],
  evaluate: () => ({ eligible: true }), lanePlan: { lanes: 5, mode: 'parallel' }, activeUnitIds: [], ...extra })
const pool = (extra = {}) => planV3PoolLaunches({ runDir: '/tmp/mixed', envInfo: policy, selected: [web, library],
  scenarios: [web, library], events: [], dispatches: [], laneLimit: 5, ...extra })

describe('required Library account affinity in mixed-surface runs', () => {
  it('selects the Library partition first without rejecting eligible Web work', () => {
    expect(plan().selected.map((unit) => unit.id)).toEqual([library.id])
    expect(pool().launches.map((unit) => unit.id)).toEqual([library.id])
    expect(pool().laneNumbers).toEqual([4])
    expect(requiredLibraryLane(web)).toBeNull()
  })

  it('keeps active nonLibrary work on its existing session and defers Library until it drains', () => {
    const active = { kind: 'scenario_start', id: web.id, attempt: 1 }
    const result = pool({ selected: [library], events: [active], dispatches: [{ unit_id: web.id, generation: 1,
      session: deriveLaneSessionName('/tmp/mixed', 2), account_username: 'web-author' }] })
    expect(result.launches).toEqual([])
    expect(result.reservations[0]).toMatchObject({ lane: 2, username: 'web-author' })
    expect(plan({ activeUnitIds: [web.id], priorRecord: { requests: [{ unit_id: web.id, lane: 'existing-web-session' }] } }).selected).toEqual([])
  })

  it('admits nonLibrary rounds with their original account slots and prompt environment', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mx-')); roots.push(runDir)
    const envInfo = { ...policy, envs: { bi_web: { urls: { default: 'https://synthetic.example/Web' },
      users: { default: { user: 'web-author', pass_env: 'QA_BI_WEB_DEFAULT_PASS' } } },
    library: { users: { default: { user: 'library-creator', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } } } } }
    expect(plan({ testable: [web] }).selected).toEqual([web])
    expect(pool({ selected: [web] }).launches.map((unit) => unit.id)).toEqual([web.id])
    const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/tmp/synthetic' } }, {
      runDir, envInfo, selected: [web], parallel: true, generationFor: () => 1,
      laneSessions: [deriveLaneSessionName(runDir, 2)],
    })
    expect(entries[0].laneSession).toBe(deriveLaneSessionName(runDir, 2))
    expect(entries[0].prompt).toContain('web-author')
    expect(entries[0].prompt).not.toContain('ai-admin-')
  })

  it('keeps historical mixed selection unchanged and retains Library dependency/fixture gates', () => {
    expect(plan({ envInfo: {} }).selected).toEqual([web, library])
    expect(pool({ envInfo: {} }).launches.map((unit) => unit.id)).toEqual([web.id, library.id])
    const held = plan({ evaluate: (unit) => unit.id === library.id
      ? { eligible: false, reason: { code: 'DEPENDENCY_UNMET' } } : { eligible: true } })
    expect(held.selected).toEqual([web])
    expect(held.blocked.get(library.id).code).toBe('DEPENDENCY_UNMET')
  })

  it('does not demand Library account capabilities for a declared Web unit', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'mx-')); roots.push(runDir)
    const result = await applyInventoryLaneDefaults({ runDir, envInfo: policy, lanes: 5, repoRoot: runDir,
      runnableUnits: [{ ...web, id: 'scenario-02', required_user_capabilities: ['web-authoring'] }] })
    expect(result.envInfo).toEqual(policy)
    expect(result.selection).toBeNull()
  })
})
