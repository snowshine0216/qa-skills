import { describe, it, expect } from 'vitest'
import { runStart, runEnd, runStep, recordStep } from '../../lib/verify/runVerbs.mjs'

const ROOT = '/main'
const RUN_DIR = '/main/output/defect-verify/BCVE-1/20261121T0905Z-claude'

const fakeDeps = (over = {}) => {
  const log = { dirs: [], stamps: [], traces: [] }
  return {
    log,
    env: { CLAUDE_CODE_SESSION_ID: 'sess-1' },
    now: () => new Date('2026-11-21T09:05:30.000Z'),
    mainRoot: () => ROOT,
    makeDir: (p) => { log.dirs.push(p) },
    listDir: () => [],
    isDir: () => true,
    writeStamp: (req) => { log.stamps.push(req); return { code: 0, stdout: 'x', stderr: '' } },
    appendTrace: async (runDir, record) => { log.traces.push({ runDir, record }); return { written: true, errors: [] } },
    ...over,
  }
}

describe('runStart', () => {
  it('creates the run folder under the main root and prints RUN_DIR', async () => {
    const d = fakeDeps()
    const res = await runStart(['BCVE-1'], d)
    expect(res).toEqual({ code: 0, stdout: `RUN_DIR=${RUN_DIR}\n`, stderr: '' })
    expect(d.log.dirs).toEqual([RUN_DIR])
    expect(d.log.stamps).toEqual([{ runDir: RUN_DIR, phase: 'start' }])
  })
  it('a second start in the same minute gets the next free name, not the existing folder', async () => {
    const listed = []
    const d = fakeDeps({ listDir: (p) => { listed.push(p); return ['20261121T0905Z-claude'] } })
    const res = await runStart(['BCVE-1'], d)
    expect(listed).toEqual(['/main/output/defect-verify/BCVE-1'])
    expect(res.stdout).toBe(`RUN_DIR=${RUN_DIR}-2\n`)
    expect(d.log.dirs).toEqual([`${RUN_DIR}-2`])
  })
  it('names the runtime from the env', async () => {
    const d = fakeDeps({ env: { CODEX_THREAD_ID: 't' } })
    const res = await runStart(['BCVE-1'], d)
    expect(res.stdout).toContain('-codex\n')
  })
  it('takes the root only from mainRoot, never from the working directory', async () => {
    const d = fakeDeps({ mainRoot: () => '/elsewhere/primary' })
    const res = await runStart(['BCVE-1'], d)
    expect(res.stdout).toMatch(/^RUN_DIR=\/elsewhere\/primary\/output\/defect-verify\/BCVE-1\//)
  })
  it('exits 1 on an invalid or missing key without touching disk', async () => {
    for (const args of [['bcve-1'], [], ['../X-1']]) {
      const d = fakeDeps()
      expect((await runStart(args, d)).code).toBe(1)
      expect(d.log.dirs).toEqual([])
    }
  })
  it('exits 1 when the main root cannot be resolved', async () => {
    const res = await runStart(['BCVE-1'], fakeDeps({ mainRoot: () => { throw new Error('MAIN_ROOT_UNRESOLVED: x') } }))
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('MAIN_ROOT_UNRESOLVED')
  })
  it('warns but exits 0 when the stamp fails', async () => {
    const res = await runStart(['BCVE-1'], fakeDeps({ writeStamp: () => ({ code: 2, stdout: '', stderr: '{"error":"bad"}' }) }))
    expect(res.code).toBe(0)
    expect(res.stdout).toBe(`RUN_DIR=${RUN_DIR}\n`)
    expect(res.stderr).toMatch(/warning.*stamp.*bad/i)
  })
  it('warns but exits 0 when the stamp throws', async () => {
    const res = await runStart(['BCVE-1'], fakeDeps({ writeStamp: () => { throw new Error('boom') } }))
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/warning.*boom/i)
  })
})

describe('runEnd', () => {
  it('writes the end stamp for an existing run folder', async () => {
    const d = fakeDeps()
    const res = await runEnd([RUN_DIR], d)
    expect(res.code).toBe(0)
    expect(d.log.stamps).toEqual([{ runDir: RUN_DIR, phase: 'end' }])
  })
  it('exits 1 for a folder outside output/defect-verify or a missing one', async () => {
    expect((await runEnd(['/tmp/x'], fakeDeps())).code).toBe(1)
    expect((await runEnd([], fakeDeps())).code).toBe(1)
    expect((await runEnd([RUN_DIR], fakeDeps({ isDir: () => false }))).code).toBe(1)
  })
  it('warns but exits 0 when the stamp fails', async () => {
    const res = await runEnd([RUN_DIR], fakeDeps({ writeStamp: () => ({ code: 2, stdout: '', stderr: 'nope' }) }))
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/warning/i)
  })
})

describe('runEnd closing and cost report', () => {
  const stage = (name, lifecycle, ts) => ({ kind: 'stage', stage: name, lifecycle, ts })
  const reportDeps = () => {
    const events = []
    const d = fakeDeps({
      readTrace: () => [
        stage('read-ticket', 'open', '2026-11-21T09:00:00.000Z'), stage('read-ticket', 'close', '2026-11-21T09:01:00.000Z'),
        stage('verdict', 'open', '2026-11-21T09:02:00.000Z'),
        ...events.filter((e) => e.kind === 'trace').map((e) => e.record),
      ],
      loadSession: () => ({ runtime: 'claude', sessionId: 'sess-1', main: { measured: false, reason: 'no log' }, subagents: [] }),
      writeFile: (path) => { events.push({ kind: 'file', path }) },
    })
    return {
      events,
      deps: {
        ...d,
        writeStamp: (req) => { events.push({ kind: 'stamp', phase: req.phase }); return { code: 0 } },
        appendTrace: async (runDir, record) => { events.push({ kind: 'trace', record }); return { written: true, errors: [] } },
      },
    }
  }

  it('closes each still-open step as fail "not closed", then stamps, then writes the report', async () => {
    const { events, deps } = reportDeps()
    const res = await runEnd([RUN_DIR], deps)
    expect(res.code).toBe(0)
    expect(events.map((e) => e.kind)).toEqual(['trace', 'stamp', 'file', 'file'])
    expect(events[0].record).toMatchObject({ stage: 'verdict', lifecycle: 'fail', reason: 'not closed' })
    expect(events.slice(2).map((e) => e.path)).toEqual([`${RUN_DIR}/cost_report.json`, `${RUN_DIR}/cost_report.md`])
  })

  it('prints a one-line totals summary', async () => {
    const res = await runEnd([RUN_DIR], reportDeps().deps)
    expect(res.stdout).toMatch(/^cost: wall .*, gate wait .*, tokens not measured: no log\n$/)
  })

  it('a report failure warns and still exits 0 after the stamp', async () => {
    const { events, deps } = reportDeps()
    const res = await runEnd([RUN_DIR], { ...deps, loadSession: () => { throw new Error('boom') } })
    expect(res.code).toBe(0)
    expect(events.some((e) => e.kind === 'stamp')).toBe(true)
    expect(res.stderr).toMatch(/warning.*cost report.*boom/i)
  })
})

describe('runStep', () => {
  it('appends one stage record to the run folder', async () => {
    const d = fakeDeps()
    const res = await runStep([RUN_DIR, 'read-ticket', 'close', '--status', 'failed', '--note', 'x'], d)
    expect(res.code).toBe(0)
    expect(d.log.traces).toHaveLength(1)
    expect(d.log.traces[0].runDir).toBe(RUN_DIR)
    expect(d.log.traces[0].record).toMatchObject({
      stage: 'read-ticket', lifecycle: 'fail', reason: 'x', ts: '2026-11-21T09:05:30.000Z',
    })
  })
  it('exits 1 on a bad step name', async () => {
    const d = fakeDeps()
    expect((await runStep([RUN_DIR, 'nap', 'open'], d)).code).toBe(1)
    expect(d.log.traces).toEqual([])
  })
  it('warns but exits 0 when the write is refused or throws', async () => {
    const refused = await runStep([RUN_DIR, 'verdict', 'open'], fakeDeps({ appendTrace: async () => ({ written: false, errors: ['EACCES'] }) }))
    expect(refused.code).toBe(0)
    expect(refused.stderr).toMatch(/warning.*EACCES/i)
    const thrown = await runStep([RUN_DIR, 'verdict', 'open'], fakeDeps({ appendTrace: async () => { throw new Error('disk') } }))
    expect(thrown.code).toBe(0)
    expect(thrown.stderr).toMatch(/warning.*disk/i)
  })
})

describe('recordStep', () => {
  it('returns a warning string instead of throwing', async () => {
    const warning = await recordStep(
      { runDir: RUN_DIR, name: 'apply', action: 'open', status: 'ok', note: null },
      fakeDeps({ appendTrace: () => { throw new Error('sync boom') } }),
    )
    expect(warning).toMatch(/sync boom/)
  })
  it('returns an empty string when written', async () => {
    const warning = await recordStep({ runDir: RUN_DIR, name: 'apply', action: 'open', status: 'ok', note: null }, fakeDeps())
    expect(warning).toBe('')
  })
})
