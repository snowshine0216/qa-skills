import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyV2SchedulerSideEffects } from '../../lib/coverage-contract/v2SchedulerSideEffects.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const PRODUCER = 'scenario-01--Library-Report--authoring'
const CONSUMER = 'scenario-01--Library-Report--consumption'

function producerManifest(overrides = {}) {
  return {
    coverage_contract_version: 2,
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    source_scenarios: [{ id: 'scenario-01', title: 'Library report', priority: 'P1' }],
    execution_units: [
      {
        id: PRODUCER, source_scenario_id: 'scenario-01', surface: 'Library-Report',
        mode: 'authoring', kind: 'browser', coverage_depth: 'master',
      },
      {
        id: CONSUMER, source_scenario_id: 'scenario-01', surface: 'Library-Report',
        mode: 'consumption', kind: 'browser', coverage_depth: 'secondary',
      },
    ],
    checks: [
      {
        check_id: 'chk-producer', source_scenario_id: 'scenario-01', unit_id: PRODUCER,
        dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Library-Report',
        coverage_depth: 'master', status_kind: 'required',
      },
    ],
    dependencies: [{ from: PRODUCER, to: CONSUMER, type: 'requires_artifact' }],
    ...overrides,
  }
}

describe('applyV2SchedulerSideEffects — live producer identity on artifact_ready', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-v2-ready-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('stamps producer_identity.accountUsername from the dispatch ledger and a requirement', async () => {
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
      {
        stage: 'execution_v3', unit_kind: 'scenario', unit_id: PRODUCER, generation: 1,
        account_username: 'ai-admin-5',
      },
    ]))

    await applyV2SchedulerSideEffects({
      runDir,
      manifest: producerManifest(),
      containerDir: join(runDir, 'scenarios', PRODUCER),
      unitId: PRODUCER,
      resolvedStatus: 'pass',
    })

    const events = await readEvents(runDir)
    const ready = events.find((event) => event.kind === 'artifact_ready')
    expect(ready).toBeDefined()
    expect(ready.producer_identity.accountUsername).toBe('ai-admin-5')
    expect(ready.producer_identity.requirement).toBe('saved_object')
    expect(ready.producer_identity.fixtureOid).toBe('QA-Library-Report')
    expect(JSON.stringify(ready)).not.toMatch(/password/)
    expect(ready.scratch_fingerprint).toEqual(expect.any(String))
  })

  it('resolves the account from lane_auth.json when the dispatch has a session but no username', async () => {
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
      {
        stage: 'execution', unit_kind: 'scenario', unit_id: PRODUCER, generation: 1,
        session: 'qa-run-w2',
      },
    ]))
    writeFileSync(join(runDir, 'lane_auth.json'), JSON.stringify({
      lanes: [
        { lane: 1, session: 'qa-run-w1', user: 'ai-admin-1', status: 'authed' },
        { lane: 2, session: 'qa-run-w2', user: 'ai-admin-5', status: 'authed' },
      ],
    }))

    await applyV2SchedulerSideEffects({
      runDir,
      manifest: producerManifest(),
      containerDir: join(runDir, 'scenarios', PRODUCER),
      unitId: PRODUCER,
      resolvedStatus: 'fail',
    })

    const ready = (await readEvents(runDir)).find((event) => event.kind === 'artifact_ready')
    expect(ready.producer_identity.accountUsername).toBe('ai-admin-5')
    expect(ready.producer_identity.requirement).toBeTruthy()
  })

  it('digests result.instance_state when the executor recorded chips', async () => {
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
      {
        stage: 'execution', unit_kind: 'scenario', unit_id: PRODUCER, generation: 1,
        account_username: 'ai-admin-5',
      },
    ]))

    await applyV2SchedulerSideEffects({
      runDir,
      manifest: producerManifest(),
      containerDir: join(runDir, 'scenarios', PRODUCER),
      unitId: PRODUCER,
      resolvedStatus: 'pass',
      result: { instance_state: { viewFilterChips: ['Electronics'], instanceId: 'inst-w5' } },
    })

    const ready = (await readEvents(runDir)).find((event) => event.kind === 'artifact_ready')
    expect(ready.producer_identity.instanceStateDigest).toEqual(expect.any(String))
    expect(ready.producer_identity.instanceStateDigest).not.toBeNull()
  })
})
