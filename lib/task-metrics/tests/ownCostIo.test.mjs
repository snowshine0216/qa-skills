import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ownSessionsOf, readSessionUsage } from '../ownCostIo.mjs'

const SESSION = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const T = (s) => `2026-11-26T${s}.000Z`
const stamp = (dir, name, body) => { mkdirSync(join(dir, 'receipts'), { recursive: true }); writeFileSync(join(dir, 'receipts', name), JSON.stringify(body)) }

describe('ownSessionsOf', () => {
  it('reads the session stamps of the run folder, only the given skill, skipping bad files and symlinks', () => {
    const dir = mkdtempSync(join(tmpdir(), 'own-'))
    stamp(dir, 'session-claude-1.json', { skill: 'qa-test-plan', runtime: 'claude', sessionId: SESSION, startedAt: T('10:00:00'), endedAt: T('11:00:00') })
    stamp(dir, 'session-claude-2-qa-test-run.json', { skill: 'qa-test-run', runtime: 'claude', sessionId: 's2', startedAt: T('12:00:00'), endedAt: null })
    writeFileSync(join(dir, 'receipts', 'session-bad.json'), 'not json')
    writeFileSync(join(dir, 'other.json'), JSON.stringify({ skill: 'qa-test-plan', runtime: 'claude', sessionId: 's3' }))
    symlinkSync(join(dir, 'other.json'), join(dir, 'receipts', 'session-link.json'))
    expect(ownSessionsOf(dir, { skill: 'qa-test-plan' })).toEqual([{ skill: 'qa-test-plan', runtime: 'claude', sessionId: SESSION, startedAt: T('10:00:00'), endedAt: T('11:00:00') }])
    expect(ownSessionsOf(dir).map((s) => s.sessionId)).toEqual([SESSION, 's2'])
    expect(ownSessionsOf(join(dir, 'missing'))).toEqual([])
  })
})

describe('readSessionUsage', () => {
  it('returns the main and subagent usage entries, task text and active intervals of one session', () => {
    const projects = mkdtempSync(join(tmpdir(), 'proj-'))
    const proj = join(projects, 'p')
    mkdirSync(join(proj, SESSION, 'subagents'), { recursive: true })
    const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
    const user = (s, text) => JSON.stringify({ type: 'user', timestamp: T(s), message: { role: 'user', content: text } })
    writeFileSync(join(proj, `${SESSION}.jsonl`), [user('10:00:00', 'go'), assistant(1, '10:00:30', 100)].join('\n'))
    writeFileSync(join(proj, SESSION, 'subagents', 'agent-x1.jsonl'), [user('10:01:00', 'Lane 1: runDir output/qa-test-run/K/runs/R'), assistant(2, '10:01:20', 50)].join('\n'))
    const got = readSessionUsage({ sessionId: SESSION, projectsDir: projects })
    expect(got.transcriptFound).toBe(true)
    expect(got.main.map((e) => e.input)).toEqual([100])
    expect(got.subagents).toHaveLength(1)
    expect(got.subagents[0]).toMatchObject({ id: 'x1', task: 'Lane 1: runDir output/qa-test-run/K/runs/R' })
    expect(got.subagents[0].usage.map((e) => e.input)).toEqual([50])
    expect(got.active.main).toEqual([{ ts: T('10:00:30'), ms: 30_000 }])
    expect(got.active.subagents[0]).toEqual([{ ts: T('10:01:20'), ms: 20_000 }])
    expect(got.thinkingEffort).toBe(null)
    expect(got.sessionModel).toBe('claude-opus-5-5')
    expect(readSessionUsage({ sessionId: 'ffffffff-0000-0000-0000-000000000000', projectsDir: projects })).toEqual({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })
  })

  it('returns the thinking effort of the main transcript, then the subagents, in first-seen order', () => {
    const projects = mkdtempSync(join(tmpdir(), 'proj-'))
    const proj = join(projects, 'p')
    mkdirSync(join(proj, SESSION, 'subagents'), { recursive: true })
    const request = (effort) => JSON.stringify({ type: 'api-request', timestamp: T('10:00:00'), params: { model: 'claude-opus-5-5', output_config: { effort } } })
    writeFileSync(join(proj, `${SESSION}.jsonl`), [request('high'), request('high')].join('\n'))
    writeFileSync(join(proj, SESSION, 'subagents', 'agent-a1.jsonl'), [request('low'), request('high')].join('\n'))
    writeFileSync(join(proj, SESSION, 'subagents', 'agent-a2.jsonl'), request('medium'))
    expect(readSessionUsage({ sessionId: SESSION, projectsDir: projects }).thinkingEffort).toBe('high/low/medium')
  })
})
