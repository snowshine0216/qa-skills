// readRunCost over automation-review, its hand, file and fix stages, and direct qa-wdio-fix-jobs
// runs (SPEC-verify-areview-cost §4.3, §4.4, §4.8), on real temp output and transcript roots.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readRunCost } from '../../../lib/readers/usage/runCost.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { groupSessions } from '../../../lib/readers/usage/sessionRows.mjs'
import { readStamps } from '../../../lib/readers/usage/stamps.mjs'
import { RATES, t } from './runCostFixtures.mjs'

const SECRET = 'do-not-leak message text'
const PRIMARY = '/Users/someone/primary/output'
const AFT = 'automation-review/afternoon/2026-11-20'
const REP = 'automation-review/reporteditor/2026-11-20'
const FIX = `${AFT}/handoff/fix/tc-1`
const DIRECT = 'qa-wdio-fix-jobs/LibraryHome_X-20261121'
const MIN = 60_000

let seq = 0
const assistant = (min) => {
  seq += 1
  return JSON.stringify({
    type: 'assistant', timestamp: t(min), requestId: `req-${seq}`,
    message: { id: `msg-${seq}`, model: 'm', role: 'assistant', content: [{ type: 'text', text: SECRET }], usage: { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  })
}
const userLine = (min, text) => JSON.stringify({ type: 'user', timestamp: t(min), message: { role: 'user', content: text } })
const stage = (name, lifecycle, min) => JSON.stringify({ schema_version: 1, kind: 'stage', ts: t(min), stage: name, lifecycle })
const steps = (list) => list.flatMap(([name, open, close]) => [stage(name, 'open', open), stage(name, 'close', close)])

describe('readRunCost: automation-review and fix sessions (real temp roots)', () => {
  let tmp, outputRoot, projects
  const write = (path, text) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text) }
  const stampRun = (sid, runDir, skill, start, end, file = `session-claude-${sid}.json`) => write(
    join(outputRoot, runDir, 'receipts', file),
    JSON.stringify({ schema: 1, skill, runtime: 'claude', sessionId: sid, startedAt: t(start), endedAt: end === null ? null : t(end) }),
  )
  const trace = (path, records) => write(join(outputRoot, ...path.split('/')), `${records.join('\n')}\n`)
  const mainLog = (sid, mins) => write(join(projects, '-proj', `${sid}.jsonl`), `${[userLine(mins[0], SECRET), ...mins.map(assistant)].join('\n')}\n`)
  const subagent = (sid, id, agentType, firstMin, prompt) => {
    const dir = join(projects, '-proj', sid, 'subagents')
    write(join(dir, `agent-${id}.jsonl`), `${[userLine(firstMin, `${prompt} ${SECRET}`), assistant(firstMin), assistant(firstMin + 1)].join('\n')}\n`)
    write(join(dir, `agent-${id}.meta.json`), JSON.stringify({ agentType, model: 'm' }))
  }
  const read = () => {
    const { stamps, quarantine } = readStamps(outputRoot)
    expect(quarantine).toEqual([])
    return readRunCost({ outputRoot, projectsDir: projects, sessions: groupSessions(stamps).sessions, readAt: t(2000), now: t(2000), rates: RATES })
  }
  const stepUsd = (row) => Object.fromEntries(row.facts.steps.map((s) => [s.name, s.usd]))
  const rowOf = (out, id) => out.rows.find((r) => r.id === id)

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-runcost-areview-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    mkdirSync(outputRoot)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('a review session over two runs: judge and synth subagents go to the run their first message names, then to its judge / synth step', () => {
    stampRun('rev', AFT, 'automation-review', 0, 100)
    stampRun('rev', REP, 'automation-review', 200, 300)
    trace(`${AFT}/trace/trace.jsonl`, steps([['gather', 0, 10], ['judge', 10, 50], ['synth', 50, 80], ['render', 80, 90]]))
    trace(`${REP}/trace/trace.jsonl`, steps([['gather', 200, 210], ['judge', 210, 250], ['synth', 250, 280]]))
    mainLog('rev', [5, 60, 150, 205, 290])
    subagent('rev', 'j1', 'automation-review-judge', 20, `Judge ${PRIMARY}/${AFT}/cases/tc1.json`)
    subagent('rev', 'j2', 'automation-review-judge', 220, `Judge ${PRIMARY}/${REP}/cases/tc9.json`)
    subagent('rev', 'j3', 'automation-review-judge', 40, `Judge ${PRIMARY}/${REP}/cases/tc8.json`)
    subagent('rev', 's1', 'automation-review-synth', 55, `Synthesize ${PRIMARY}/${AFT}/judged/`)
    const out = read()
    const aft = rowOf(out, `run-cost:claude:rev:${AFT}`)
    const rep = rowOf(out, `run-cost:claude:rev:${REP}`)
    expect(out.rows).toHaveLength(2)
    expect(aft.facts).toMatchObject({ skill: 'automation-review', runDir: AFT, stepsFrom: 'trace', sharedWith: [] })
    expect(aft.source.ref).toBe(`output/${AFT}/trace/trace.jsonl`)
    expect(stepUsd(aft)).toEqual({ gather: 1, judge: 2, synth: 3, render: 0 })
    expect(stepUsd(rep)).toEqual({ gather: 1, judge: 4, synth: 0, '(between steps)': 1 })
    expect(rep.facts.steps.find((s) => s.name === 'judge').subagents).toEqual(['j2', 'j3'])
    expect(out.sessions[0].session.restOfSession.usd).toBe(1)
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 12, rest: 1, total: 13 } })
    expect(JSON.stringify(out)).not.toContain(SECRET)
    out.rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
  })

  it('a hand session over two runs with overlapping windows: hand subagents by named folder, the overlap shared once, review stages of another session left out', () => {
    stampRun('hand', AFT, 'automation-review-hand', 0, 100)
    stampRun('hand', REP, 'automation-review-hand', 50, 150)
    trace(`${AFT}/trace/trace.jsonl`, steps([['gather', -500, -490], ['judge', -490, -450], ['hand', 0, 100]]))
    trace(`${REP}/trace/trace.jsonl`, steps([['hand', 50, 150]]))
    mainLog('hand', [10, 70, 120, 200])
    subagent('hand', 'h1', 'automation-review-hand', 60, `Hand-check ${PRIMARY}/${AFT}/cases/tc1.json`)
    subagent('hand', 'h2', 'automation-review-hand', 70, `Hand-check ${PRIMARY}/${REP}/cases/tc2.json`)
    const out = read()
    const aft = rowOf(out, `run-cost:claude:hand:${AFT}#hand`)
    const rep = rowOf(out, `run-cost:claude:hand:${REP}#hand`)
    expect(aft.facts).toMatchObject({ skill: 'automation-review-hand', runDir: AFT, runKey: `${AFT}#hand`, sharedWith: [`${REP}#hand`] })
    expect(stepUsd(aft)).toEqual({ hand: 3, '(shared)': 1 })
    expect(stepUsd(rep)).toEqual({ hand: 3, '(shared)': 1 })
    expect([aft.facts.totals.usd, rep.facts.totals.usd]).toEqual([3, 3])
    expect(out.sessions[0].session.shared).toMatchObject({ usd: 1, runs: [`${AFT}#hand`, `${REP}#hand`] })
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 6, shared: 1, rest: 1, total: 8 } })
  })

  it('one session holding a hand run, a file run and a fix: one row each by stamp window; the fix folder\'s two skills are one run', () => {
    stampRun('one', AFT, 'automation-review-hand', 0, 100)
    stampRun('one', AFT, 'automation-review-file', 110, 120, 'session-claude-one-automation-review-file.json')
    stampRun('one', FIX, 'automation-review-fix', 130, 230)
    stampRun('one', FIX, 'qa-wdio-fix-jobs', 140, 220, 'session-claude-one-qa-wdio-fix-jobs.json')
    trace(`${AFT}/trace/trace.jsonl`, steps([['hand', 0, 100]]))
    trace(`${FIX}/trace.jsonl`, steps([['worktree', 140, 145], ['validate', 160, 170], ['local-run', 180, 200], ['publish', 210, 215]]))
    mainLog('one', [50, 115, 150, 165, 190, 225, 300])
    subagent('one', 'h1', 'automation-review-hand', 10, `Hand-check ${PRIMARY}/${AFT}/cases/tc1.json`)
    subagent('one', 'fx1', 'automation-review-fix', 185, `Fix the case in ${PRIMARY}/${FIX}/manifest.json`)
    const out = read()
    expect(out.rows.map((r) => r.id)).toEqual([`run-cost:claude:one:${AFT}#file`, `run-cost:claude:one:${AFT}#hand`, `run-cost:claude:one:${FIX}`])
    const [file, hand, fix] = out.rows
    expect(file.facts).toMatchObject({ skill: 'automation-review-file', stepsFrom: 'window', totals: { usd: 1, wallMs: 10 * MIN } })
    expect(file.source.ref).toBe(`output/${AFT}`)
    expect(file.facts.steps).toEqual([expect.objectContaining({ name: 'file', status: 'ok', usd: 1, wallMs: 10 * MIN })])
    expect(stepUsd(hand)).toEqual({ hand: 3 })
    expect(fix.facts).toMatchObject({ skill: 'automation-review-fix', runDir: FIX, stepsFrom: 'trace', sharedWith: [] })
    expect(fix.source.ref).toBe(`output/${FIX}/trace.jsonl`)
    expect(stepUsd(fix)).toEqual({ worktree: 0, validate: 1, 'local-run': 1, publish: 0, 'agent work': 4 })
    expect(fix.facts.steps.find((s) => s.name === 'agent work')).toMatchObject({ subagents: ['fx1'], wallMs: 60 * MIN })
    expect(fix.facts.totals).toMatchObject({ usd: 6, wallMs: 100 * MIN })
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 10, rest: 1, total: 11 } })
    out.rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
  })

  it('a direct qa-wdio-fix-jobs run: verb steps from its trace, the rest of its window is agent work', () => {
    stampRun('dir', DIRECT, 'qa-wdio-fix-jobs', 0, 60)
    trace(`${DIRECT}/trace.jsonl`, steps([['validate', 10, 20], ['candidate', 30, 35], ['record-pr', 50, 55]]))
    mainLog('dir', [5, 15, 40])
    const out = read()
    expect(out.rows).toHaveLength(1)
    expect(out.rows[0].id).toBe(`run-cost:claude:dir:${DIRECT}`)
    expect(out.rows[0].facts).toMatchObject({ skill: 'qa-wdio-fix-jobs', stepsFrom: 'trace', totals: { usd: 3, wallMs: 60 * MIN } })
    expect(stepUsd(out.rows[0])).toEqual({ validate: 1, candidate: 0, 'record-pr': 0, 'agent work': 2 })
    expect(reconcileRunCost(out.sessions[0])).toMatchObject({ ok: true, usd: { runs: 3, rest: 0, total: 3 } })
  })
})
