// D1 (SPEC-verify-areview-cost §4.8 "USD"): a session of a run-cost skill whose transcript has no
// cost-state gets a priced total from its own usage lines; other sessions are unchanged.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

  it('an automation-review session with no cost-state is priced from its main and subagent lines; a qa-test-plan one stays not covered', async () => {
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
    expect(byId['session-usage:claude:plan'].facts).toMatchObject({ status: 'not-covered', costUsd: null, costSkipReason: 'NO_USAGE' })
    expect(out.notes.priced).toBe(1)
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
    expect(JSON.stringify(out.rows)).not.toContain('secret')
  })
})
