import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { readTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { writePilotMetrics } from '../../lib/pilot/pilotMetricsEnd.mjs'

const T = (s) => `2026-11-25T${s}.000Z`
const entry = (s, input) => ({ ts: T(s), model: 'claude-opus-5-5', input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const ENTRIES = [
  { key: 'A-1', testable: true, category: null, reason: 'r', evidence: ['e'] },
  { key: 'B-2', testable: false, category: 'missing-repro', reason: 'r', evidence: ['e'] },
]
const pilotDir = () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'dv-pilotm-')), 'output', 'defect-verify', '_pilot', '20261125T1000Z-claude')
  mkdirSync(join(dir, 'assess'), { recursive: true })
  ;['sample.json', 'assessments.json', 'summary.json'].forEach((f) => writeFileSync(join(dir, f), '{}'))
  writeFileSync(join(dir, 'assess', 'B-2.json'), '{}')
  return dir
}
const session = {
  runtime: 'claude', sessionId: 'sess-1', startedAt: T('10:00:00'), endedAt: T('10:40:00'),
  main: { measured: true, usage: [entry('10:01:00', 1000)] },
  subagents: [{ names: ['A-1'], usage: [entry('10:05:00', 2000)] }, { names: ['B-2'], usage: [entry('10:06:00', 3000)] }],
}
const deps = (over = {}) => {
  const asked = []
  return {
    asked,
    loadSession: (dir, opts) => { asked.push(opts); return session },
    isFile: (p) => existsSync(p) && statSync(p).isFile(),
    readText: () => '---\nversion: 3.2.0\n---\n',
    skillMdPath: 'SKILL.md', writeTaskMetrics, now: () => new Date(T('10:41:00')),
    ...over,
  }
}

describe('writePilotMetrics', () => {
  it('writes one record per sampled key and one verify_batch record into <PILOT_DIR>/metrics/', async () => {
    const dir = pilotDir()
    const d = deps()
    expect(await writePilotMetrics(dir, ENTRIES, d)).toBe('')
    expect(d.asked).toEqual([{ names: ['A-1', 'B-2'] }])
    const read = readTaskMetrics(dir)
    expect(read.every((x) => x.errors.length === 0)).toBe(true)
    const byType = (t) => read.map((x) => x.record).filter((r) => r.task_type === t)
    const [a, b] = byType('defect_assessment').sort((x, y) => x.task_id.localeCompare(y.task_id))
    const [batch] = byType('verify_batch')
    expect(a).toMatchObject({ task_id: 'defect_assessment:A-1', harness_version: '3.2.0', evidence: ['assessments.json', 'summary.json'] })
    expect(b.evidence).toEqual(['assessments.json', 'summary.json', 'assess/B-2.json'])
    expect(batch.evidence).toEqual(['sample.json', 'summary.json'])
    const total = costSessionUsage({ main: [...session.main.usage, ...session.subagents.flatMap((s) => s.usage)], subagents: [] }).usd
    expect(a.llm_cost_usd + b.llm_cost_usd + batch.llm_cost_usd).toBeCloseTo(total, 12)
    expect(readdirSync(join(dir, 'metrics')).filter((f) => f.endsWith('.json'))).toHaveLength(3)
  })
  it('a write failure is a warning, never a throw', async () => {
    const warn = await writePilotMetrics(pilotDir(), ENTRIES, deps({ writeTaskMetrics: () => { throw new Error('disk full') } }))
    expect(warn).toMatch(/pilot metrics not written: disk full/)
  })
})
