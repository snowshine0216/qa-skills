import { describe, it, expect } from 'vitest'
import { runReport, writeCostReport, runRefOf } from '../../lib/verify/costReport.mjs'

const RUN_DIR = '/main/output/defect-verify/BCVE-1/20261121T1000Z-claude'
const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const rec = (stage, lifecycle, hhmmss) => ({ kind: 'stage', stage, lifecycle, ts: T(hhmmss) })
const usage = (hhmmss, output) => ({ ts: T(hhmmss), model: 'claude-opus-5-5', input: 1, output, cacheRead: 0, cacheCreation: 0 })

const fakeDeps = (over = {}) => {
  const written = {}
  return {
    written,
    isDir: () => true,
    now: () => new Date(T('10:10:00')),
    readTrace: () => [rec('read-ticket', 'open', '10:00:00'), rec('read-ticket', 'close', '10:01:00'), rec('verdict', 'open', '10:02:00')],
    loadSession: () => ({ runtime: 'claude', sessionId: 'sess-1', main: { measured: true, usage: [usage('10:00:30', 10), usage('10:05:00', 20)] }, subagents: [] }),
    writeFile: (path, text) => { written[path] = text },
    ...over,
  }
}

describe('runRefOf', () => {
  it('splits a run folder into key and run', () => {
    expect(runRefOf(RUN_DIR)).toEqual({ key: 'BCVE-1', run: '20261121T1000Z-claude' })
  })
  it('is null for a key folder, an outside path or a relative one', () => {
    expect(runRefOf('/main/output/defect-verify/BCVE-1')).toBeNull()
    expect(runRefOf('/tmp/x/y/z')).toBeNull()
    expect(runRefOf('output/defect-verify/BCVE-1/r')).toBeNull()
    expect(runRefOf('/main/output/defect-verify/bad/r')).toBeNull()
  })
})

describe('writeCostReport', () => {
  it('attributes tokens to steps and writes cost_report.json and .md', async () => {
    const d = fakeDeps()
    const { report, markdown } = await writeCostReport(RUN_DIR, d)
    expect(report.steps.map((s) => [s.name, s.status, s.tokens.output])).toEqual([['read-ticket', 'ok', 10], ['verdict', 'open', 20]])
    expect(report.meta).toMatchObject({ key: 'BCVE-1', run: '20261121T1000Z-claude', runtime: 'claude', sessionId: 'sess-1', generatedAt: T('10:10:00') })
    expect(report.rateAsOf).toBe('2026-08-26')
    expect(JSON.parse(d.written[`${RUN_DIR}/cost_report.json`])).toEqual(report)
    expect(d.written[`${RUN_DIR}/cost_report.md`]).toBe(markdown)
    expect(markdown).toContain('| read-ticket | ok |')
  })
})

describe('runReport', () => {
  it('counts only usage inside the run (stamp start to end), not the rest of the session', async () => {
    const d = fakeDeps({
      loadSession: () => ({
        runtime: 'claude', sessionId: 'sess-1', startedAt: T('09:59:50'), endedAt: T('10:06:00'),
        main: { measured: true, usage: [usage('09:00:00', 999), usage('10:00:30', 10), usage('10:05:00', 20), usage('10:07:00', 500)] },
        subagents: [],
      }),
    })
    const { report } = await writeCostReport(RUN_DIR, d)
    expect(report.totals.tokens.output).toBe(30)
  })
  it('without a stamp start, the run starts at its first step', async () => {
    const d = fakeDeps({
      loadSession: () => ({ runtime: 'claude', sessionId: 'sess-1', main: { measured: true, usage: [usage('09:00:00', 999), usage('10:00:30', 10)] }, subagents: [] }),
    })
    const { report } = await writeCostReport(RUN_DIR, d)
    expect(report.totals.tokens.output).toBe(10)
  })
  it('prints the markdown and exits 0', async () => {
    const res = await runReport([RUN_DIR], fakeDeps())
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('# defect-verify cost report: BCVE-1')
  })
  it('--json prints the JSON report', async () => {
    const res = await runReport([RUN_DIR, '--json'], fakeDeps())
    expect(JSON.parse(res.stdout).meta.key).toBe('BCVE-1')
  })
  it('exits 1 for a bad or missing RUN_DIR and writes nothing', async () => {
    for (const [args, over] of [[['/tmp/x'], {}], [[], {}], [[RUN_DIR], { isDir: () => false }]]) {
      const d = fakeDeps(over)
      expect((await runReport(args, d)).code).toBe(1)
      expect(d.written).toEqual({})
    }
  })
  it('a report problem warns and exits 0', async () => {
    const res = await runReport([RUN_DIR], fakeDeps({ loadSession: () => { throw new Error('EACCES') } }))
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/warning.*cost report.*EACCES/i)
  })
})
