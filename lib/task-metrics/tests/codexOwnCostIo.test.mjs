// readCodexSessionUsage: a Codex session's own usage in the readSessionUsage shape, so a skill's end step can
// price a Codex run the same way it prices a Claude one.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCodexSessionUsage } from '../codexOwnCostIo.mjs'
import { clipSessionUsage } from '../clipUsage.mjs'

let root
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'tm-codex-own-')))
  mkdirSync(join(root, 'sessions', '2026', '11', '25'), { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const jsonl = (records) => `${records.map(JSON.stringify).join('\n')}\n`
const file = (id) => join(root, 'sessions', '2026', '11', '25', `rollout-2026-11-25T05-00-00-${id}.jsonl`)
const meta = (id, fields = {}) => ({ timestamp: '2026-11-25T05:00:00Z', type: 'session_meta', payload: { id, ...fields } })
const context = (ts, model, effort) => ({ timestamp: ts, type: 'turn_context', payload: { model, effort } })
const count = (ts, input, output) => ({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: output } } } })
const done = (ts, ms) => ({ timestamp: ts, type: 'event_msg', payload: { type: 'task_complete', completed_at: ts, duration_ms: ms } })
const task = (ts, text) => ({ timestamp: ts, type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: `Message Type: NEW_TASK\nTask name: t\nPayload:\n${text}` }] } })

describe('readCodexSessionUsage', () => {
  it('returns main and child usage entries with model, active spans, effort and the session model', () => {
    writeFileSync(file('main-1'), jsonl([meta('main-1'), context('2026-11-25T05:34:30Z', 'gpt-6.2-sol', 'high'), count('2026-11-25T05:35:00Z', 1000, 100), done('2026-11-25T05:35:10Z', 30000)]))
    writeFileSync(file('child-1'), jsonl([meta('child-1', { parent_thread_id: 'main-1' }), task('2026-11-25T05:40:00Z', 'fix it'), context('2026-11-25T05:40:01Z', 'gpt-5.6-sol', 'medium'), count('2026-11-25T05:41:00Z', 200, 20)]))
    const read = readCodexSessionUsage({ sessionId: 'main-1', codexHome: root })
    expect(read).toMatchObject({ transcriptFound: true, thinkingEffort: 'high/medium', sessionModel: 'gpt-6.2-sol' })
    expect(read.main).toEqual([expect.objectContaining({ ts: '2026-11-25T05:35:00Z', model: 'gpt-6.2-sol', input: 1000, output: 100 })])
    expect(read.subagents).toEqual([expect.objectContaining({ id: 'child-1', usage: [expect.objectContaining({ model: 'gpt-5.6-sol', input: 200 })] })])
    expect(read.active.main).toEqual([{ ts: '2026-11-25T05:35:10Z', ms: 30000 }])
    const clipped = clipSessionUsage({ read, from: '2026-11-25T05:34:00Z', to: '2026-11-25T05:36:00Z' })
    expect(clipped).toMatchObject({ thinkingEffort: 'high/medium', sessionModel: 'gpt-6.2-sol', subagents: [] })
    expect(clipped.main).toHaveLength(1)
  })

  it('reports a session with no rollout', () => {
    expect(readCodexSessionUsage({ sessionId: 'gone', codexHome: root })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
  })
})
