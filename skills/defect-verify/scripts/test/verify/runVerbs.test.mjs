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
    writeJson: () => {},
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
  it('writes mode.json { mode: auto, at } by default', async () => {
    const writes = []
    const d = fakeDeps({ writeJson: (p, v) => { writes.push([p, v]) } })
    const res = await runStart(['BCVE-1'], d)
    expect(res.code).toBe(0)
    expect(writes).toEqual([[`${RUN_DIR}/mode.json`, { mode: 'auto', at: '2026-11-21T09:05:30.000Z' }]])
  })
  it('--mode interactive is written as interactive, before or after the key', async () => {
    for (const args of [['BCVE-1', '--mode', 'interactive'], ['--mode', 'interactive', 'BCVE-1']]) {
      const writes = []
      const res = await runStart(args, fakeDeps({ writeJson: (p, v) => { writes.push([p, v]) } }))
      expect(res.stdout).toBe(`RUN_DIR=${RUN_DIR}\n`)
      expect(writes[0][1].mode).toBe('interactive')
    }
  })
  it('exits 1 on a bad --mode without touching disk', async () => {
    const d = fakeDeps({ writeJson: () => { throw new Error('no') } })
    const res = await runStart(['BCVE-1', '--mode', 'yolo'], d)
    expect(res.code).toBe(1)
    expect(res.stderr).toMatch(/auto\|interactive/)
    expect(d.log.dirs).toEqual([])
  })
  it('warns but exits 0 when mode.json cannot be written (the run is then interactive)', async () => {
    const res = await runStart(['BCVE-1'], fakeDeps({ writeJson: () => { throw new Error('disk full') } }))
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/warning.*mode\.json.*disk full.*interactive/i)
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

describe('runStep order gate (SPEC-verify-metrics V4)', () => {
  const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: `2026-11-21T09:${s}.000Z` })
  const closedOk = (name) => [stage(name, 'open', '00:00'), stage(name, 'close', '00:30')]
  const gated = (trace) => fakeDeps({ readTrace: () => trace })

  for (const [name, gate] of [['comment', 'approve-verdict'], ['apply', 'approve-verdict'], ['browser-confirm', 'approve-cases']]) {
    it(`refuses ${name} open with exit 2 and appends nothing until ${gate} closed ok`, async () => {
      const d = gated([stage(gate, 'open', '00:00')])
      const res = await runStep([RUN_DIR, name, 'open'], d)
      expect(res.code).toBe(2)
      expect(res.stderr.trim().split('\n')).toHaveLength(1)
      expect(res.stderr).toContain(gate)
      expect(d.log.traces).toEqual([])
    })
    it(`opens ${name} once ${gate} closed ok`, async () => {
      const d = gated(closedOk(gate))
      const res = await runStep([RUN_DIR, name, 'open'], d)
      expect(res).toEqual({ code: 0, stdout: '', stderr: '' })
      expect(d.log.traces).toHaveLength(1)
    })
  }
  it('an auto-mode run opens every gated step without its gate and without reading the trace', async () => {
    const reads = []
    const d = fakeDeps({
      readTrace: () => { throw new Error('must not read') },
      readJson: (p) => { reads.push(p); return { mode: 'auto', at: 'x' } },
      fetchComments: async () => [],
      fetchMyself: async () => ({ accountId: 'me' }),
    })
    for (const name of ['comment', 'apply', 'browser-confirm']) expect((await runStep([RUN_DIR, name, 'open'], d)).code).toBe(0)
    expect(reads[0]).toBe(`${RUN_DIR}/mode.json`)
    expect(d.log.traces).toHaveLength(3)
  })
  it('an interactive mode.json keeps the gate', async () => {
    const d = fakeDeps({ readTrace: () => [], readJson: () => ({ mode: 'interactive' }) })
    expect((await runStep([RUN_DIR, 'comment', 'open'], d)).code).toBe(2)
  })
  it('closing a gated step is never refused', async () => {
    const d = gated([])
    expect((await runStep([RUN_DIR, 'comment', 'close', '--status', 'failed'], d)).code).toBe(0)
    expect(d.log.traces).toHaveLength(1)
  })
  it('ungated opens do not read the trace', async () => {
    const d = fakeDeps({ readTrace: () => { throw new Error('must not read') } })
    expect((await runStep([RUN_DIR, 'approve-verdict', 'open'], d)).code).toBe(0)
  })
  it('an unreadable trace refuses a gated open', async () => {
    const d = fakeDeps({ readTrace: () => { throw new Error('EACCES') } })
    const res = await runStep([RUN_DIR, 'apply', 'open'], d)
    expect(res.code).toBe(2)
    expect(d.log.traces).toEqual([])
  })
  it('a CONFIRM_IN_UI-shaped flow passes the gate end to end', async () => {
    const traces = []
    const d = fakeDeps({
      readTrace: () => traces.map((t) => t.record),
      appendTrace: async (runDir, record) => { traces.push({ runDir, record }); return { written: true, errors: [] } },
    })
    const flow = ['case-list', 'approve-cases', 'browser-confirm', 'verdict', 'approve-verdict', 'comment', 'apply']
    const codes = []
    for (const name of flow) {
      codes.push((await runStep([RUN_DIR, name, 'open'], d)).code, (await runStep([RUN_DIR, name, 'close'], d)).code)
    }
    expect(codes.every((c) => c === 0)).toBe(true)
    expect(traces).toHaveLength(flow.length * 2)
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

describe('runStep comment open: blocked evidence and one comment a day (P4.1, P4.3)', () => {
  const mine = (id) => ({ id, created: '2026-11-21T08:00:00.000+0000', author: { accountId: 'me' }, body: 'Posted by defect-verify (AI).' })
  const autoRun = ({ results = { verdict: 'pass' }, jira = [], ...over } = {}) => {
    const writes = []
    const d = fakeDeps({
      env: { DEFECT_VERIFY_TZ: 'UTC' },
      readTrace: () => { throw new Error('must not read') },
      readJson: (p) => {
        if (p.endsWith('/mode.json')) return { mode: 'auto' }
        if (p.endsWith('/results.json')) return results
        throw new Error('ENOENT')
      },
      writeJson: (p, v) => { writes.push([p, v]) },
      fetchComments: async () => jira,
      fetchMyself: async () => ({ accountId: 'me' }),
      ...over,
    })
    return { d, writes }
  }
  it('refuses with exit 2 and records nothing when today\'s comment exists', async () => {
    const { d } = autoRun({ jira: [mine('30')] })
    const res = await runStep([RUN_DIR, 'comment', 'open'], d)
    expect(res.code).toBe(2)
    expect(res.stderr).toContain('comment 30;')
    expect(d.log.traces).toEqual([])
  })
  it('refuses an unproven blocked verdict', async () => {
    const { d } = autoRun({ results: { verdict: 'blocked' } })
    const res = await runStep([RUN_DIR, 'comment', 'open'], d)
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/blocked/)
  })
  it('--edit <today\'s id> opens the step and writes comment-edit.json', async () => {
    const { d, writes } = autoRun({ jira: [mine('30')] })
    const res = await runStep([RUN_DIR, 'comment', 'open', '--edit', '30'], d)
    expect(res).toEqual({ code: 0, stdout: '', stderr: '' })
    expect(writes).toEqual([[`${RUN_DIR}/comment-edit.json`, { commentId: '30' }]])
    expect(d.log.traces).toHaveLength(1)
  })
  it('--edit with another id is refused and writes nothing', async () => {
    const { d, writes } = autoRun({ jira: [mine('30')] })
    expect((await runStep([RUN_DIR, 'comment', 'open', '--edit', '31'], d)).code).toBe(2)
    expect(writes).toEqual([])
    expect(d.log.traces).toEqual([])
  })
})
