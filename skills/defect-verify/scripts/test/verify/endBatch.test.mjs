import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { costSessionUsage, readTaskMetrics, validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SESSION = '11111111-2222-3333-4444-555555555555'
const T = (s) => `2026-11-21T${s}.000Z`
const assistant = (n, s, input) => JSON.stringify({ type: 'assistant', timestamp: T(s), requestId: `r${n}`, message: { id: `m${n}`, model: 'claude-opus-5-5', usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
const stage = (name, lifecycle, s) => JSON.stringify({ schema_version: 1, kind: 'stage', stage: name, lifecycle, ts: T(s) })

const runFolder = (base, key, steps) => {
  const dir = join(base, 'output', 'defect-verify', key, '20261121T1000Z-claude')
  mkdirSync(join(dir, 'receipts'), { recursive: true })
  writeFileSync(join(dir, 'receipts', `session-claude-${SESSION}.json`), JSON.stringify({ schema: 1, skill: 'defect-verify', runtime: 'claude', sessionId: SESSION, startedAt: T('10:00:00'), endedAt: T('11:00:00') }))
  writeFileSync(join(dir, 'trace.jsonl'), steps.map((s) => `${s}\n`).join(''))
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ verdict: 'pass' }))
  return dir
}

describe('verify.mjs end in a batch (subprocess, real transcript reading)', () => {
  // two `end` children, one per run folder
  it('each run folder gets its own share of the one session, and the shares do not exceed the session', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const base = mkdtempSync(join(tmpdir(), 'dv-e2e-'))
    const projects = join(base, 'projects')
    mkdirSync(join(projects, 'proj'), { recursive: true })
    writeFileSync(join(projects, 'proj', `${SESSION}.jsonl`), [assistant(1, '10:05:00', 1000), assistant(2, '10:15:00', 2000), assistant(3, '10:45:00', 4000)].join('\n') + '\n')
    const a = runFolder(base, 'BCVE-1', [stage('read-ticket', 'open', '10:00:00'), stage('read-ticket', 'close', '10:10:00')])
    const b = runFolder(base, 'BCVE-2', [stage('read-ticket', 'open', '10:10:00'), stage('read-ticket', 'close', '10:20:00')])
    const env = { PATH: process.env.PATH, HOME: base, CLAUDE_PROJECTS_DIR: projects, QA_SKILLS_MAIN_ROOT: base }
    for (const dir of [a, b]) {
      const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'end', dir], { cwd: SKILL_ROOT, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(r.status).toBe(0)
      expect(r.stderr).not.toMatch(/task metrics not written/)
    }
    const ra = readTaskMetrics(a).map((x) => x.record).find((r) => r.task_type === 'defect_verification')
    const rb = readTaskMetrics(b)[0].record
    expect(validateTaskMetrics(ra, { runDir: a })).toEqual([])
    expect(ra.llm_cost_source).toBe('transcript')
    const usdOf = (input) => costSessionUsage({ main: [{ ts: T('10:00:00'), model: 'claude-opus-5-5', input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 }], subagents: [] }).usd
    expect(ra.llm_cost_usd).toBeCloseTo(usdOf(1000), 12)
    expect(rb.llm_cost_usd).toBeCloseTo(usdOf(2000), 12)
    // The 4000-token entry at 10:45 is in no run's window: neither record claims it (T2 gives it to verify_batch).
    expect(ra.llm_cost_usd + rb.llm_cost_usd).toBeLessThan(usdOf(7000))
    const batchRecord = readTaskMetrics(a).map((x) => x.record).find((r) => r.task_type === 'verify_batch')
    expect(batchRecord.llm_cost_usd).toBeCloseTo(usdOf(4000), 12)
    expect(ra.llm_cost_usd + rb.llm_cost_usd + batchRecord.llm_cost_usd).toBeCloseTo(usdOf(7000), 12)
  })
})
