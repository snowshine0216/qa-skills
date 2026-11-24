import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readRunCost } from '../../../lib/readers/usage/runCost.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { groupSessions } from '../../../lib/readers/usage/sessionRows.mjs'
import { readStamps } from '../../../lib/readers/usage/stamps.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { RATES, t } from './runCostFixtures.mjs'

const SECRET = 'do-not-leak message text'
const SID = 'sess-1'
let seq = 0
const assistant = (min, { input = 1_000_000, model = 'm' } = {}) => {
  seq += 1
  return JSON.stringify({
    type: 'assistant', timestamp: t(min), requestId: `req-${seq}`,
    message: { id: `msg-${seq}`, model, role: 'assistant', content: [{ type: 'text', text: SECRET }], usage: { input_tokens: input, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  })
}
const userLine = (min, text) => JSON.stringify({ type: 'user', timestamp: t(min), message: { role: 'user', content: text } })
const stage = (name, lifecycle, min) => JSON.stringify({ kind: 'stage', stage: name, lifecycle, ts: t(min), reason: SECRET })

describe('readRunCost (real temp roots)', () => {
  let tmp, outputRoot, projects
  const write = (path, text) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text) }
  const stampRun = (runDir, start, end, { skill = 'defect-verify', sid = SID } = {}) => write(
    join(outputRoot, runDir, 'receipts', `session-claude-${sid}.json`),
    JSON.stringify({ schema: 1, skill, runtime: 'claude', sessionId: sid, startedAt: t(start), endedAt: end === null ? null : t(end) }),
  )
  const trace = (runDir, lines) => write(join(outputRoot, runDir, 'trace.jsonl'), `${lines.join('\n')}\n`)
  const mainLog = (lines, sid = SID) => write(join(projects, '-proj', `${sid}.jsonl`), `${lines.join('\n')}\n`)
  const subagent = (id, agentType, lines) => {
    const dir = join(projects, '-proj', SID, 'subagents')
    write(join(dir, `agent-${id}.jsonl`), `${lines.join('\n')}\n`)
    write(join(dir, `agent-${id}.meta.json`), JSON.stringify({ agentType, model: 'm' }))
  }
  const read = (reported = {}) => {
    const { sessions } = groupSessions(readStamps(outputRoot).stamps)
    return readRunCost({ outputRoot, projectsDir: projects, sessions, reported, readAt: t(2000), rates: RATES })
  }

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-runcost-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    mkdirSync(outputRoot)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('(a) a cost_report.json written for the session is taken as-is', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    const report = {
      steps: [{ name: 'verdict', status: 'ok', open: false, wallMs: 10, gateWaitMs: 0, tokens: { input: 1_000_000, output: 0, cacheRead: 0, cacheCreation: 0 }, byModel: { m: { tokens: { input: 1_000_000, output: 0, cacheRead: 0, cacheCreation: 0 }, usd: 1 } }, usd: 1 }],
      totals: { wallMs: 10, gateWaitMs: 0, tokens: { input: 1_000_000, output: 0, cacheRead: 0, cacheCreation: 0 }, usd: 1, unpricedModels: [] },
      rateAsOf: '2026-01-01', meta: { runtime: 'claude', sessionId: SID },
    }
    write(join(outputRoot, R, 'cost_report.json'), JSON.stringify(report))
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    mainLog([userLine(0, SECRET), assistant(5)])
    const out = read()
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0]).toMatchObject({ id: `run-cost:claude:${SID}:${R}`, source: { ref: `output/${R}/cost_report.json` } })
    expect(out.rows[0].facts).toMatchObject({ stepsFrom: 'cost-report', steps: [{ ...report.steps[0], usdSource: 'priced' }], totals: { usd: 1, usdSource: 'priced' } })
    expect(reconcileRunCost(out.sessions[0]).ok).toBe(true)
    expect(validateRow(out.rows[0])).toEqual({ ok: true, errors: [] })
  })

  it('measures AI time from the main and subagent transcripts, leaving out waiting on a person', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    mainLog([userLine(0, SECRET), assistant(5), userLine(30, SECRET), assistant(32)])
    subagent('a1', 'general-purpose', [userLine(10, `check ${R}`), assistant(12)])
    const [row] = read().rows
    expect(row.facts.totals).toMatchObject({ aiMs: 9 * 60_000, wallMs: 60 * 60_000 })
    expect(JSON.stringify(row)).not.toContain(SECRET)
  })

  it('a malformed cost_report.json falls back to the trace', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    write(join(outputRoot, R, 'cost_report.json'), JSON.stringify({ steps: [null], totals: 'x', meta: { sessionId: SID } }))
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    mainLog([assistant(5)])
    expect(read().rows[0].facts).toMatchObject({ stepsFrom: 'trace', totals: { usd: 1 } })
  })

  it('(b) a 7-run shared session with its own step windows per run: 7 rows that reconcile', () => {
    const runs = Array.from({ length: 7 }, (_, i) => ({ runDir: `defect-verify/BCIN-${i + 1}/r${i + 1}`, at: i * 100 }))
    runs.forEach(({ runDir, at }) => {
      stampRun(runDir, at, at + 60)
      trace(runDir, [stage('read-ticket', 'open', at), stage('read-ticket', 'close', at + 10), stage('browser-confirm', 'open', at + 20), stage('browser-confirm', 'close', at + 40)])
    })
    mainLog([userLine(0, SECRET), ...runs.flatMap(({ at }) => [assistant(at + 5), assistant(at + 50)]), assistant(90)])
    subagent('bc3', 'general-purpose', [userLine(225, `Confirm the fix in /main/output/${runs[2].runDir} ${SECRET}`), assistant(225), assistant(230)])
    const out = read()
    expect(out.rows).toHaveLength(7)
    expect(out.rows.map((r) => r.facts.totals.usd)).toEqual([2, 2, 4, 2, 2, 2, 2])
    const third = out.rows[2].facts.steps.find((s) => s.name === 'browser-confirm')
    expect(third).toMatchObject({ usd: 2, subagents: ['bc3'] })
    expect(out.sessions[0].session.restOfSession.usd).toBe(1)
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 16, rest: 1, total: 17 } })
    expect(JSON.stringify(out)).not.toContain(SECRET)
    expect(out.notes).toEqual({ sessions: 1, rows: 7, unreconciled: [] })
  })

  it('(c) no cost report and no trace: STEPS_NOT_RECORDED, the session total is not split', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60, { skill: 'rtt-verify' })
    mainLog([assistant(5)])
    const [row] = read().rows
    expect(row.facts).toMatchObject({ skill: 'defect-verify', stepsFrom: 'none', steps: [], totals: null, reason: 'STEPS_NOT_RECORDED' })
    expect(row.facts.session.notRecorded).toMatchObject({ usd: 1, runs: [R] })
  })

  it('(d) overlapping run windows: sharedWith set, the overlap counted once', () => {
    const A = 'defect-verify/BCIN-1/r1'
    const B = 'defect-verify/BCIN-2/r2'
    stampRun(A, 0, 30)
    stampRun(B, 20, 50)
    trace(A, [stage('read-ticket', 'open', 0), stage('read-ticket', 'close', 30)])
    trace(B, [stage('read-ticket', 'open', 20), stage('read-ticket', 'close', 50)])
    mainLog([assistant(10), assistant(25), assistant(40)])
    const out = read()
    const [rowA, rowB] = out.rows
    expect(rowA.facts.sharedWith).toEqual([B])
    expect(rowB.facts.sharedWith).toEqual([A])
    expect([rowA.facts.totals.usd, rowB.facts.totals.usd]).toEqual([1, 1])
    expect(out.sessions[0].session.shared).toMatchObject({ usd: 1, runs: [A, B] })
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { total: 3 } })
  })

  it('reads only sessions stamped by a configured skill; a missing transcript is not split', () => {
    stampRun('qa-test-run/BCIN-9/runs/r1', 0, 60, { skill: 'qa-test-run', sid: 'other' })
    stampRun('defect-verify/BCIN-1/r1', 0, 60, { sid: 'gone' })
    trace('defect-verify/BCIN-1/r1', [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    const out = read()
    expect(out.rows.map((r) => r.id)).toEqual(['run-cost:claude:gone:defect-verify/BCIN-1/r1'])
    expect(out.rows[0].facts).toMatchObject({ stepsFrom: 'none', reason: 'NO_TRANSCRIPT' })
  })

  it('a symlinked transcript is not followed: the run says TRANSCRIPT_SYMLINK, not NO_TRANSCRIPT', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    write(join(tmp, 'elsewhere.jsonl'), `${assistant(5)}\n`)
    mkdirSync(join(projects, '-proj'), { recursive: true })
    symlinkSync(join(tmp, 'elsewhere.jsonl'), join(projects, '-proj', `${SID}.jsonl`))
    const out = read()
    expect(out.rows[0].facts).toMatchObject({ stepsFrom: 'none', reason: 'TRANSCRIPT_SYMLINK', session: { transcriptFound: false, transcriptSkipReason: 'TRANSCRIPT_SYMLINK' } })
    expect(out.sessions[0].session).toMatchObject({ transcriptFound: false, transcriptSkipReason: 'TRANSCRIPT_SYMLINK' })
  })

  it('caches the main transcript usage per file under the cache dir', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    mainLog([assistant(5)])
    const cacheDir = join(tmp, 'cache')
    const { sessions } = groupSessions(readStamps(outputRoot).stamps)
    const once = readRunCost({ outputRoot, projectsDir: projects, sessions, readAt: t(2000), rates: RATES, cacheDir })
    expect(readdirSync(join(cacheDir, 'transcripts'))).toHaveLength(1)
    expect(readRunCost({ outputRoot, projectsDir: projects, sessions, readAt: t(2000), rates: RATES, cacheDir }).rows).toEqual(once.rows)
  })

  it('uses the session reported total when the session is wholly one run', () => {
    const R = 'defect-verify/BCIN-1/r1'
    stampRun(R, 0, 60)
    trace(R, [stage('verdict', 'open', 0), stage('verdict', 'close', 60)])
    mainLog([assistant(5)])
    const [row] = read({ [`claude:${SID}`]: 1.25 }).rows
    expect(row.facts.totals).toMatchObject({ usd: 1.25, usdSource: 'reported', pricedUsd: 1 })
  })
})
