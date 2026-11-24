// D1 (SPEC-verify-areview-cost §4.8 "USD", owner 2026-11-22: every skill): a Claude session whose
// transcript has no cost-state, or whose cost-state covers only its last process, gets a priced total
// from its own main and subagent usage lines; a cost-state covering the whole session stays reported.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readUsage } from '../../../lib/readers/usage/index.mjs'
import { pricedReading } from '../../../lib/readers/usage/pricedSession.mjs'
import { notCoveredReading } from '../../../lib/readers/usage/sessionRows.mjs'

const TOKENS = Object.freeze({ input: 2_000_000, output: 0, cacheRead: 0, cacheCreation: 0 })
const summary = (usd, tokens = TOKENS) => ({ transcriptFound: true, pricedTotal: { tokens, usd }, rateAsOf: '2026-08-26' })

describe('pricedReading (pure)', () => {
  const noUsage = notCoveredReading('claude', 's1', 'NO_USAGE')

  it('a Claude session with no cost-state gets status priced, the priced USD and the same lines\' tokens', () => {
    expect(pricedReading(noUsage, summary(30))).toEqual({
      ...noUsage, status: 'priced', costUsd: 30, costSource: 'priced', costSkipReason: null, tokens: TOKENS, rateAsOf: '2026-08-26',
    })
  })

  it('an unpriced model leaves tokens only, never a 0 or a guess', () => {
    expect(pricedReading(noUsage, summary(null))).toMatchObject({ status: 'tokens-only', costUsd: null, costSource: null, costSkipReason: 'UNKNOWN_MODEL_COST', tokens: TOKENS })
  })

  it('a reported total covering only the last process of a resumed session gives way to the priced total, kept as reportedPartialUsd', () => {
    const partial = { ...noUsage, status: 'reported', costUsd: 7.96, costSource: 'reported', costSkipReason: null, reportedPartial: true, reportedFrom: '2026-11-21T05:20:31.000Z', firstUsageAt: '2026-11-21T02:16:00.000Z' }
    expect(pricedReading(partial, summary(35.35))).toEqual({
      ...partial, status: 'priced', costUsd: 35.35, costSource: 'priced', reportedPartialUsd: 7.96, tokens: TOKENS, rateAsOf: '2026-08-26',
    })
    expect(pricedReading(partial, summary(null))).toBe(partial)
  })

  it('changes nothing for a reported reading, another skip reason, a missing transcript or no usage lines', () => {
    const reported = { ...noUsage, status: 'reported', costUsd: 2, costSource: 'reported', costSkipReason: null }
    expect(pricedReading(reported, summary(30))).toBe(reported)
    const noLog = notCoveredReading('claude', 's1', 'NO_LOG')
    expect(pricedReading(noLog, summary(30))).toBe(noLog)
    expect(pricedReading(noUsage, { transcriptFound: false, pricedTotal: { tokens: null, usd: null } })).toBe(noUsage)
    expect(pricedReading(noUsage, summary(0, { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }))).toBe(noUsage)
    expect(pricedReading(noUsage, undefined)).toBe(noUsage)
  })
})

describe('readUsage: priced session totals (real temp roots)', () => {
  let tmp, outputRoot, projects
  let seq = 0
  const put = (rel, value) => { mkdirSync(join(outputRoot, rel, '..'), { recursive: true }); writeFileSync(join(outputRoot, rel), JSON.stringify(value)) }
  const assistant = (ts) => {
    seq += 1
    return JSON.stringify({ type: 'assistant', timestamp: ts, requestId: `r${seq}`, message: { id: `m${seq}`, model: 'claude-opus-4-7', role: 'assistant', content: [{ type: 'text', text: 'secret' }], usage: { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
  }
  const log = (sid, lines, sub = null) => {
    mkdirSync(join(projects, '-proj', sid, 'subagents'), { recursive: true })
    writeFileSync(join(projects, '-proj', `${sid}.jsonl`), `${lines.join('\n')}\n`)
    if (sub) writeFileSync(join(projects, '-proj', sid, 'subagents', 'agent-j1.jsonl'), `${sub.join('\n')}\n`)
  }
  const stamp = (skill, sid) => ({ schema: 1, skill, runtime: 'claude', sessionId: sid, startedAt: '2026-11-21T01:00:00.000Z', endedAt: '2026-11-21T02:00:00.000Z' })
  const read = () => readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: join(tmp, 'codex'), cacheDir: join(tmp, 'cache'), readAt: '2026-11-22T00:00:00.000Z' })

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-priced-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    mkdirSync(outputRoot)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('a session with no cost-state is priced from its main and subagent lines, whatever its skill', async () => {
    put('automation-review/afternoon/2026-11-21/receipts/session-claude-rev.json', stamp('automation-review', 'rev'))
    put('qa-test-plan/BCIN-2/receipts/session-claude-plan.json', stamp('qa-test-plan', 'plan'))
    log('rev', [assistant('2026-11-21T01:10:00.000Z'), assistant('2026-11-21T03:00:00.000Z')], [assistant('2026-11-21T01:20:00.000Z')])
    log('plan', [assistant('2026-11-21T01:10:00.000Z')])
    const out = await read()
    const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))
    expect(byId['session-usage:claude:rev'].facts).toMatchObject({
      status: 'priced', costUsd: 45, costSource: 'priced', costSkipReason: null, tokens: { input: 3_000_000, output: 0, cacheRead: 0, cacheCreation: 0 },
    })
    expect(byId['session-usage:claude:rev'].facts.costUsd).toBe(byId['run-cost:claude:rev:automation-review/afternoon/2026-11-21'].facts.session.pricedTotal.usd)
    expect(byId['session-usage:claude:plan'].facts).toMatchObject({ status: 'priced', costUsd: 15, costSource: 'priced', costSkipReason: null })
    expect(out.notes.priced).toBe(2)
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
    expect(JSON.stringify(out.rows)).not.toContain('secret')
  })

  it('a session with no usage lines, or no transcript, stays not covered', async () => {
    put('qa-test-plan/BCIN-2/receipts/session-claude-empty.json', stamp('qa-test-plan', 'empty'))
    put('qa-test-plan/BCIN-4/receipts/session-claude-gone.json', stamp('qa-test-plan', 'gone'))
    log('empty', [JSON.stringify({ type: 'user', timestamp: '2026-11-21T01:00:00.000Z', message: { content: 'hi' } })])
    const out = await read()
    const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))
    expect(byId['session-usage:claude:empty'].facts).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE' })
    expect(byId['session-usage:claude:gone'].facts).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_LOG' })
  })

  // 554c3eab (2026-11-21): resumed at 05:20:31, cost-state $7.96, usage lines from 02:16.
  it('a resumed session is priced over all its lines, the partial report kept, whatever its skill; a whole-session report stays', async () => {
    const costState = (startIso) => JSON.stringify({ type: 'cost-state', totalCostUSD: 7.96, startTime: Date.parse(startIso), totalAPIDuration: 1, totalToolDuration: 1, modelUsage: { 'claude-opus-4-7': { inputTokens: 1, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 7.96 } } })
    put('defect-verify/BCIN-1/20261121T0216Z-claude/receipts/session-claude-dv.json', { ...stamp('defect-verify', 'dv'), startedAt: '2026-11-21T02:16:00.000Z', endedAt: '2026-11-21T06:00:00.000Z' })
    put('qa-test-plan/BCIN-2/receipts/session-claude-plan.json', stamp('qa-test-plan', 'plan'))
    put('qa-test-run/BCIN-3/runs/r1/receipts/session-claude-whole.json', stamp('qa-test-run', 'whole'))
    log('whole', [assistant('2026-11-21T05:21:00.000Z'), costState('2026-11-21T05:20:31.000Z')])
    log('dv', [assistant('2026-11-21T02:16:00.000Z'), assistant('2026-11-21T05:30:00.000Z'), costState('2026-11-21T05:20:31.000Z')], [assistant('2026-11-21T03:00:00.000Z')])
    log('plan', [assistant('2026-11-21T01:10:00.000Z'), costState('2026-11-21T05:20:31.000Z')])
    const stage = (lifecycle, ts) => JSON.stringify({ kind: 'stage', stage: 'verdict', lifecycle, ts })
    writeFileSync(join(outputRoot, 'defect-verify/BCIN-1/20261121T0216Z-claude/trace.jsonl'), `${stage('open', '2026-11-21T02:16:00.000Z')}\n${stage('close', '2026-11-21T06:00:00.000Z')}\n`)
    const out = await read()
    const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))
    expect(byId['session-usage:claude:dv'].facts).toMatchObject({
      status: 'priced', costUsd: 45, costSource: 'priced', reportedPartial: true, reportedPartialUsd: 7.96, reportedFrom: '2026-11-21T05:20:31.000Z', firstUsageAt: '2026-11-21T02:16:00.000Z',
    })
    // The partial report is never the run's reported total, although the session is wholly this run.
    expect(byId['run-cost:claude:dv:defect-verify/BCIN-1/20261121T0216Z-claude'].facts).toMatchObject({ totals: { usd: 45, usdSource: 'priced' }, session: { pricedTotal: { usd: 45 } } })
    expect(byId['session-usage:claude:plan'].facts).toMatchObject({ status: 'priced', costUsd: 15, costSource: 'priced', reportedPartial: true, reportedPartialUsd: 7.96 })
    expect(byId['session-usage:claude:whole'].facts).toMatchObject({ status: 'reported', costUsd: 7.96, costSource: 'reported' })
    expect(byId['session-usage:claude:whole'].facts).not.toHaveProperty('reportedPartial')
  })

  it('a symlinked transcript is not priced through the link: the reading records TRANSCRIPT_SYMLINK', async () => {
    put('qa-test-plan/BCIN-2/receipts/session-claude-linked.json', stamp('qa-test-plan', 'linked'))
    writeFileSync(join(tmp, 'elsewhere.jsonl'), `${assistant('2026-11-21T01:10:00.000Z')}\n`)
    mkdirSync(join(projects, '-proj'), { recursive: true })
    symlinkSync(join(tmp, 'elsewhere.jsonl'), join(projects, '-proj', 'linked.jsonl'))
    const out = await read()
    // The cost reader refuses the link itself (claudeFiles.mjs lstat): the reading carries the code.
    expect(out.rows.find((r) => r.id === 'session-usage:claude:linked').facts).toMatchObject({ status: 'not-covered', costUsd: null, costSkipReason: 'TRANSCRIPT_SYMLINK' })
  })

  it('caches parsed transcript usage under the usage cache dir', async () => {
    // A skill with no run-cost config (qa-test-run): the session is priced with its subagent transcript.
    put('qa-test-run/BCIN-2/runs/r1/receipts/session-claude-plan.json', stamp('qa-test-run', 'plan'))
    log('plan', [assistant('2026-11-21T01:10:00.000Z')], [assistant('2026-11-21T01:20:00.000Z')])
    await read()
    expect(readdirSync(join(tmp, 'cache', 'transcripts'))).toHaveLength(2)
  })

  // Claude Code deletes old transcripts: a priced past session keeps its Spend.
  it('a priced session keeps its priced total after its transcript is deleted', async () => {
    const costState = JSON.stringify({ type: 'cost-state', totalCostUSD: 7.96, startTime: Date.parse('2026-11-21T05:20:31.000Z'), totalAPIDuration: 1, totalToolDuration: 1, modelUsage: { 'claude-opus-4-7': { inputTokens: 1, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 7.96 } } })
    put('qa-test-plan/BCIN-2/receipts/session-claude-open.json', stamp('qa-test-plan', 'open'))
    put('qa-test-plan/BCIN-3/receipts/session-claude-resumed.json', stamp('qa-test-plan', 'resumed'))
    log('open', [assistant('2026-11-21T01:10:00.000Z')], [assistant('2026-11-21T01:20:00.000Z')])
    log('resumed', [assistant('2026-11-21T02:16:00.000Z'), costState])
    const facts = (out, sid) => out.rows.find((r) => r.id === `session-usage:claude:${sid}`).facts
    const before = await read()
    expect(facts(before, 'open')).toMatchObject({ status: 'priced', costUsd: 30 })
    expect(facts(before, 'resumed')).toMatchObject({ status: 'priced', costUsd: 15, reportedPartialUsd: 7.96 })
    rmSync(projects, { recursive: true, force: true })
    const after = await read()
    expect(facts(after, 'open')).toEqual(facts(before, 'open'))
    expect(facts(after, 'resumed')).toEqual(facts(before, 'resumed'))
  })

  it('a priced session whose transcript grows is priced again, and a later complete report replaces the priced one', async () => {
    put('qa-test-plan/BCIN-2/receipts/session-claude-grow.json', stamp('qa-test-plan', 'grow'))
    const first = [assistant('2026-11-21T01:10:00.000Z')]
    log('grow', first)
    expect((await read()).rows.find((r) => r.id === 'session-usage:claude:grow').facts).toMatchObject({ status: 'priced', costUsd: 15 })
    log('grow', [...first, assistant('2026-11-21T01:20:00.000Z')])
    expect((await read()).rows.find((r) => r.id === 'session-usage:claude:grow').facts).toMatchObject({ status: 'priced', costUsd: 30 })
    const whole = JSON.stringify({ type: 'cost-state', totalCostUSD: 29.5, startTime: Date.parse('2026-11-21T01:09:00.000Z'), totalAPIDuration: 1, totalToolDuration: 1, modelUsage: {} })
    log('grow', [...first, assistant('2026-11-21T01:20:00.000Z'), whole])
    expect((await read()).rows.find((r) => r.id === 'session-usage:claude:grow').facts).toMatchObject({ status: 'reported', costUsd: 29.5 })
  })

  // A resumed session whose first process ended cleanly: process 1 wrote $5, process 2 (cheaper) $1.
  it('a lower cost-state from a later process is priced, read in one pass or after a cached first process', async () => {
    const costState = (usd, startIso) => JSON.stringify({ type: 'cost-state', totalCostUSD: usd, startTime: Date.parse(startIso), totalAPIDuration: 1, totalToolDuration: 1, modelUsage: { 'claude-opus-4-7': { inputTokens: 1, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: usd } } })
    put('qa-test-plan/BCIN-2/receipts/session-claude-two.json', stamp('qa-test-plan', 'two'))
    const first = [assistant('2026-11-21T01:10:00.000Z'), costState(5, '2026-11-21T01:09:00.000Z')]
    log('two', first)
    expect((await read()).rows.find((r) => r.id === 'session-usage:claude:two').facts).toMatchObject({ status: 'reported', costUsd: 5 })
    log('two', [...first, assistant('2026-11-21T04:10:00.000Z'), costState(1, '2026-11-21T04:09:00.000Z')])
    expect((await read()).rows.find((r) => r.id === 'session-usage:claude:two').facts).toMatchObject({
      status: 'priced', costUsd: 30, costSource: 'priced', reportedPartial: true, reportedPartialUsd: 1, reportedFrom: '2026-11-21T04:09:00.000Z',
    })
  })
})
