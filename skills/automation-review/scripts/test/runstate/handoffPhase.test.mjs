import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { handoffPhase, refreshHandoff } from '../../lib/runstate/handoffPhase.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { PROFILE, approval, decidedCase, handResult } from '../handoff/fixtures.mjs'

let root
let runDir
const clock = () => new Date('2026-11-18T05:00:00Z')
const RUN = Object.freeze({ apiVersion: 'automation-review/v1', runId: 'synth:2026-11-18', profile: 'synth', reviewDate: '2026-11-18', state: 'rendered', history: [], phases: [], errors: [] })
const ctx = () => ({ runDir, clock, profile: PROFILE, dataRoot: root })
const PATTERNS = ['save']

const cases = () => [decidedCase(), decidedCase({ tcId: 'TC1002', hand: handResult('FAIL PRODUCT') }), decidedCase({ tcId: 'BCIN-5_01', cls: 'ENV' })]

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-handoffphase-')))
  runDir = join(root, 'output', 'automation-review', 'synth', '2026-11-18')
  mkdirSync(join(runDir, 'cases'), { recursive: true })
  cases().forEach((k) => writeFileSync(join(runDir, 'cases', `${slug(k.caseId)}.json`), JSON.stringify(k)))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('handoffPhase: rendered → handed-off', () => {
  it('writes the packets and QUEUE.md, records the phase and the handoff summary, traces open/close', async () => {
    const out = await handoffPhase(ctx(), RUN, { patterns: PATTERNS })
    expect(out.error).toBeUndefined()
    expect(out.run.state).toBe('handed-off')
    expect(out.run.phases.at(-1)).toEqual({ name: 'handoff', startedAt: '2026-11-18T05:00:00Z', endedAt: '2026-11-18T05:00:00Z' })
    expect(out.run.handoff).toEqual({
      queue: 'handoff/QUEUE.md', packets: 3, ready: 1, waiting: 2, byTarget: { 'qa-test': 1, diagnose: 1, fix: 0, jira: 1 }, generatedAt: '2026-11-18T05:00:00Z',
    })
    expect(out.report).toMatchObject({ packets: 3, ready: 1, waiting: 2, queue: join(runDir, 'handoff', 'QUEUE.md') })
    const queue = readFileSync(join(runDir, 'handoff', 'QUEUE.md'), 'utf8')
    expect(queue).toContain('waiting for Approval for diagnose')
    expect(existsSync(join(runDir, 'handoff', 'qa-test', `${slug(cases()[0].caseId)}.md`))).toBe(true)
    const records = stageRecordsOf(readFileSync(traceFile(runDir), 'utf8')).filter((r) => r.stage === 'handoff')
    expect(records.map((r) => r.lifecycle)).toEqual(['open', 'close'])
  })

  it('reads approvals from the data root registry', async () => {
    const [, product] = cases()
    mkdirSync(join(root, 'output', 'automation-review', 'registry'), { recursive: true })
    writeFileSync(approvalsPath(root), `${JSON.stringify(approval(product.caseId, 'diagnose'))}\n`)
    const out = await handoffPhase(ctx(), RUN, { patterns: PATTERNS })
    expect(out.run.handoff).toMatchObject({ ready: 2, waiting: 1 })
  })

  it('an invalid approvals file stops before writing anything; the state stays rendered', async () => {
    mkdirSync(join(root, 'output', 'automation-review', 'registry'), { recursive: true })
    writeFileSync(approvalsPath(root), '{broken\n')
    const out = await handoffPhase(ctx(), RUN, { patterns: PATTERNS })
    expect(out.error).toMatchObject({ exitCode: 1, error: 'INVALID_APPROVALS', path: approvalsPath(root), errors: [expect.stringMatching(/L1: not JSON/)] })
    expect(out.run.state).toBe('rendered')
    expect(existsSync(join(runDir, 'handoff'))).toBe(false)
  })
})

describe('refreshHandoff', () => {
  it('regenerates the packets without a state change or a trace record', async () => {
    const first = await handoffPhase(ctx(), RUN, { patterns: PATTERNS })
    const [, product] = cases()
    mkdirSync(join(root, 'output', 'automation-review', 'registry'), { recursive: true })
    writeFileSync(approvalsPath(root), `${JSON.stringify(approval(product.caseId, 'jira'))}\n`)
    const out = await refreshHandoff(ctx(), first.run, { patterns: PATTERNS })
    expect(out.run.state).toBe('handed-off')
    expect(out.run.phases).toEqual(first.run.phases)
    expect(out.run.handoff).toMatchObject({ ready: 2, waiting: 1 })
    expect(stageRecordsOf(readFileSync(traceFile(runDir), 'utf8')).filter((r) => r.stage === 'handoff')).toHaveLength(2)
  })
})
