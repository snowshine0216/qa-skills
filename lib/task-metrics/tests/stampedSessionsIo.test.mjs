// stampedSessionsOf: a skill's own stamps in a run folder, each with its transcript usage clipped to the stamp window.
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stampedSessionsOf } from '../stampedSessionsIo.mjs'

const S1 = '11111111-2222-3333-4444-555555555555'
const T = (s) => `2026-11-26T${s}.000Z`
const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
const user = (s, text) => JSON.stringify({ type: 'user', timestamp: T(s), message: { role: 'user', content: text } })

const stamp = (runDir, name, body) => {
  mkdirSync(join(runDir, 'receipts'), { recursive: true })
  writeFileSync(join(runDir, 'receipts', name), JSON.stringify({ schema: 1, ...body }))
}

const setup = () => {
  const base = mkdtempSync(join(tmpdir(), 'stamped-'))
  const projects = join(base, 'projects')
  mkdirSync(join(projects, 'p', S1, 'subagents'), { recursive: true })
  writeFileSync(join(projects, 'p', `${S1}.jsonl`), [user('09:00:30', 'go'), assistant(1, '09:01:00', 100), assistant(2, '11:00:00', 999)].join('\n'))
  writeFileSync(join(projects, 'p', S1, 'subagents', 'agent-a.jsonl'), [user('09:02:00', 'sub task'), assistant(3, '09:03:00', 50)].join('\n'))
  const runDir = join(base, 'run')
  mkdirSync(runDir)
  return { projects, runDir }
}

describe('stampedSessionsOf', () => {
  it('returns the skill own sessions in time order, usage clipped to the window; an open stamp ends now', () => {
    const { projects, runDir } = setup()
    stamp(runDir, 'session-codex-x.json', { skill: 'my-skill', runtime: 'codex', sessionId: 'x', startedAt: T('10:00:00'), endedAt: null })
    stamp(runDir, `session-claude-${S1}.json`, { skill: 'my-skill', runtime: 'claude', sessionId: S1, startedAt: T('09:00:00'), endedAt: T('09:30:00') })
    stamp(runDir, 'session-claude-other.json', { skill: 'other', runtime: 'claude', sessionId: 'other', startedAt: T('08:00:00'), endedAt: T('08:10:00') })
    const sessions = stampedSessionsOf({ runDir, skill: 'my-skill', nowIso: T('12:00:00'), projectsDir: projects, codexHome: mkdtempSync(join(tmpdir(), 'no-codex-')) })
    expect(sessions.map((s) => [s.sessionId, s.runtime, s.startedAt, s.endedAt])).toEqual([
      [S1, 'claude', T('09:00:00'), T('09:30:00')], ['x', 'codex', T('10:00:00'), T('12:00:00')],
    ])
    expect(sessions[0].usage.main.map((e) => e.input)).toEqual([100])
    expect(sessions[0].usage.subagents).toEqual([expect.objectContaining({ task: 'sub task' })])
    expect(sessions[1].usage).toBeNull() // no Codex rollout for x
    expect('thinkingEffort' in sessions[0].usage).toBe(false)
  })

  it('carries the session thinking effort in the usage of a Claude session whose transcript has one', () => {
    const { projects, runDir } = setup()
    const request = JSON.stringify({ type: 'api-request', timestamp: T('09:00:40'), params: { model: 'claude-opus-5-5', output_config: { effort: 'high' } } })
    writeFileSync(join(projects, 'p', `${S1}.jsonl`), [user('09:00:30', 'go'), request, assistant(1, '09:01:00', 100)].join('\n'))
    stamp(runDir, `session-claude-${S1}.json`, { skill: 'my-skill', runtime: 'claude', sessionId: S1, startedAt: T('09:00:00'), endedAt: T('09:30:00') })
    expect(stampedSessionsOf({ runDir, skill: 'my-skill', nowIso: T('12:00:00'), projectsDir: projects })[0].usage.thinkingEffort).toBe('high')
  })

  it('gives usage null for a Claude session with no transcript, and [] for a folder with no receipts', () => {
    const { projects, runDir } = setup()
    expect(stampedSessionsOf({ runDir, skill: 'my-skill', nowIso: T('12:00:00'), projectsDir: projects })).toEqual([])
    stamp(runDir, 'session-claude-gone.json', { skill: 'my-skill', runtime: 'claude', sessionId: 'gone', startedAt: T('09:00:00'), endedAt: T('09:30:00') })
    expect(stampedSessionsOf({ runDir, skill: 'my-skill', nowIso: T('12:00:00'), projectsDir: projects })[0].usage).toBeNull()
  })

  it('reads a Codex session from its rollout, clipped to the stamp window, with its model and effort', () => {
    const { projects, runDir } = setup()
    const codexHome = mkdtempSync(join(tmpdir(), 'codex-home-'))
    mkdirSync(join(codexHome, 'sessions', '2026', '11', '26'), { recursive: true })
    const rec = (o) => JSON.stringify(o)
    writeFileSync(join(codexHome, 'sessions', '2026', '11', '26', 'rollout-2026-11-26T10-00-00-cx1.jsonl'), [
      rec({ timestamp: T('10:00:00'), type: 'session_meta', payload: { id: 'cx1' } }),
      rec({ timestamp: T('10:00:01'), type: 'turn_context', payload: { model: 'gpt-6.2-sol', effort: 'high' } }),
      rec({ timestamp: T('10:01:00'), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 500, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 50 } } } }),
    ].join('\n'))
    stamp(runDir, 'session-codex-cx1.json', { skill: 'my-skill', runtime: 'codex', sessionId: 'cx1', startedAt: T('10:00:00'), endedAt: T('10:30:00') })
    const [s1] = stampedSessionsOf({ runDir, skill: 'my-skill', nowIso: T('12:00:00'), projectsDir: projects, codexHome })
    expect(s1.usage).toMatchObject({ thinkingEffort: 'high', sessionModel: 'gpt-6.2-sol' })
    expect(s1.usage.main).toEqual([expect.objectContaining({ model: 'gpt-6.2-sol', input: 500 })])
  })
})
