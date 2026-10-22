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
describe('v3 dispatcher execution findings lifecycle', () => {
  it('repairs and reads observed mutations before dispatch and retains recovered issues before any result', async () => {
    setup()
    const saved = capture(fixture)
    expect(saved.status, saved.stderr).toBe(0)
    const record = JSON.parse(saved.stdout)
    rmSync(join(fixture.runDir, 'execution-findings/index.md'))
    rmSync(join(fixture.runDir, record.record_path))
    expect((await dispatch()).message).toBe('spawn')
    expect(manifestText()).toContain('Revenue by Region remains selected and the timeout dialog is open.')
    expect(manifestText()).toContain('Click OK in Document model load timeout, then click Save once.')
    expect(JSON.parse(manifestText()).requests[0].dispatch.args.task).toContain('"mode": "v3"')
    expect(existsSync(join(fixture.runDir, record.record_path))).toBe(true)
    const recovered = capture(fixture, { observation_id: 'save-recovered', state: 'recovered',
      observation: 'Clicking OK and Save succeeded.', actual: 'Revenue Overview saved successfully after dismissing the timeout.',
      current_state: 'Revenue Overview is saved with Revenue by Region selected and no dialog open.',
      disposition: 'Recovered after one failed Save and one successful retry.', trials: 'One failed Save and one successful retry.',
      next_action: 'Restore the Revenue by Region filter.' })
    expect(recovered.status, recovered.stderr).toBe(0)
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.records[0]).toMatchObject({ state: 'recovered', history: expect.any(Array) })
    expect(handoff.records[0].history).toHaveLength(2)
    expect(readLiveProgress(fixture.runDir).execution_findings.index_path).toBe('execution-findings/index.md')
    expect(existsSync(join(fixture.runDir, 'scenarios', UNIT, 'result.json'))).toBe(false)
    expect(JSON.stringify(handoff)).not.toContain('secret-fixture')
    retainFindingEvidence(fixture, 'recovered-issue')
  })
  it('records original deliberate dispositions and dependency blockers without excluding pending or conditional work', async () => {
    setup([{},
      { status: 'deferred', reason: 'The operator approved deferring PDF export until the PDF service is restored.' },
      { status: 'manual_required', reason: 'A human must validate the native desktop export dialog.' },
      { status: 'unsupported', reason: 'The current build does not support Excel export.' },
      { status: 'blocked', reason: 'The Revenue Overview report is unavailable to the required account.' },
      { depends_on: ['campaign_00000005'] }, { status: 'conditional' }])
    const before = readFileSync(join(fixture.runDir, 'coverage_execution_manifest.json'), 'utf8')
    expect((await dispatch()).message).toBe('spawn')
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.records.filter((row) => row.category === 'excluded_case')
      .map((row) => row.original_disposition).sort()).toEqual(['deferred', 'manual_required', 'unsupported'])
    expect(handoff.records.filter((row) => row.category === 'blocker')).toHaveLength(2)
    const text = handoff.records.map((row) => readFileSync(join(fixture.runDir, row.record_path), 'utf8')).join('\n')
    expect(text).toContain('The operator approved deferring PDF export until the PDF service is restored.')
    expect(text).toContain('Save Revenue Overview in the Finance Shared Reports folder')
    expect(text).toContain('Click Save in the Revenue Overview report toolbar')
    expect(text).not.toContain('CMP-')
    expect(handoff.records.some((row) => row.context.unit_id === UNIT)).toBe(false)
    expect(handoff.records.some((row) => row.context.unit_id === 'campaign_00000007:master')).toBe(false)
    expect(readFileSync(join(fixture.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
    expect(JSON.parse(readFileSync(join(fixture.runDir, 'coverage_v3_unit_journal.json'))).events).toEqual([])
    retainFindingEvidence(fixture, 'orchestrator-dispositions')
  })
  it('pauses the failed capture unit while dispatching unrelated proven-fresh work', async () => {
    setup([{}, {}])
    writeFileSync(join(fixture.runDir, 'execution-findings'), 'preserve unavailable store bytes')
    const rejected = capture(fixture)
    expect(rejected.status).toBe(3)
    expect(rejected.stderr).toContain('EXECUTION_FINDINGS_CAPTURE_PAUSED')
    const result = await dispatch()
    expect(result.message).toBe('spawn')
    const requests = JSON.parse(manifestText()).requests
    expect(requests.map((row) => row.scenario_id)).toEqual(['campaign_00000002:master'])
    expect(readFileSync(join(fixture.runDir, 'execution-findings'), 'utf8')).toBe('preserve unavailable store bytes')
    expect(readLiveProgress(fixture.runDir).execution_findings.failures[0].unit_id).toBe(UNIT)
  })
  it('holds legacy v3 journal work when an unavailable store cannot prove a fresh execution', async () => {
    setup([{}, {}])
    writeFileSync(join(fixture.runDir, 'execution-findings'), 'preserve unavailable store bytes')
    expect(capture(fixture).status).toBe(3)
    writeFileSync(join(fixture.runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events: [
      { unit_id: 'campaign_00000002:master', status: 'pending', attempt: 1, reason: 'retry', evidence: null },
    ], paused: false }))
    const result = await dispatch()
    expect(result?.message).not.toBe('spawn')
    expect(existsSync(join(fixture.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(browser).not.toHaveBeenCalled()
  })
  it('reconstructs only the selected historical failed unit without rewriting results or inventing observed facts', async () => {
    setup([{}, {}])
    oldResult(fixture, UNIT, { status: 'fail', failure_kind: 'product_assertion', observations: ['Save timed out in Revenue Overview.'] })
    oldResult(fixture, 'campaign_00000002:master', { status: 'fail', failure_kind: 'product_assertion', observations: ['A different historical failure.'] })
    const path = join(fixture.runDir, 'scenarios', UNIT, 'result.json')
    const before = readFileSync(path, 'utf8')
    await dispatch({ scenarioFilter: UNIT })
    const handoff = await readExecutionHandoff({ runDir: fixture.runDir })
    expect(handoff.records.filter((row) => row.category === 'issue')).toHaveLength(1)
    const record = handoff.records.find((row) => row.category === 'issue')
    expect(record.provenance).toMatchObject({ kind: 'reconstructed', source_path: `scenarios/${UNIT}/result.json` })
    expect(record.context.url).toMatch(/Unavailable/)
    expect(record.context.username).toMatch(/Unavailable/)
    expect(record.context.mode).toBe('v3')
    expect(record.affected_cases[0].name).toBe('Save Revenue Overview in the Finance Shared Reports folder')
    expect(handoff.records.find((row) => row.category === 'excluded_case').affected_cases[0].name)
      .toBe('Save Revenue Overview in the Finance Shared Reports folder')
    expect(record.steps).toEqual([])
    expect(readFileSync(path, 'utf8')).toBe(before)
    expect(browser).not.toHaveBeenCalled()
  })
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
})
