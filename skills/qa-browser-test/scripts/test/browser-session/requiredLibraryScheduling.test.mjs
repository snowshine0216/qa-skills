import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildExecutionRequests } from '../../lib/scenario-execution/executionRequests.mjs'
import { requiredLibraryLane, requiredLibraryPromptEnvironment } from '../../lib/browser-session/requiredLibraryScheduling.mjs'
import { planBatchSlotFill } from '../../lib/batch/slotFillPlan.mjs'
import { planV3PoolLaunches } from '../../lib/coverage-contract/v3PoolSelection.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'

const envInfo = { library_execution_policy: 'required-five-ai-admin-v1' }
const runDir = '/tmp/qbt-run'
const unit = (n) => ({ id: `scenario-${String(n).padStart(2, '0')}--library--authoring` })
const roots = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const shared = { checks: [1, 2].map((n) => ({ unit_id: unit(n).id, fixture_name: 'shared-report' })) }

describe('required Library plan assignments', () => {
  it('batch prep honors modulo lane identity and takes only one unit per lane', () => {
    const result = planBatchSlotFill({ runDir, envInfo, testable: [unit(6), unit(11), unit(4)],
      evaluate: () => ({ eligible: true }), lanePlan: { lanes: 5, mode: 'parallel' }, activeUnitIds: [] })
    expect(result.selected.map((row) => row.id)).toEqual([unit(6).id, unit(4).id])
    expect(result.laneSessions).toHaveLength(5)
  })

  it('v3 schedules singleton scenario 4 on lane 4, never on shared/default or lane 1', () => {
    const result = planV3PoolLaunches({ runDir, envInfo, selected: [unit(4)], scenarios: [unit(4)],
      events: [], dispatches: [], laneLimit: 5 })
    expect(result.laneNumbers).toEqual([4])
    expect(result.laneSessions).toEqual([deriveLaneSessionName(runDir, 4)])
  })

  it('retains active account reservations and waits for the declared lane', () => {
    const result = planV3PoolLaunches({ runDir, envInfo, selected: [unit(6), unit(2)],
      scenarios: [unit(1), unit(6), unit(2)], laneLimit: 5,
      events: [{ kind: 'scenario_start', id: unit(1).id, attempt: 1 }],
      dispatches: [{ unit_id: unit(1).id, generation: 1, session: deriveLaneSessionName(runDir, 1), account_username: 'ai-admin-1' }] })
    expect(result.launches.map((row) => row.id)).toEqual([unit(2).id])
    expect(result.laneNumbers).toEqual([2])
    expect(result.reservations[0]).toMatchObject({ lane: 1, username: 'ai-admin-1' })
  })

  it('holds v3 shared fixtures across assigned lanes', () => {
    const selected = [unit(1), unit(2)].map((row) => ({ ...row, v3: { fixture: 'shared-fixture' } }))
    const result = planV3PoolLaunches({ runDir, envInfo, selected, scenarios: selected,
      events: [], dispatches: [], laneLimit: 5 })
    expect(result.launches.map((row) => row.id)).toEqual([unit(1).id])
  })

  it('setup-blocks unknown v3 source affinity instead of inventing an account', () => {
    expect(() => planV3PoolLaunches({ runDir, envInfo, selected: [{ id: 'campaign:master' }],
      scenarios: [], events: [], dispatches: [], laneLimit: 5 })).toThrow(/SETUP_BLOCKED.*(?:SCENARIO|CAMPAIGN)_ID/)
  })

  it('keeps dependency eligibility and conservative shared-fixture ordering', () => {
    const evaluate = (candidate) => candidate.id === unit(3).id
      ? { eligible: false, reason: { code: 'DEPENDENCY_UNMET' } } : { eligible: true }
    const result = planBatchSlotFill({ runDir, envInfo, coverageManifest: shared,
      testable: [unit(1), unit(2), unit(3), unit(4)], evaluate,
      lanePlan: { lanes: 5, mode: 'parallel' }, activeUnitIds: [] })
    expect(result.selected.map((row) => row.id)).toEqual([unit(1).id, unit(4).id])
    expect(result.blocked.get(unit(3).id).code).toBe('DEPENDENCY_UNMET')
  })
})

 it('request assembly pins partial batches to the reviewed account and keeps passwords out of prompts', async () => {
   const root = mkdtempSync(join(tmpdir(), 'rq-')); roots.push(root)
   const scenario = { ...unit(4), title: 'Assigned account', priority: 'P0', steps: [] }
   const opts = { runDir: root, envInfo: { ...envInfo, envs: { library: {
     urls: { default: 'https://unit.example/library' }, users: { default: { user: 'creator', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
   } }, QA_LANE_4_PASS: 'prompt-secret-canary' }, selected: [scenario], parallel: true,
     laneSessions: [deriveLaneSessionName(root, 1)], generationFor: () => 1 }
   const { entries } = await buildExecutionRequests({ run: { strategy_test_run_dir: '/tmp/strategy' } }, opts)
   expect(entries[0].laneSession).toBe(deriveLaneSessionName(root, 4))
   expect(entries[0].prompt).toContain('username=ai-admin-4')
   expect(entries[0].prompt).toContain('QA_LANE_4_PASS')
   expect(entries[0].prompt).not.toContain('prompt-secret-canary')
   await expect(buildExecutionRequests({ run: { strategy_test_run_dir: '/tmp/strategy' } }, {
     ...opts, laneSessionFor: () => deriveLaneSessionName(root, 2),
   })).rejects.toThrow(/SETUP_BLOCKED/)
 })

 it('request assembly refuses two concurrent units assigned to the same lane', async () => {
   const root = mkdtempSync(join(tmpdir(), 'rq-')); roots.push(root)
   await expect(buildExecutionRequests({ run: { strategy_test_run_dir: '/tmp/strategy' } }, {
     runDir: root, envInfo, selected: [unit(1), unit(6)], parallel: true,
     laneSessions: [deriveLaneSessionName(root, 1), deriveLaneSessionName(root, 2)], generationFor: () => 1,
   })).rejects.toThrow(/SETUP_BLOCKED.*ASSIGNMENT_CONFLICT/)
 })

 it('keeps named restricted Library role slots while assigning default lane access', () => {
   const restricted = { user: 'no-read-role', pass_env: 'QA_LIBRARY_NO_READ_PASS' }
   const result = requiredLibraryPromptEnvironment({ ...envInfo, envs: { library: { users: {
     restricted, default: { user: 'creator', pass_env: 'QA_LIBRARY_DEFAULT_PASS' },
   } } } }, 4)
   expect(result.envs.library.users.restricted).toEqual(restricted)
   expect(result.envs.library.users.default).toEqual({ user: 'ai-admin-4', pass_env: 'QA_LANE_4_PASS' })
 })

 it('takes assigned source identity from the frozen manifest', () => {
   const forged = { ...unit(4), source_scenario_id: 'scenario-01' }
   const manifest = { execution_units: [{ ...unit(4), source_scenario_id: 'scenario-04' }] }
   expect(requiredLibraryLane(forged, manifest)).toBe(4)
 })

 it('does not assign required Library affinity to another declared surface', () => {
   expect(requiredLibraryLane({ ...unit(1), surface: 'Web.Report' })).toBeNull()
 })

 it('uses frozen campaign order for five v3 lanes and keeps each campaign canary on its master account', () => {
   const campaigns = Array.from({ length: 5 }, (_, index) => ({ id: `CMP-${index + 1}` }))
   const units = campaigns.flatMap((campaign) => ['master', 'canary'].map((role) => ({
     unit_id: `${campaign.id}:${role}`, campaign_id: campaign.id, role, surface: 'Library-Report',
   })))
   const manifest = { campaigns, execution_units: units }
   const selected = units.filter((row) => row.role === 'master').map((row) => ({ id: row.unit_id,
     source_scenario_id: 'scenario-01', v3: { campaign_id: 'forged' } }))
   const result = planV3PoolLaunches({ runDir, envInfo, selected, manifest, scenarios: selected,
     events: [], dispatches: [], laneLimit: 5 })
   expect(result.laneNumbers).toEqual([1, 2, 3, 4, 5])
   expect(result.launches).toHaveLength(5)
   expect(requiredLibraryLane({ id: 'CMP-4:canary', source_scenario_id: 'scenario-01' }, manifest)).toBe(4)
 })

 it('rejects unfrozen v3 source metadata even when it looks like a valid numbered scenario', () => {
   expect(() => requiredLibraryLane({ id: 'CMP-unknown:master', source_scenario_id: 'scenario-01',
     v3: { campaign_id: 'CMP-known' } }, { campaigns: [{ id: 'CMP-known' }], execution_units: [] }))
     .toThrow(/SETUP_BLOCKED.*CAMPAIGN_ID/)
 })
