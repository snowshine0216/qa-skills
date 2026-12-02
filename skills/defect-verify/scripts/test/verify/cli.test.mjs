import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'
import { QUEUE_JQL } from '../../lib/verify/query.mjs'
import { consumptionQueueJql } from '../../../../../lib/qa-owners/consumption.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')

const issue = (key, updated) => ({
  key,
  fields: { summary: key + ' s', status: { name: 'Ready For Validation' }, updated, labels: [] },
})

// GET /rest/api/3/issue/<KEY>/transitions .transitions for a BCVE defect in Ready For Validation.
const BCVE_TRANSITIONS = Object.freeze([
  { id: '31', name: 'Resolve', to: { name: 'Done' } },
  { id: '41', name: 'Validation In Progress', to: { name: 'Validation In Progress' } },
  { id: '11', name: 'To Do', to: { name: 'To Do' } },
  { id: '21', name: 'In Progress', to: { name: 'In Progress' } },
])

const deps = (over = {}) => {
  const calls = []
  const fetched = []
  return {
    calls,
    fetched,
    env: {},
    listIssues: async () => [issue('B-2', '2026-11-02T00:00:00.000+0000'), issue('A-1', '2026-11-01T00:00:00.000+0000')],
    runJira: async (args) => { calls.push(args) },
    fetchTransitions: async (key) => { fetched.push(key); return BCVE_TRANSITIONS },
    ...over,
  }
}

const RESOLVE_LINE = 'close: jira issue move BCIN-1 Resolve   (transition 31: Resolve -> Done)'

describe('runVerify list scope (auto-mode A4)', () => {
  const capture = () => {
    const queries = []
    return { queries, d: deps({ listIssues: async (where) => { queries.push(where); return [] } }) }
  }
  it('list queries the consumption QA owners, ORDER BY split off', async () => {
    const { queries, d } = capture()
    await runVerify(['list'], d)
    expect(queries).toEqual([consumptionQueueJql().replace(/ ORDER BY.*$/, '')])
  })
  it('list --mine queries the currentUser queue', async () => {
    const { queries, d } = capture()
    await runVerify(['list', '--mine', '--json'], d)
    expect(queries).toEqual([QUEUE_JQL.replace(/ ORDER BY.*$/, '')])
  })
})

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
  it('leaves out not-testable defects, in both queues (V3.4)', async () => {
    const nt = { ...issue('C-3', '2026-10-01T00:00:00.000+0000'), fields: { ...issue('C-3', 'x').fields, labels: ['ai-verify-not-testable'] } }
    for (const extra of [[], ['--mine']]) {
      const d = deps({ listIssues: async () => [nt, issue('A-1', '2026-11-01T00:00:00.000+0000')] })
      const res = await runVerify(['list', '--json', ...extra], d)
      expect(JSON.parse(res.stdout).map((i) => i.key)).toEqual(['A-1'])
    }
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
  it('names the verb and keeps the Jira wording when Jira fails', async () => {
    const res = await runVerify(['list'], deps({ listIssues: async () => { throw new Error('401') } }))
    expect(res.stderr).toBe('list failed: Jira error: 401\n')
  })
})

describe('runVerify apply', () => {
  it('without --confirmed prints the plan naming the transition from Jira, touches nothing, exits 4', async () => {
    const d = deps()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass'], d)
    expect(res.code).toBe(4)
    expect(res.stdout).toContain('ai-verify-pass')
    expect(res.stdout).toContain(RESOLVE_LINE)
    expect(d.fetched).toEqual(['BCIN-1'])
    expect(d.calls).toEqual([])
  })
  it('--confirmed on pass labels then closes with the transition that leads to Done', async () => {
    const d = deps()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain(RESOLVE_LINE)
    expect(d.calls).toEqual([
      ['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input'],
      ['issue', 'move', 'BCIN-1', 'Resolve'],
    ])
  })
  it('DEFECT_VERIFY_CLOSE_TRANSITION overrides the transition by name', async () => {
    const d = deps({ env: { DEFECT_VERIFY_CLOSE_TRANSITION: 'to do' } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(0)
    expect(d.calls[1]).toEqual(['issue', 'move', 'BCIN-1', 'To Do'])
  })
  it('the old JIRA_RTT_CLOSE_TRANSITION is ignored', async () => {
    const d = deps({ env: { JIRA_RTT_CLOSE_TRANSITION: 'Closed' } })
    await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(d.calls[1]).toEqual(['issue', 'move', 'BCIN-1', 'Resolve'])
  })
  it('failed and blocked never fetch transitions', async () => {
    for (const args of [['--verdict', 'failed'], ['--verdict', 'blocked', '--confirmed']]) {
      const d = deps({ fetchTransitions: async () => { throw new Error('should not fetch') } })
      const res = await runVerify(['apply', 'BCIN-1', ...args], d)
      expect(res.code).not.toBe(3)
      expect(res.stdout).not.toMatch(/close:/)
    }
  })
  it('no transition to Done exits 3 before any Jira write and lists the transitions', async () => {
    const d = deps({ fetchTransitions: async () => BCVE_TRANSITIONS.slice(1) })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(3)
    expect(d.calls).toEqual([])
    expect(res.stderr).toMatch(/no transition leads to Done/)
    expect(res.stderr).toContain('To Do -> To Do (11)')
  })
  it('an override that matches nothing exits 3 before any Jira write', async () => {
    const d = deps({ env: { DEFECT_VERIFY_CLOSE_TRANSITION: 'Done' } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed'], d)
    expect(res.code).toBe(3)
    expect(d.calls).toEqual([])
    expect(res.stderr).toContain('Resolve -> Done (31)')
  })
  it('a transitions fetch error exits 3 before any Jira write, with or without --confirmed', async () => {
    for (const extra of [[], ['--confirmed']]) {
      const d = deps({ fetchTransitions: async () => { throw new Error('timed out after 50 ms') } })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', ...extra], d)
      expect(res.code).toBe(3)
      expect(res.stderr).toMatch(/timed out after 50 ms/)
      expect(d.calls).toEqual([])
    }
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
  const APPROVED = [
    { kind: 'stage', stage: 'approve-verdict', lifecycle: 'open', ts: '2026-11-21T09:04:00.000Z' },
    { kind: 'stage', stage: 'approve-verdict', lifecycle: 'close', ts: '2026-11-21T09:05:00.000Z' },
  ]
  const traced = (over = {}) => {
    const traces = []
    const written = []
    return deps({
      traces,
      written,
      now: () => new Date('2026-11-21T09:05:30.000Z'),
      appendTrace: async (runDir, record) => { traces.push({ runDir, record }); return { written: true, errors: [] } },
      writeJson: (path, value) => { written.push({ path, value }) },
      readTrace: () => APPROVED,
      ...over,
    })
  }
  const applyJson = (d) => {
    expect(d.written.map((w) => w.path)).toEqual([`${RUN_DIR}/apply.json`])
    return d.written[0].value
  }

  it('writes apply.json with the plan and outcome "planned" when not confirmed', async () => {
    const d = traced()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(4)
    expect(applyJson(d)).toEqual({
      key: 'BCIN-1',
      verdict: 'pass',
      plan: [
        { kind: 'label', args: ['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input'] },
        { kind: 'close', args: ['issue', 'move', 'BCIN-1', 'Resolve'], transition: { id: '31', name: 'Resolve', to: 'Done' } },
      ],
      confirmed: false,
      transition: { id: '31', name: 'Resolve', to: 'Done' },
      outcome: 'planned',
      exitCode: 4,
      at: '2026-11-21T09:05:30.000Z',
    })
  })
  it('writes apply.json with outcome "applied" after a confirmed apply', async () => {
    const d = traced()
    await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(applyJson(d)).toMatchObject({ verdict: 'blocked', confirmed: true, transition: null, outcome: 'applied', exitCode: 0 })
  })
  it('writes apply.json with outcome "failed" and the error when Jira fails', async () => {
    const d = traced({ runJira: async () => { throw new Error('label denied') } })
    await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(applyJson(d)).toMatchObject({ outcome: 'failed', exitCode: 3, error: 'label denied' })
  })
  it('writes apply.json with outcome "failed" when no close transition is found', async () => {
    const d = traced({ fetchTransitions: async () => [] })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(3)
    expect(applyJson(d)).toMatchObject({ outcome: 'failed', exitCode: 3, plan: null, transition: null })
    expect(applyJson(d).error).toMatch(/no transition leads to Done/)
  })
  it('a failed apply.json write only warns', async () => {
    const d = traced({ writeJson: () => { throw new Error('read-only fs') } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'failed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(4)
    expect(res.stderr).toMatch(/warning.*apply\.json.*read-only fs/i)
  })
  it('a --run-dir outside output/defect-verify writes no apply.json and warns', async () => {
    const d = traced()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'failed', '--run-dir', '/tmp/elsewhere'], d)
    expect(res.code).toBe(4)
    expect(d.written).toEqual([])
    expect(res.stderr).toMatch(/warning.*apply\.json/i)
  })
  it('writes no apply.json without --run-dir', async () => {
    const d = traced()
    await runVerify(['apply', 'BCIN-1', '--verdict', 'failed'], d)
    expect(d.written).toEqual([])
  })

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
  it('a confirmed apply is refused with exit 2 before any Jira call until approve-verdict closed ok', async () => {
    const d = traced({ readTrace: () => [APPROVED[0]] })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/approve-verdict/)
    expect(d.fetched).toEqual([])
    expect(d.calls).toEqual([])
    expect(d.traces).toEqual([])
    expect(d.written).toEqual([])
  })
  it('a confirmed apply with a --run-dir outside output/defect-verify is refused with exit 2', async () => {
    const d = traced()
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed', '--run-dir', '/tmp/elsewhere'], d)
    expect(res.code).toBe(2)
    expect(d.calls).toEqual([])
  })
  it('the plan printout (no --confirmed) does not need the gate', async () => {
    const d = traced({ readTrace: () => [] })
    expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)).code).toBe(4)
  })
  it('a failed recording only warns; apply still succeeds', async () => {
    const d = traced({ appendTrace: async () => { throw new Error('disk gone') } })
    const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed', '--run-dir', RUN_DIR], d)
    expect(res.code).toBe(0)
    expect(d.calls).toHaveLength(1)
    expect(res.stderr).toMatch(/warning.*disk gone/i)
  })

  describe('auto mode (auto-mode A3)', () => {
    const BLOCKED = { verdict: 'blocked', blocked: { category: 'env-down', reason: 'env down', workarounds: ['fallback env also down'] } }
    const autoReader = (results) => (p) => (p.endsWith('/results.json') ? results : { mode: 'auto', at: 'x' })
    const OTHER = { fields: { assignee: { accountId: 'someone-else' } } }
    const XUYIN_ISSUE = { fields: { assignee: { accountId: '5c6689ca27daf22edc5dc5be' } } }
    const auto = (over = {}) => traced({ readJson: autoReader(BLOCKED), readTrace: () => [], fetchIssueWithNames: async () => OTHER, ...over })
    it.each([
      ['unset', {}, []],
      ['false', { DEFECT_VERIFY_AUTO_CLOSE: 'false' }, []],
      ['invalid', { DEFECT_VERIFY_AUTO_CLOSE: 'TRUE' }, []],
      ['explicit --confirmed', {}, ['--confirmed']],
    ])('auto close %s leaves a passed defect open after applying its label', async (_name, env, extra) => {
      const d = auto({ env })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR, ...extra], d)
      expect(res.code).toBe(0)
      expect(res.stdout).not.toContain('close:')
      expect(d.calls).toEqual([['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input']])
      expect(d.fetched).toEqual([])
      expect(d.traces.map((t) => t.record.lifecycle)).toEqual(['open', 'close'])
      expect(applyJson(d)).toMatchObject({ confirmed: true, transition: null, outcome: 'applied', exitCode: 0, awaiting_owner: true })
    })
    it('only an applied auto pass left open awaits its owner (V4.1)', async () => {
      const closed = auto({ env: { DEFECT_VERIFY_AUTO_CLOSE: 'true' } })
      await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], closed)
      expect(applyJson(closed)).not.toHaveProperty('awaiting_owner')
      const failed = auto({ readJson: autoReader({ verdict: 'failed' }) })
      await runVerify(['apply', 'BCIN-1', '--verdict', 'failed', '--run-dir', RUN_DIR], failed)
      expect(applyJson(failed)).not.toHaveProperty('awaiting_owner')
      const jiraDown = auto({ runJira: async () => { throw new Error('502') } })
      await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], jiraDown)
      expect(applyJson(jiraDown)).toMatchObject({ outcome: 'failed' })
      expect(applyJson(jiraDown)).not.toHaveProperty('awaiting_owner')
    })
    it('a pass assigned to xuyin is closed without DEFECT_VERIFY_AUTO_CLOSE and awaits no owner', async () => {
      const d = auto({ fetchIssueWithNames: async () => XUYIN_ISSUE })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
      expect(res.code).toBe(0)
      expect(res.stdout).toContain(RESOLVE_LINE)
      expect(d.calls.map((a) => a[1])).toEqual(['edit', 'move'])
      expect(applyJson(d)).toMatchObject({ outcome: 'applied', exitCode: 0 })
      expect(applyJson(d)).not.toHaveProperty('awaiting_owner')
    })
    it('an assignee override replaces the xuyin default', async () => {
      const d = auto({ fetchIssueWithNames: async () => XUYIN_ISSUE, env: { DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES: 'a1' } })
      await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
      expect(d.calls.map((a) => a[1])).toEqual(['edit'])
      expect(applyJson(d)).toMatchObject({ awaiting_owner: true })
    })
    it('a failed assignee lookup leaves the pass open and only warns', async () => {
      const d = auto({ fetchIssueWithNames: async () => { throw new Error('502') } })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
      expect(res.code).toBe(0)
      expect(res.stderr).toMatch(/warning.*assignee.*502/i)
      expect(d.calls.map((a) => a[1])).toEqual(['edit'])
      expect(applyJson(d)).toMatchObject({ awaiting_owner: true })
    })
    it('failed, blocked and not-testable never look up the assignee', async () => {
      let looked = 0
      for (const verdict of ['failed', 'blocked']) {
        const d = auto({ fetchIssueWithNames: async () => { looked += 1; return XUYIN_ISSUE } })
        await runVerify(['apply', 'BCIN-1', '--verdict', verdict, '--run-dir', RUN_DIR], d)
        expect(d.calls.map((a) => a[1])).toEqual(['edit'])
      }
      expect(looked).toBe(0)
    })
    it('DEFECT_VERIFY_AUTO_CLOSE=true closes a passed defect without --confirmed or approve-verdict', async () => {
      const d = auto({ env: { DEFECT_VERIFY_AUTO_CLOSE: 'true' } })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
      expect(res.code).toBe(0)
      expect(res.stdout).toContain(RESOLVE_LINE)
      expect(d.calls.map((a) => a[1])).toEqual(['edit', 'move'])
      expect(d.fetched).toEqual(['BCIN-1'])
      expect(d.traces.map((t) => t.record.lifecycle)).toEqual(['open', 'close'])
      expect(applyJson(d)).toMatchObject({ confirmed: true, outcome: 'applied', exitCode: 0 })
    })
    it('auto close honors DEFECT_VERIFY_CLOSE_TRANSITION', async () => {
      const d = auto({ env: { DEFECT_VERIFY_AUTO_CLOSE: 'true', DEFECT_VERIFY_CLOSE_TRANSITION: 'to do' } })
      const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)
      expect(res.code).toBe(0)
      expect(d.calls[1]).toEqual(['issue', 'move', 'BCIN-1', 'To Do'])
    })
    it('failed and blocked only label when auto close is enabled', async () => {
      for (const verdict of ['failed', 'blocked']) {
        const d = auto({ env: { DEFECT_VERIFY_AUTO_CLOSE: 'true' } })
        expect((await runVerify(['apply', 'BCIN-1', '--verdict', verdict, '--run-dir', RUN_DIR], d)).code).toBe(0)
        expect(d.calls).toEqual([['issue', 'edit', 'BCIN-1', '--label', `ai-verify-${verdict}`, '--no-input']])
        expect(d.fetched).toEqual([])
      }
    })
    it('blocked without results.json blocked evidence is refused (exit 2) before any Jira call (P4.1)', async () => {
      for (const results of [{ verdict: 'blocked' }, { verdict: 'pass' }]) {
        const d = auto({ readJson: autoReader(results) })
        const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--run-dir', RUN_DIR], d)
        expect(res.code).toBe(2)
        expect(res.stderr).toMatch(/refused: .*blocked/)
        expect(d.calls).toEqual([])
        expect(d.traces).toEqual([])
        expect(d.written).toEqual([])
      }
    })
    const NOT_TESTABLE = { verdict: 'not-testable', not_testable: { category: 'unsupported-surface', reason: 'native iOS app' } }
    it('not-testable with evidence labels only, never fetches a transition (V3.1)', async () => {
      const d = auto({ readJson: autoReader(NOT_TESTABLE), env: { DEFECT_VERIFY_AUTO_CLOSE: 'true' } })
      expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'not-testable', '--run-dir', RUN_DIR], d)).code).toBe(0)
      expect(d.calls).toEqual([['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-not-testable', '--no-input']])
      expect(d.fetched).toEqual([])
      expect(applyJson(d)).toMatchObject({ verdict: 'not-testable', transition: null, outcome: 'applied' })
    })
    it('not-testable without results.json not_testable evidence is refused (exit 2) before any Jira call (V3.2)', async () => {
      for (const results of [{ verdict: 'not-testable' }, { not_testable: { category: 'mobile', reason: 'x' } }, { not_testable: { category: 'other', reason: ' ' } }]) {
        const d = auto({ readJson: autoReader(results) })
        const res = await runVerify(['apply', 'BCIN-1', '--verdict', 'not-testable', '--run-dir', RUN_DIR], d)
        expect(res.code).toBe(2)
        expect(res.stderr).toMatch(/refused: .*not_testable/)
        expect(d.calls).toEqual([])
        expect(d.written).toEqual([])
      }
    })
    it('pass and failed do not need blocked evidence (P4.1)', async () => {
      for (const verdict of ['pass', 'failed']) {
        const d = auto({ readJson: autoReader({ verdict }) })
        expect((await runVerify(['apply', 'BCIN-1', '--verdict', verdict, '--run-dir', RUN_DIR], d)).code).toBe(0)
      }
    })
    it('an interactive run applies blocked without blocked evidence (P4.1 is auto only)', async () => {
      const d = traced({ readJson: (p) => (p.endsWith('/results.json') ? { verdict: 'blocked' } : { mode: 'interactive' }) })
      expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'blocked', '--confirmed', '--run-dir', RUN_DIR], d)).code).toBe(0)
    })
    it('an interactive mode.json still prints the plan and exits 4', async () => {
      const d = traced({ readJson: () => ({ mode: 'interactive' }) })
      expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', RUN_DIR], d)).code).toBe(4)
      expect(d.calls).toEqual([])
    })
    it('without --run-dir the plan is printed (exit 4), whatever a reader would say', async () => {
      const d = auto()
      expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'pass'], d)).code).toBe(4)
      expect(d.calls).toEqual([])
    })
    it('a --run-dir outside output/defect-verify is never auto', async () => {
      const d = auto()
      expect((await runVerify(['apply', 'BCIN-1', '--verdict', 'pass', '--run-dir', '/tmp/elsewhere'], d)).code).toBe(4)
      expect(d.calls).toEqual([])
    })
  })
})

describe('runVerify owner (auto-mode A5)', () => {
  const withIssue = (issue) => deps({ fetchIssueWithNames: async () => issue })
  it('prints the QA owner as JSON', async () => {
    const res = await runVerify(['owner', 'BCIN-1', '--json'], withIssue({ names: { customfield_7: 'QA Owner' }, fields: { customfield_7: { accountId: 'a1', displayName: 'Q' } } }))
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout)).toEqual({ accountId: 'a1', displayName: 'Q', source: 'qa-owner' })
  })
  it('a Jira failure exits 3', async () => {
    const res = await runVerify(['owner', 'BCIN-1'], deps({ fetchIssueWithNames: async () => { throw new Error('401') } }))
    expect(res).toMatchObject({ code: 3, stderr: 'owner failed: Jira error: 401\n' })
  })
  it('is in the usage text', async () => {
    expect((await runVerify(['nope'], deps())).stderr).toContain('owner <KEY> [--json]')
  })
})

describe('runVerify usage', () => {
  it('exits 1 on an unknown verb', async () => {
    expect((await runVerify(['nope'], deps())).code).toBe(1)
  })
  it('lists the run verbs in the usage text', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    for (const verb of ['start <KEY>', 'end <RUN_DIR>', 'step <RUN_DIR>', 'report <RUN_DIR> [--json]', '--run-dir']) expect(stderr).toContain(verb)
  })
  it('a non-Jira verb that throws exits 1 and names the verb, not Jira', async () => {
    const res = await runVerify(['migrate'], deps({ mainRoot: () => { throw new Error('no primary checkout') } }))
    expect(res).toMatchObject({ code: 1, stderr: 'migrate failed: no primary checkout\n' })
  })
  it('start with an unusable clock exits 1 and names the verb', async () => {
    const res = await runVerify(['start', 'BCIN-1'], deps({ mainRoot: () => '/m', now: () => new Date('x') }))
    expect(res.code).toBe(1)
    expect(res.stderr).toMatch(/^start failed: invalid now/)
  })
  it('the usage text documents exit 2 for a migrate conflict or copy error', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    expect(stderr).toMatch(/Exit: 0 ok, 1 usage\/config, 2 migrate conflict or copy error, or refused: a gate step is not closed, 3 Jira failure/)
  })
  it('the usage text documents exit 2 for a refused gate and the comment verb', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    expect(stderr).toContain('comment <KEY> --run-dir <RUN_DIR> --payload <file> [--dry-run]')
    expect(stderr).toContain('comment <KEY> --run-dir <RUN_DIR> --posted <commentId> [--url <url>] [--payload <file>] [--dry-run]')
  })
  it('the usage text names the notify-owners verb', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    expect(stderr).toContain('notify-owners <RUN_DIR>... [--dry-run]')
  })
  it('the usage text names the not-testable verdict', async () => {
    const { stderr } = await runVerify(['nope'], deps())
    expect(stderr).toContain('--verdict pass|failed|blocked|not-testable')
  })
  it('routes report to the report verb', async () => {
    const res = await runVerify(['report', '/tmp/not-a-run'], deps())
    expect(res.code).toBe(1)
    expect(res.stderr).toMatch(/report needs an existing RUN_DIR/)
  })
})

describe('verify.mjs entry', () => {
  it('apply --verdict not-testable without --confirmed exits 4 and plans only the label', () => {
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'apply', 'BCIN-1', '--verdict', 'not-testable'], {
      cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(4)
    expect(r.stdout).toContain('label: jira issue edit BCIN-1 --label ai-verify-not-testable --no-input')
    expect(r.stdout).not.toContain('close:')
  })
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
