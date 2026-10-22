import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { readExecutionHandoff } from '../../lib/execution-findings/resume.mjs'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { capture, concurrentObservations, findingsFixture, oldResult, retainFindingEvidence, UNIT } from './v3ExecutionFindingsFixtures.mjs'
const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })
function setup(changes) {
  fixture = findingsFixture(changes)
  for (const [key, value] of Object.entries(fixture.env)) vi.stubEnv(key, value)
  browser.mockReset().mockImplementation(successfulBrowser)
  return fixture
}
const dispatch = (opts = {}) => runV3Execution(fixture.state,
  { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir, ...opts }, fixture.manifest).catch((error) => error)
const manifestText = () => readFileSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'), 'utf8')
function registerTest06RetainsACompleteExecutorStoppi() {
  it('retains a complete executor-stopping blocker before its blocked result without pass credit', async () => {
    setup()
    expect((await dispatch()).message).toBe('spawn')
    const saved = capture(fixture, { category: 'blocker', record_id: 'revenue-save-blocker',
      original_disposition: 'blocked', decision_reason: 'Document model load timeout prevents Save.',
      intended_steps: ['Click Save after the timeout is resolved.'] })
    expect(saved.status, saved.stderr).toBe(0)
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.records[0]).toMatchObject({ category: 'blocker', readiness: { state: 'complete' } })
    const text = readFileSync(join(fixture.runDir, handoff.records[0].record_path), 'utf8')
    for (const fact of ['qa-revenue-author', 'Report Author', 'Finance Analytics', '11.5.020',
      'Finance Shared Reports', 'Revenue by Region', '1. Open Finance Shared Reports', '2. Open Revenue Overview']) {
      expect(text).toContain(fact)
    }
    expect(text).not.toContain('secret-fixture')
    retainFindingEvidence(fixture, 'executor-blocker')
    expect(existsSync(join(fixture.runDir, 'scenarios', UNIT, 'result.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(fixture.runDir, 'coverage_v3_unit_journal.json'))).events).toEqual([])
  })
}

function registerTest07KeepsRetryEvidenceAttributable() {
  it('keeps retry evidence attributable and does not let recovered issue state unlock a dependency', async () => {
    setup([{ status: 'blocked' }, { depends_on: ['campaign_00000001'] }])
    expect(capture(fixture, { evidence: ['capture.json'] }).status).toBe(0)
    expect(capture(fixture, { observation_id: 'new-build', state: 'recovered', context: {
      unit_id: UNIT, mode: 'v3', attempt: 2, build: '11.5.021', url: 'https://synthetic.invalid/#/new-report',
    }, steps: undefined, current_state: undefined, next_action: 'Confirm the actual account before continuing.' }).status).toBe(0)
    await dispatch()
    const record = (await readExecutionHandoff({ runDir: fixture.runDir })).records.find((row) => row.category === 'issue')
    expect(record.history).toHaveLength(2)
    expect(record.evidence).toEqual([])
    expect(record.history[0].evidence).toEqual(['capture.json'])
    expect(record.steps).toEqual([])
    expect(record.context.username).toMatch(/Unavailable/)
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(browser).not.toHaveBeenCalled()
    expect(JSON.parse(readFileSync(join(fixture.runDir, 'coverage_v3_unit_journal.json'))).events).toEqual([])
  })
}

function registerTest08ResumesConcurrentAcknowledgedU() {
  it('resumes concurrent acknowledged updates with the existing v3 generation and no invented pass', async () => {
    setup()
    expect(capture(fixture).status).toBe(0)
    const updates = await concurrentObservations(fixture)
    expect(updates.every((row) => JSON.parse(row.stdout).stored)).toBe(true)
    writeFileSync(join(fixture.runDir, 'events.jsonl'), [{
      kind: 'scenario_start', stage: 'execution', id: UNIT, scenario_id: UNIT, attempt: 1,
      timestamp: '2026-10-22T01:00:00Z',
    }, { kind: 'scenario_attempt_stalled', stage: 'execution', id: UNIT, scenario_id: UNIT, attempt: 1,
      timestamp: '2026-10-22T01:01:00Z' }].map(JSON.stringify).join('\n') + '\n')
    expect((await dispatch()).message).toBe('spawn')
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.records[0].history).toHaveLength(4)
    expect(new Set(handoff.records[0].history.map((row) => row.observation_id)).size).toBe(4)
    expect(JSON.parse(manifestText()).requests[0]).toMatchObject({ generation: 2, scenario_id: UNIT })
    expect(manifestText()).toContain('Independent Save trial 1 observed the timeout.')
    expect(manifestText()).toContain('Independent Save trial 2 observed the timeout.')
    expect(manifestText()).toContain('Independent Save trial 3 observed the timeout.')
    expect(JSON.parse(readFileSync(join(fixture.runDir, 'coverage_v3_unit_journal.json'))).events).toEqual([])
  })
}

function registerTest09RetainsAnAttributedCapturePaus() {
  it('retains an attributed capture pause after storage repair until that preserved observation succeeds', async () => {
    setup([{ status: 'blocked', reason: 'Revenue Overview is unavailable.' }, {}])
    writeFileSync(join(fixture.runDir, 'execution-findings'), 'temporary storage fault')
    expect(capture(fixture).status).toBe(3)
    rmSync(join(fixture.runDir, 'execution-findings'))
    expect((await dispatch()).message).toBe('spawn')
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.paused_unit_ids).toContain(UNIT)
    expect(handoff.records.some((row) => row.context.unit_id === UNIT)).toBe(false)
    expect(capture(fixture).status).toBe(0)
    expect((await readExecutionHandoff({ runDir: fixture.runDir })).paused_unit_ids).not.toContain(UNIT)
  })
}

function registerTest10ExplainsTypedV3JournalBlocksIn() {
  it('explains typed v3 journal blocks in readable prose while retaining the original reason', async () => {
    setup([{}, { fixture: 'FX-1' }])
    oldResult(fixture, UNIT, { status: 'blocked', failure_kind: 'fixture',
      observations: ['Revenue Overview could not be opened.'] })
    await dispatch()
    const blockers = (await readExecutionHandoff({ runDir: fixture.runDir })).records
      .filter((row) => row.category === 'blocker')
    expect(blockers).toHaveLength(2)
    expect(blockers.every((row) => row.decision_reason.includes('shared prerequisite fixture'))).toBe(true)
    expect(blockers.every((row) => row.decision_reason.includes('Original journal reason: fixture'))).toBe(true)
    expect(blockers.find((row) => row.context.unit_id === UNIT).trials).toMatch(/Unavailable/)
    expect(browser).not.toHaveBeenCalled()
  })
}

describe('v3 dispatcher execution findings lifecycle', () => {
  registerTest06RetainsACompleteExecutorStoppi()
  registerTest07KeepsRetryEvidenceAttributable()
  registerTest08ResumesConcurrentAcknowledgedU()
  registerTest09RetainsAnAttributedCapturePaus()
  registerTest10ExplainsTypedV3JournalBlocksIn()
})
