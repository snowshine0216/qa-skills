// Integration tests for costSession against real temp transcript folders (sessionFiles' projectsDir root).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { costSession } from '../costIo.mjs'

let tmp
let projects
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'tm-costio-')))
  projects = join(tmp, 'projects')
  mkdirSync(join(projects, '-repo', 'sess-1', 'subagents'), { recursive: true })
})
afterEach(() => rmSync(tmp, { recursive: true, force: true }))

const assistant = (id, ts, model, usage) => JSON.stringify({ type: 'assistant', timestamp: ts, requestId: `r-${id}`, message: { id, model, usage } })
const user = (text, ts) => JSON.stringify({ type: 'user', timestamp: ts, message: { role: 'user', content: text } })
const jsonl = (lines) => `${lines.join('\n')}\n`
const subDir = () => join(projects, '-repo', 'sess-1', 'subagents')

const writeSession = () => {
  writeFileSync(join(projects, '-repo', 'sess-1.jsonl'), jsonl([
    user('/automation-review run', '2026-11-26T04:00:00.000Z'),
    assistant('m1', '2026-11-26T04:00:05.000Z', 'claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 0 }),
    assistant('m1', '2026-11-26T04:00:05.000Z', 'claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 0 }),
    assistant('m2', '2026-11-26T06:00:00.000Z', 'claude-opus-5-5', { input_tokens: 0, output_tokens: 1_000_000 }),
  ]))
  writeFileSync(join(subDir(), 'agent-j1.jsonl'), jsonl([
    user('Judge cluster c1. output_file: judgment/c1.json', '2026-11-26T04:01:00.000Z'),
    assistant('s1', '2026-11-26T04:02:00.000Z', 'claude-sonnet-5-5', { input_tokens: 1_000_000, output_tokens: 0 }),
  ]))
  writeFileSync(join(subDir(), 'agent-j1.meta.json'), JSON.stringify({ agentType: 'automation-review-judge', model: 'claude-sonnet-5-5' }))
}

describe('costSession', () => {
  it('prices the main and subagent transcripts and carries each subagent task text', () => {
    writeSession()
    const res = costSession({ sessionId: 'sess-1', projectsDir: projects })
    expect(res.transcriptFound).toBe(true)
    expect(res.main.usd).toBeCloseTo(4 + 20, 9)
    expect(res.bySubagent.j1).toMatchObject({
      agentType: 'automation-review-judge', file: 'agent-j1.jsonl', task: 'Judge cluster c1. output_file: judgment/c1.json',
      firstAt: '2026-11-26T04:02:00.000Z', lastAt: '2026-11-26T04:02:00.000Z',
    })
    expect(res.bySubagent.j1.usd).toBeCloseTo(2, 9)
    expect(res.usd).toBeCloseTo(26, 9)
    expect(res.rateAsOf).toBe('2026-11-22')
  })

  it('keeps only usage inside since/until and drops subagents with none left', () => {
    writeSession()
    const res = costSession({ sessionId: 'sess-1', projectsDir: projects, since: '2026-11-26T05:00:00.000Z', until: '2026-11-26T07:00:00+00:00' })
    expect(res.main.usd).toBeCloseTo(20, 9)
    expect(res.bySubagent).toEqual({})
    expect(res.usd).toBeCloseTo(20, 9)
  })

  it('returns null thinking effort when no line carries one', () => {
    writeSession()
    expect(costSession({ sessionId: 'sess-1', projectsDir: projects }).thinkingEffort).toBe(null)
  })

  it('returns the thinking effort of the main transcript, then the subagents, in first-seen order', () => {
    writeSession()
    const request = (effort) => JSON.stringify({ type: 'api-request', timestamp: '2026-11-26T04:00:01.000Z', params: { model: 'claude-opus-5-5', effort } })
    writeFileSync(join(projects, '-repo', 'sess-1.jsonl'), jsonl([request('xhigh'), user('go', '2026-11-26T04:00:00.000Z')]))
    writeFileSync(join(subDir(), 'agent-j1.jsonl'), jsonl([request('medium'), request('xhigh')]))
    expect(costSession({ sessionId: 'sess-1', projectsDir: projects }).thinkingEffort).toBe('xhigh/medium')
  })

  it('returns the session model of the main transcript even when the window holds no usage', () => {
    writeSession()
    const res = costSession({ sessionId: 'sess-1', projectsDir: projects, since: '2026-11-27T00:00:00Z', until: '2026-11-27T00:00:01Z' })
    expect(res.main.models).toEqual({})
    expect(res.sessionModel).toBe('claude-opus-5-5')
  })

  it('reports a session with no transcript', () => {
    expect(costSession({ sessionId: 'nope', projectsDir: projects })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
  })

  it('reports an unsafe session id as no transcript', () => {
    expect(costSession({ sessionId: '../x', projectsDir: projects })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
  })

  it('reports a refused (symlinked) transcript by its code', () => {
    writeFileSync(join(tmp, 'real.jsonl'), '{}\n')
    symlinkSync(join(tmp, 'real.jsonl'), join(projects, '-repo', 'sess-1.jsonl'))
    expect(costSession({ sessionId: 'sess-1', projectsDir: projects })).toEqual({ transcriptFound: false, reason: 'TRANSCRIPT_SYMLINK' })
  })

  it('rejects an invalid since or until', () => {
    writeSession()
    expect(() => costSession({ sessionId: 'sess-1', projectsDir: projects, since: 'soon' })).toThrow(/since/)
  })
})
