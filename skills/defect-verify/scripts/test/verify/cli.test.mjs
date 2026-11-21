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

describe('runVerify usage', () => {
  it('exits 1 on an unknown verb', async () => {
    expect((await runVerify(['nope'], deps())).code).toBe(1)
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
