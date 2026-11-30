import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { costCodexSession } from '../codexCostIo.mjs'

let root
let sessions
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'tm-codex-')))
  sessions = join(root, 'sessions', '2026', '11', '28')
  mkdirSync(sessions, { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const jsonl = (records) => `${records.map(JSON.stringify).join('\n')}\n`
const at = (timestamp, payload) => ({ timestamp, ...payload })
const meta = (id, fields = {}) => at('2026-11-28T10:00:00Z', { type: 'session_meta', payload: { id, session_id: id, ...fields } })
const context = (model, effort = 'high') => at('2026-11-28T10:00:01Z', { type: 'turn_context', payload: { model, effort } })
const count = (timestamp, total, last = total) => at(timestamp, {
  type: 'event_msg',
  payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last } },
})
const tokens = (input, cached, output) => ({
  input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: 0,
  output_tokens: output, reasoning_output_tokens: 0, total_tokens: input + output,
})
const task = (timestamp, type, fields) => at(timestamp, { type: 'event_msg', payload: { type, ...fields } })
const message = (timestamp, role, text) => ({ timestamp, type: 'response_item', payload: { type: 'message', role, content: [{ type: 'input_text', text }] } })
const toolCall = (timestamp, command) => at(timestamp, {
  type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', arguments: JSON.stringify({ cmd: command }) },
})
const file = (id) => join(sessions, `rollout-2026-11-28T10-00-00-${id}.jsonl`)
const rates = {
  as_of: '2026-11-28',
  models: { 'gpt-known': { input: 10, output: 20, cache_read: 1, cache_creation: 15 } },
}

const writeFixture = () => {
  writeFileSync(file('parent'), jsonl([
    meta('parent'), context('gpt-known'),
    task('2026-11-28T10:00:02Z', 'task_started', { started_at: '2026-11-28T10:00:02Z' }),
    count('2026-11-28T10:01:00Z', tokens(100, 40, 10)),
    task('2026-11-28T10:01:00.500Z', 'token_count', { info: null }),
    count('2026-11-28T10:01:01Z', tokens(100, 40, 10)),
    count('2026-11-28T10:02:00Z', tokens(250, 100, 30), tokens(150, 60, 20)),
    task('2026-11-28T10:02:10Z', 'task_complete', { completed_at: '2026-11-28T10:02:10Z', duration_ms: 128000 }),
  ]))
  writeFileSync(file('child'), jsonl([
    meta('child', {
      parent_thread_id: 'parent', agent_role: 'automation-review-judge',
      source: { subagent: { thread_spawn: { parent_thread_id: 'parent' } } },
    }),
    count('2026-11-28T09:55:00Z', tokens(999, 999, 999)),
    message('2026-11-28T09:00:00Z', 'user', 'inherited parent prompt'),
    message('2026-11-28T10:00:01Z', 'user', 'Inherited output_file: /main/output/automation-review/other/2026-11-27/judgment/wrong.json'),
    message('2026-11-28T10:00:02Z', 'developer', 'Message Type: NEW_TASK\nPayload:\nopaque-parent-message-9bcf'),
    context('gpt-unknown', 'xhigh'),
    at('2026-11-28T10:00:03Z', { type: 'inter_agent_communication_metadata', payload: { trigger_turn: true } }),
    task('2026-11-28T10:01:30Z', 'task_started', { started_at: '2026-11-28T10:01:30Z' }),
    toolCall('2026-11-28T10:01:40Z', 'read /main/output/automation-review/reporteditor/2026-11-28/judgment/manifest.json then write /main/output/automation-review/reporteditor/2026-11-28/judgment/c1.json'),
    toolCall('2026-11-28T10:01:50Z', 'ignore /main/output/automation-review/other/2026-11-27/judgment/manifest.json'),
    count('2026-11-28T10:02:30Z', tokens(50, 20, 5)),
    task('2026-11-28T10:02:40Z', 'task_complete', { completed_at: Date.parse('2026-11-28T10:02:40Z') / 1000, duration_ms: 70000 }),
  ]))
}

describe('costCodexSession', () => {
  it('uses cumulative deltas once, prices cached input once, and links direct children', () => {
    writeFixture()
    const result = costCodexSession({ sessionId: 'parent', codexHome: root, rates })
    expect(result.transcriptFound).toBe(true)
    expect(result.main.tokens).toEqual({ input: 150, output: 30, cacheRead: 100, cacheCreation: 0 })
    expect(result.main.usd).toBeCloseTo((150 * 10 + 100 * 1 + 30 * 20) / 1_000_000, 12)
    expect(result.bySubagent.child).toMatchObject({
      agentType: 'automation-review-judge',
      tokens: { input: 30, output: 5, cacheRead: 20, cacheCreation: 0 },
      firstAt: '2026-11-28T10:02:30Z',
      lastAt: '2026-11-28T10:02:30Z',
      usd: null,
    })
    expect(result.bySubagent.child.task).toContain('/main/output/automation-review/reporteditor/2026-11-28/judgment/manifest.json')
    expect(result.bySubagent.child.task).toContain('/main/output/automation-review/reporteditor/2026-11-28/judgment/c1.json')
    expect(result.bySubagent.child.task).not.toContain('/automation-review/other/')
    expect(result.tokens).toEqual({ input: 180, output: 35, cacheRead: 120, cacheCreation: 0 })
    expect(result.unpriced).toEqual(['gpt-unknown'])
    expect(result.thinkingEffort).toBe('high/xhigh')
  })

  it('returns the main session model from turn_context even when the window holds no usage', () => {
    writeFixture()
    const result = costCodexSession({ sessionId: 'parent', codexHome: root, rates, since: '2026-11-28T11:00:00Z', until: '2026-11-28T11:00:01Z' })
    expect(result.main.models).toEqual({})
    expect(result.sessionModel).toBe('gpt-known')
    expect(costCodexSession({ sessionId: 'parent', codexHome: root, rates, includeMain: false }).sessionModel).toBe('gpt-unknown')
  })

  it('builds bounded active intervals and applies usage windows after deriving deltas', () => {
    writeFixture()
    const result = costCodexSession({
      sessionId: 'parent', codexHome: root, rates,
      since: '2026-11-28T10:01:30Z', until: '2026-11-28T10:03:00Z',
    })
    expect(result.main.tokens).toEqual({ input: 90, output: 20, cacheRead: 60, cacheCreation: 0 })
    expect(result.active.main).toEqual([{ ts: '2026-11-28T10:02:10Z', ms: 40000 }])
    expect(result.active.subagents).toEqual([[{ ts: '2026-11-28T10:02:40Z', ms: 70000 }]])
    expect(Object.keys(result.bySubagent)).toEqual(['child'])
  })

  it('filters children by task and supports disjoint main-only intervals', () => {
    writeFixture()
    const children = costCodexSession({
      sessionId: 'parent', codexHome: root, rates, includeMain: false,
      childTaskIncludes: '/main/output/automation-review/reporteditor/2026-11-28',
    })
    expect(children.main.tokens).toEqual({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
    expect(Object.keys(children.bySubagent)).toEqual(['child'])

    const main = costCodexSession({
      sessionId: 'parent', codexHome: root, rates, includeChildren: false,
      intervals: [
        { since: '2026-11-28T10:00:50Z', until: '2026-11-28T10:01:10Z' },
        { since: '2026-11-28T10:01:50Z', until: '2026-11-28T10:02:05Z' },
      ],
    })
    expect(main.main.tokens).toEqual({ input: 150, output: 30, cacheRead: 100, cacheCreation: 0 })
    expect(main.bySubagent).toEqual({})
    expect(main.active.main).toEqual([
      { ts: '2026-11-28T10:01:10.000Z', ms: 20000 },
      { ts: '2026-11-28T10:02:05.000Z', ms: 15000 },
    ])
  })

  it('uses half-open explicit intervals while direct until stays inclusive', () => {
    writeFixture()
    const common = { sessionId: 'parent', codexHome: root, rates, includeChildren: false }
    const split = costCodexSession({
      ...common, intervals: [{ since: '2026-11-28T10:00:00Z', until: '2026-11-28T10:02:00Z' }],
    })
    const direct = costCodexSession({
      ...common, since: '2026-11-28T10:00:00Z', until: '2026-11-28T10:02:00Z',
    })
    expect(split.main.tokens).toEqual({ input: 60, output: 10, cacheRead: 40, cacheCreation: 0 })
    expect(direct.main.tokens).toEqual({ input: 150, output: 30, cacheRead: 100, cacheCreation: 0 })
  })

  it('selects only task-null children as overhead inside owned intervals', () => {
    writeFixture()
    writeFileSync(file('orphan'), jsonl([
      meta('orphan', {
        parent_thread_id: 'parent', agent_role: 'automation-review-hand',
        source: { subagent: { thread_spawn: { parent_thread_id: 'parent' } } },
      }),
      at('2026-11-28T10:00:03Z', { type: 'inter_agent_communication_metadata', payload: { trigger_turn: true } }),
      context('gpt-known', 'medium'),
      task('2026-11-28T10:02:00Z', 'task_started', { started_at: '2026-11-28T10:02:00Z' }),
      count('2026-11-28T10:02:20Z', tokens(20, 10, 2)),
    ]))
    const result = costCodexSession({
      sessionId: 'parent', codexHome: root, rates, includeMain: false, orphanChildrenOnly: true,
      intervals: [{ since: '2026-11-28T10:02:00Z', until: '2026-11-28T10:03:00Z' }],
    })
    expect(Object.keys(result.bySubagent)).toEqual(['orphan'])
    expect(result.bySubagent.orphan.task).toBeUndefined()
    expect(result.bySubagent.orphan.tokens).toEqual({ input: 10, output: 2, cacheRead: 10, cacheCreation: 0 })
  })

  it('returns no transcript for an unknown or unsafe session id and rejects bad bounds', () => {
    expect(costCodexSession({ sessionId: 'missing', codexHome: root })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
    expect(costCodexSession({ sessionId: '../bad', codexHome: root })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
    expect(() => costCodexSession({ sessionId: 'missing', codexHome: root, since: 'soon' })).toThrow(/since/)
  })
})
