// readRunCost over a qa-test-plan run (SPEC-plan-stage-trace §4, §6): the plan's trace, written by
// skills/qa-test-plan/scripts/stage.mjs, and a synthetic session transcript split into the plan's steps through
// the real run-cost path (runCost → runCostCore → runSteps), on real temp output and transcript roots.
// The owner's turn is gate wait with no AI time; a reopened step is a second window.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { main as stage } from '../../../../../qa-test-plan/scripts/stage.mjs'
import { QA_TEST_PLAN_GATE_STAGES } from '../../../../../qa-test-plan/scripts/lib/stages.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readRunCost } from '../../../lib/readers/usage/runCost.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { groupSessions } from '../../../lib/readers/usage/sessionRows.mjs'
import { readStamps } from '../../../lib/readers/usage/stamps.mjs'
import { RATES, t } from './runCostFixtures.mjs'

const SECRET = 'do-not-leak plan text'
const RUN = 'qa-test-plan/BCIN-6386-formal'
const MIN = 60_000
const PLAN = [
  ['sources', 0, 10], ['draft', 10, 30], ['model-author', 30, 50], ['model-run', 50, 60],
  ['model-author', 60, 70], ['coverage', 70, 80], ['freeze', 80, 90], ['owner-review', 90, 150],
]

let seq = 0
const assistant = (min) => {
  seq += 1
  return JSON.stringify({
    type: 'assistant', timestamp: t(min), requestId: `req-${seq}`,
    message: { id: `msg-${seq}`, model: 'm', role: 'assistant', content: [{ type: 'text', text: SECRET }], usage: { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  })
}
const human = (min) => JSON.stringify({ type: 'user', timestamp: t(min), message: { role: 'user', content: SECRET } })

describe('readRunCost: a qa-test-plan run split by its stage trace (real temp roots)', () => {
  let tmp, outputRoot, projects
  const write = (path, text) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text) }
  const runDir = () => join(outputRoot, ...RUN.split('/'))
  const traceStep = (name, open, close, extra = []) => {
    expect(stage(['--run-dir', runDir(), '--stage', name, '--open'], { now: t(open) }).code).toBe(0)
    expect(stage(['--run-dir', runDir(), '--stage', name, '--close', ...extra], { now: t(close) }).code).toBe(0)
  }

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-runcost-plan-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    mkdirSync(runDir(), { recursive: true })
    write(join(runDir(), 'receipts', 'session-claude-plan.json'),
      JSON.stringify({ schema: 1, skill: 'qa-test-plan', runtime: 'claude', sessionId: 'plan', startedAt: t(0), endedAt: t(150) }))
    PLAN.forEach(([name, open, close]) => traceStep(name, open, close, name === 'owner-review' ? ['--minutes', '12'] : []))
    // The model answers inside each step; nothing runs while the owner reviews; the owner answers at 150.
    write(join(projects, '-proj', 'plan.jsonl'), `${[human(0), ...[5, 20, 40, 55, 65, 75, 85].map(assistant), human(150)].join('\n')}\n`)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  const read = () => {
    const { stamps, quarantine } = readStamps(outputRoot)
    expect(quarantine).toEqual([])
    return readRunCost({ outputRoot, projectsDir: projects, sessions: groupSessions(stamps).sessions, readAt: t(2000), now: t(2000), rates: RATES })
  }

  it('the config names the plan trace, the owner gate and the session window', () => {
    expect(RUN_COST_CONFIG['qa-test-plan']).toEqual({ traceFile: 'trace.jsonl', gateSteps: ['owner-review'], stepsInWindow: true, agentTypeSteps: {} })
    expect(RUN_COST_CONFIG['qa-test-plan'].gateSteps).toEqual([...QA_TEST_PLAN_GATE_STAGES])
  })

  it('gives each step that ran a row, a reopened step a second row, in trace order', () => {
    const [row] = read().rows
    expect(row.id).toBe(`run-cost:claude:plan:${RUN}`)
    expect(row.facts).toMatchObject({ skill: 'qa-test-plan', runDir: RUN, stepsFrom: 'trace', sharedWith: [] })
    expect(row.source.ref).toBe(`output/${RUN}/trace.jsonl`)
    expect(row.facts.steps.map((s) => [s.name, s.usd])).toEqual([
      ['sources', 1], ['draft', 1], ['model-author', 1], ['model-run', 1], ['model-author', 1], ['coverage', 1], ['freeze', 1], ['owner-review', 0],
    ])
  })

  it('times model steps as wall and AI time, and the owner review as gate wait with zero AI time', () => {
    const steps = read().rows[0].facts.steps
    expect(steps.map((s) => [s.name, s.wallMs / MIN, s.gateWaitMs / MIN, s.aiMs / MIN])).toEqual([
      ['sources', 10, 0, 5], ['draft', 20, 0, 15], ['model-author', 20, 0, 20], ['model-run', 10, 0, 15],
      ['model-author', 10, 0, 10], ['coverage', 10, 0, 10], ['freeze', 10, 0, 10], ['owner-review', 0, 60, 0],
    ])
  })

  it('totals the run without the gate in its wall or AI time; the session reconciles and leaks no text', () => {
    const out = read()
    const [row] = out.rows
    expect(row.facts.totals).toMatchObject({ usd: 7, wallMs: 90 * MIN, gateWaitMs: 60 * MIN, aiMs: 85 * MIN })
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 7, rest: 0, total: 7 } })
    expect(JSON.stringify(out)).not.toContain(SECRET)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
  })
})
