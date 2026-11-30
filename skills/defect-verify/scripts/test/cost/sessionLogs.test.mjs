// Integration tests for the session-log reader against real temp folders.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSessionUsage } from '../../lib/cost/sessionLogs.mjs'

// Numbers-only lines in the real Claude Code shape.
const assistant = (ts, mid, output, model = 'claude-opus-5-5') => JSON.stringify({
  type: 'assistant', timestamp: ts, requestId: `req_${mid}`,
  message: { id: `msg_${mid}`, model, usage: { input_tokens: 2, output_tokens: output, cache_read_input_tokens: 100, cache_creation_input_tokens: 10 } },
})
const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } })

let tmp
let runDir
let projects
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dv-sessionlogs-')))
  runDir = join(tmp, 'main', 'output', 'defect-verify', 'BCVE-1', '20261121T1000Z-claude')
  projects = join(tmp, 'projects')
  mkdirSync(join(runDir, 'receipts'), { recursive: true })
  mkdirSync(projects)
})
afterEach(() => rmSync(tmp, { recursive: true, force: true }))

const stamp = (runtime, sessionId, startedAt = '2026-11-21T10:00:00Z') => writeFileSync(
  join(runDir, 'receipts', `session-${runtime}-${sessionId}.json`),
  JSON.stringify({ schema: 1, skill: 'defect-verify', runtime, sessionId, startedAt, endedAt: null }),
)
const writeLines = (path, lines) => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, lines.join('\n') + '\n')
}
const load = () => loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: projects } })

describe('loadSessionUsage for a Claude session', () => {
  it('reads the main log and the subagent logs of the stamped session', () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('hi'), assistant('2026-11-21T10:00:30.000Z', 'a', 853)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [
      user(`RUN_DIR=${runDir}`), assistant('2026-11-21T10:01:30.000Z', 'b', 7),
    ])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-y.jsonl'), [
      user('RUN_DIR=/m/output/defect-verify/BCVE-2/20261121T0900Z-claude'), assistant('2026-11-21T10:01:40.000Z', 'c', 9),
    ])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'notes.txt'), ['ignored'])
    const res = load()
    expect(res).toMatchObject({ runtime: 'claude', sessionId: 'sess-1' })
    expect(res.main.measured).toBe(true)
    expect(res.main.usage.map((u) => u.output)).toEqual([853])
    const byOutput = Object.fromEntries(res.subagents.map((s) => [s.usage[0].output, s]))
    expect(byOutput[7]).toMatchObject({ namesThisRun: true, namesOtherRun: false })
    expect(byOutput[9]).toMatchObject({ namesThisRun: false, namesOtherRun: true })
    expect(res.subagents).toHaveLength(2)
  })

  it('returns the active intervals of the main log and of each subagent log (ai time per step)', () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:00:00.000Z', message: { role: 'user', content: 'go' } }),
      assistant('2026-11-21T10:00:30.000Z', 'a', 853),
    ])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: '2026-11-21T10:01:00.000Z', message: { role: 'user', content: `RUN_DIR=${runDir}` } }),
      assistant('2026-11-21T10:01:20.000Z', 'b', 7),
    ])
    const res = load()
    expect(res.main.active).toEqual([{ ts: '2026-11-21T10:00:30.000Z', ms: 30000 }])
    expect(res.subagents[0].active).toEqual([{ ts: '2026-11-21T10:01:20.000Z', ms: 20000 }])
  })

  it('returns the thinking effort of the main log, then the subagent logs; null when none (SPEC-nft-tab-layout L5)', () => {
    stamp('claude', 'sess-1')
    const request = (effort) => JSON.stringify({ type: 'api-request', timestamp: '2026-11-21T10:00:10.000Z', params: { model: 'claude-opus-5-5', output_config: { effort } } })
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('hi'), request('high'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [user(`RUN_DIR=${runDir}`), request('low'), assistant('2026-11-21T10:01:30.000Z', 'b', 7)])
    expect(load().thinkingEffort).toBe('high/low')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('hi'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [user(`RUN_DIR=${runDir}`), assistant('2026-11-21T10:01:30.000Z', 'b', 7)])
    expect(load().thinkingEffort).toBe(null)
  })

  it('returns the session model of the main log, for a run whose window used no tokens', () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('hi'), assistant('2026-11-21T10:00:30.000Z', 'a', 1, 'claude-sonnet-5-5')])
    expect(load().sessionModel).toBe('claude-sonnet-5-5')
  })

  it('returns the api requests ({ ts, model, effort }) of the main log and of each subagent log', () => {
    const req = (ts, effort) => JSON.stringify({ type: 'api-request', timestamp: ts, tail: 'SECRET', params: { model: 'claude-opus-5-5', output_config: { effort } } })
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [req('2026-11-21T10:00:20.000Z', 'high'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [user(`RUN_DIR=${runDir}`), req('2026-11-21T10:01:10.000Z', 'medium')])
    const res = load()
    expect(res.main.requests).toEqual([{ ts: '2026-11-21T10:00:20.000Z', model: 'claude-opus-5-5', effort: 'high' }])
    expect(res.subagents[0].requests).toEqual([{ ts: '2026-11-21T10:01:10.000Z', model: 'claude-opus-5-5', effort: 'medium' }])
    expect(JSON.stringify(res)).not.toContain('SECRET')
  })

  it('gives each subagent the DEFECT_VERIFY_STAGE its first message marks, else null (P1.3)', () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('hi'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [user(`SECRET DEFECT_VERIFY_STAGE=build-inclusion RUN_DIR=${runDir}`), assistant('2026-11-21T10:01:30.000Z', 'b', 7)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-y.jsonl'), [user(`RUN_DIR=${runDir}`), assistant('2026-11-21T10:01:40.000Z', 'c', 9)])
    const res = load()
    const byOutput = Object.fromEntries(res.subagents.map((s) => [s.usage[0].output, s]))
    expect(byOutput[7].stage).toBe('build-inclusion')
    expect(byOutput[9].stage).toBeNull()
    expect(JSON.stringify(res)).not.toContain('SECRET')
  })

  it('keeps no message text', () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('SECRET PROMPT'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    expect(JSON.stringify(load())).not.toContain('SECRET')
  })

  it('no log for the session -> not measured with a reason', () => {
    stamp('claude', 'sess-1')
    const res = load()
    expect(res.main).toEqual({ measured: false, reason: 'no Claude session log found for session sess-1' })
    expect(res.subagents).toEqual([])
  })

  it('a missing projects dir is not measured, not an error', () => {
    stamp('claude', 'sess-1')
    const res = loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: join(tmp, 'nope') } })
    expect(res.main.measured).toBe(false)
  })

  it('picks the most recently started stamp when there are several', () => {
    stamp('claude', 'old', '2026-11-21T09:00:00Z')
    stamp('claude', 'new', '2026-11-21T10:00:00Z')
    expect(load().sessionId).toBe('new')
  })

  // lib/run-receipt names a second skill of one session in one run folder session-<runtime>-<id>-<skill>.json.
  it('reads a skill-specific stamp file (session-<runtime>-<id>-<skill>.json) with its window', () => {
    writeFileSync(
      join(runDir, 'receipts', 'session-claude-sess-2-defect-verify.json'),
      JSON.stringify({ schema: 1, skill: 'defect-verify', runtime: 'claude', sessionId: 'sess-2', startedAt: '2026-11-21T10:00:00Z', endedAt: '2026-11-21T11:00:00Z' }),
    )
    expect(load()).toMatchObject({ runtime: 'claude', sessionId: 'sess-2', startedAt: '2026-11-21T10:00:00Z', endedAt: '2026-11-21T11:00:00Z' })
  })
})

describe('loadSessionUsage for a forked Claude session (resumed into a new session id)', () => {
  const copied = (ts, mid, output) => JSON.stringify({ ...JSON.parse(assistant(ts, mid, output)), requestSessionId: 'src-1' })
  const forkLog = () => writeLines(join(projects, '-repo', 'fork-1.jsonl'), [
    user('old prompt'), copied('2026-11-21T09:00:00.000Z', 'old', 500), user('new prompt'), assistant('2026-11-21T10:00:30.000Z', 'new', 7),
  ])

  it('drops the history copied from the source session, so the source\'s usage is counted once', () => {
    stamp('claude', 'fork-1')
    writeLines(join(projects, '-repo', 'src-1.jsonl'), [user('old prompt'), assistant('2026-11-21T09:00:00.000Z', 'old', 500)])
    forkLog()
    expect(load().main.usage.map((u) => u.output)).toEqual([7])
  })

  it('keeps the copied history when the source session log is gone (it is then the only record of that usage)', () => {
    stamp('claude', 'fork-1')
    forkLog()
    expect(load().main.usage.map((u) => u.output)).toEqual([500, 7])
  })
})

describe('loadSessionUsage window of an open stamp', () => {
  it('an open stamp ends where another stamp of the same folder recorded its end (a run closed by a forked session)', () => {
    writeFileSync(join(runDir, 'receipts', 'session-claude-a.json'), JSON.stringify({ schema: 1, runtime: 'claude', sessionId: 'a', startedAt: '2026-11-21T10:00:00Z', endedAt: null }))
    writeFileSync(join(runDir, 'receipts', 'session-claude-b.json'), JSON.stringify({ schema: 1, runtime: 'claude', sessionId: 'b', startedAt: null, endedAt: '2026-11-21T11:30:00Z' }))
    expect(load()).toMatchObject({ sessionId: 'a', startedAt: '2026-11-21T10:00:00Z', endedAt: '2026-11-21T11:30:00Z' })
  })
})

describe('loadSessionUsage with names (pilot: which sampled key each subagent was given)', () => {
  const setupPilot = () => {
    stamp('claude', 'sess-1')
    writeLines(join(projects, '-repo', 'sess-1.jsonl'), [user('SECRET orchestrator'), assistant('2026-11-21T10:00:30.000Z', 'a', 1)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-x.jsonl'), [user('SECRET assess BCFR-7 only'), assistant('2026-11-21T10:01:30.000Z', 'b', 7)])
    writeLines(join(projects, '-repo', 'sess-1', 'subagents', 'agent-y.jsonl'), [user('SECRET compare BCFR-7 and BCVE-12'), assistant('2026-11-21T10:01:40.000Z', 'c', 9)])
  }

  it('gives each subagent the names its first user message holds, and never the message text', () => {
    setupPilot()
    const res = loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: projects }, names: ['BCFR-7', 'BCVE-12', 'BCDA-1'] })
    const byOutput = Object.fromEntries(res.subagents.map((s) => [s.usage[0].output, s]))
    expect(byOutput[7].names).toEqual(['BCFR-7'])
    expect(byOutput[9].names).toEqual(['BCFR-7', 'BCVE-12'])
    expect(JSON.stringify(res)).not.toContain('SECRET')
  })

  it('without names a subagent has no names field', () => {
    setupPilot()
    expect(load().subagents.every((s) => !('names' in s))).toBe(true)
  })
})

describe('loadSessionUsage for other runtimes', () => {
  it('codex with no rollout -> not measured with the runtime in the reason', () => {
    stamp('codex', 'thread-1')
    const res = loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: projects, CODEX_HOME: join(tmp, 'codex') } })
    expect(res).toMatchObject({ runtime: 'codex', sessionId: 'thread-1', subagents: [] })
    expect(res.main).toEqual({ measured: false, reason: 'no Codex rollout found for session thread-1' })
  })

  it('codex -> measured from its rollout: usage, model, effort and marked subagents', () => {
    stamp('codex', 'thread-1')
    const codexHome = join(tmp, 'codex')
    const dir = join(codexHome, 'sessions', '2026', '11', '21')
    const rec = (o) => JSON.stringify(o)
    const count = (ts, input, output) => rec({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: output } } } })
    writeLines(join(dir, 'rollout-2026-11-21T10-00-00-thread-1.jsonl'), [
      rec({ timestamp: '2026-11-21T10:00:00Z', type: 'session_meta', payload: { id: 'thread-1' } }),
      rec({ timestamp: '2026-11-21T10:00:01Z', type: 'turn_context', payload: { model: 'gpt-6.2-sol', effort: 'high' } }),
      count('2026-11-21T10:00:30Z', 1000, 100),
    ])
    const res = loadSessionUsage({ runDir, env: { CLAUDE_PROJECTS_DIR: projects, CODEX_HOME: codexHome } })
    expect(res).toMatchObject({ runtime: 'codex', sessionId: 'thread-1', thinkingEffort: 'high', sessionModel: 'gpt-6.2-sol' })
    expect(res.main.measured).toBe(true)
    expect(res.main.usage).toEqual([expect.objectContaining({ model: 'gpt-6.2-sol', input: 1000, output: 100 })])
    expect(res.main.requests).toEqual([])
  })

  it('no stamp -> not measured', () => {
    const res = load()
    expect(res).toMatchObject({ runtime: 'unknown', sessionId: null, subagents: [] })
    expect(res.main).toEqual({ measured: false, reason: 'no session stamp in receipts/' })
  })

  it('an unsafe session id is not used as a path', () => {
    stamp('claude', 'ok')
    writeFileSync(join(runDir, 'receipts', 'session-claude-ok.json'), JSON.stringify({ runtime: 'claude', sessionId: '../x', startedAt: '2026-11-21T10:00:00Z' }))
    expect(load().main).toMatchObject({ measured: false })
  })
})
