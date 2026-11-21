import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')

const issue = (key, updated) => ({
  key,
  fields: { summary: key + ' s', status: { name: 'Ready For Validation' }, updated, labels: [] },
})

const deps = (over = {}) => {
  const calls = []
  return {
    calls,
    env: {},
    listIssues: async () => [issue('B-2', '2026-11-02T00:00:00.000+0000'), issue('A-1', '2026-11-01T00:00:00.000+0000')],
    runJira: async (args) => { calls.push(args) },
    ...over,
  }
}

describe('runVerify list', () => {
  it('prints the oldest-updated defect first', async () => {
    const res = await runVerify(['list'], deps())
    expect(res.code).toBe(0)
    expect(res.stdout.indexOf('A-1')).toBeLessThan(res.stdout.indexOf('B-2'))
  })
  it('--json emits summaries', async () => {
    const res = await runVerify(['list', '--json'], deps())
    expect(JSON.parse(res.stdout).map((i) => i.key)).toEqual(['A-1', 'B-2'])
  })
  it('reports an empty queue', async () => {
    const res = await runVerify(['list'], deps({ listIssues: async () => [] }))
    expect(res.code).toBe(0)
    expect(res.stdout).toMatch(/no defects/i)
  })
  it('exits 3 when Jira fails', async () => {
    const res = await runVerify(['list'], deps({ listIssues: async () => { throw new Error('401') } }))
    expect(res.code).toBe(3)
    expect(res.stderr).toContain('401')
  })
})

describe('runVerify apply', () => {
  it('without --confirmed prints the plan, touches nothing, exits 4', async () => {
    const d = deps()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass'], d)
    expect(res.code).toBe(4)
    expect(res.stdout).toContain('ai-verify-pass')
    expect(d.calls).toEqual([])
  })
  it('--confirmed on pass labels then closes with the configured transition', async () => {
    const d = deps({ env: { JIRA_RTT_CLOSE_TRANSITION: 'Closed' } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(0)
    expect(d.calls).toEqual([
      ['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input'],
      ['issue', 'move', 'BCIN-1', 'Closed'],
    ])
  })
  it('--confirmed on blocked only labels', async () => {
    const d = deps()
    await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed'], d)
    expect(d.calls).toEqual([['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-blocked', '--no-input']])
  })
  it('does not close when labelling fails', async () => {
    const calls = []
    const d = deps({
      runJira: async (args) => { calls.push(args); throw new Error('label denied') },
    })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(3)
    expect(calls).toHaveLength(1)
  })
  it('exits 1 on a bad verdict or missing key', async () => {
    expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'maybe'], deps())).code).toBe(1)
    expect((await runVerify(['apply', '--verdict', 'pass'], deps())).code).toBe(1)
  })
})

describe('runVerify apply --run-dir', () => {
  const RUN_DIR = '/main/output/defect-verify/BCIN-1/20261121T0905Z-claude'
  const traced = (over = {}) => {
    const traces = []
    return deps({
      traces,
      now: () => new Date('2026-11-21T09:05:30.000Z'),
      appendTrace: async (runDir, record) => { traces.push({ runDir, record }); return { written: true, errors: [] } },
      ...over,
    })
  }

  it('records apply open before the Jira steps and close after', async () => {
    const order = []
    const d = traced()
    const base = d.appendTrace
    d.appendTrace = async (r, rec) => { order.push(`trace:${rec.lifecycle}`); return base(r, rec) }
    d.runJira = async (args) => { order.push(`jira:${args[1]}`) }
    const res = await runVerify(['apply', '--run-dir', RUN_DIR, 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(0)
    expect(order).toEqual(['trace:open', 'jira:edit', 'jira:move', 'trace:close'])
    expect(d.traces.map((t) => t.record.stage)).toEqual(['apply', 'apply'])
    expect(d.traces[0].runDir).toBe(RUN_DIR)
  })
  it('records fail and keeps exit 3 when Jira fails', async () => {
    const d = traced({ runJira: async () => { throw new Error('label denied') } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(3)
    expect(d.traces.map((t) => t.record.lifecycle)).toEqual(['open', 'fail'])
    expect(d.traces[1].record.reason).toContain('label denied')
  })
  it('records nothing without --confirmed and still exits 4', async () => {
    const d = traced()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(4)
    expect(d.traces).toEqual([])
  })
  it('a failed recording only warns; apply still succeeds', async () => {
    const d = traced({ appendTrace: async () => { throw new Error('disk gone') } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(0)
    expect(d.calls).toHaveLength(1)
    expect(res.stderr).toMatch(/warning.*disk gone/i)
  })
})

describe('runVerify usage', () => {
  it('exits 1 on an unknown verb', async () => {
    expect((await runVerify(['nope'], deps())).code).toBe(1)
  })
  it('lists the run verbs in the usage text', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    for (const verb of ['start <KEY>', 'end <RUN_DIR>', 'step <RUN_DIR>', '--run-dir']) expect(stderr).toContain(verb)
  })
})

describe('verify.mjs entry', () => {
  it('apply without --confirmed exits 4 and prints the plan', () => {
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'apply', 'BCIN-1', '--verdict', 'failed'], {
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(4)
    expect(r.stdout).toContain('ai-verify-failed')
  })
})
