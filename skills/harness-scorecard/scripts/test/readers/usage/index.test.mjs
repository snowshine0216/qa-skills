import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readUsage } from '../../../lib/readers/usage/index.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
const stamp = (skill, runtime, sessionId, startedAt = '2026-11-15T01:00:00.000Z') =>
  ({ schema: 1, skill, runtime, sessionId, startedAt, endedAt: null })
const costLine = (cost, model = 'claude-opus-5-5') => JSON.stringify({
  type: 'cost-state', totalCostUSD: cost,
  modelUsage: { [model]: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40, costUSD: cost } },
})

const GROK_SID = '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03'
const GROK_RECEIPT = readFileSync(join(import.meta.dirname, '../../fixtures/grok-usage/session.json'), 'utf8')

describe('readUsage (real temp roots)', () => {
  let tmp, outputRoot, projects, codexRoot, cacheDir, qaRuns, extractRoot
  const put = (rel, value) => {
    mkdirSync(join(outputRoot, rel, '..'), { recursive: true })
    writeFileSync(join(outputRoot, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const log = (sessionId, lines) => {
    mkdirSync(join(projects, '-proj'), { recursive: true })
    writeFileSync(join(projects, '-proj', `${sessionId}.jsonl`), `${lines.join('\n')}\n`)
  }
  const read = () => readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: codexRoot, cacheDir, qaRunsRoot: qaRuns, extractRoot, readAt: READ_AT })
  const receipt = (rel, body) => {
    mkdirSync(join(qaRuns, rel, '..'), { recursive: true })
    writeFileSync(join(qaRuns, rel), body)
  }

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-usage-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    codexRoot = join(tmp, 'sessions')
    cacheDir = join(tmp, 'cache')
    qaRuns = join(tmp, 'qa-runs')
    extractRoot = join(tmp, 'extracted')
    mkdirSync(outputRoot)
    mkdirSync(qaRuns)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('one row per session: claude from its log, codex with no rollout as NO_LOG, unknown runtime only in notes', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', stamp('qa-wdio-fix-jobs', 'claude', 's1'))
    put('qa-wdio-author/BCIN-1/runs/r1/receipts/session-claude-s1.json', stamp('qa-wdio-author', 'claude', 's1'))
    put('qa-test-plan/BCIN-2/receipts/session-codex-c1.json', stamp('qa-test-plan', 'codex', 'c1'))
    put('qa-test-run/BCIN-3/runs/r2/receipts/session-unknown-unknown.json', stamp('qa-test-run', 'unknown', null))
    log('s1', ['{"type":"user","message":"hello"}', costLine(2.5)])
    const out = await read()
    // A qa-wdio-fix-jobs session also gets its run-cost row (SPEC-verify-areview-cost §4.8).
    expect(out.rows.map((r) => r.id)).toEqual(['session-usage:claude:s1', 'session-usage:codex:c1', 'run-cost:claude:s1:qa-wdio-fix-jobs/A'])
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
    const [claude, codex] = out.rows
    expect(claude).toMatchObject({ model: 'claude-opus-5-5', facts: { status: 'reported', costUsd: 2.5, runs: [{ skill: 'qa-wdio-author', runDir: 'qa-wdio-author/BCIN-1/runs/r1' }, { skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }] } })
    expect(JSON.stringify(claude)).not.toContain('hello')
    expect(codex).toMatchObject({ model: null, facts: { status: 'not-covered', costSkipReason: 'NO_LOG', costUsd: null } })
    expect(out.notes.unknownRuntimeRuns).toEqual(['qa-test-run/BCIN-3/runs/r2'])
    expect(out.receipts).toEqual([expect.objectContaining({ sourceId: 'usage', status: 'ok', itemsRead: 4, itemsExpected: null, quarantined: [], error: null })])
  })

  it('a codex stamp is read from its rollout: tokens-only, model filled, no message text', async () => {
    const cid = '01a1d8ef-aeb8-7a71-b42d-586c389ce75d'
    put(`qa-test-plan/BCIN-2/receipts/session-codex-${cid}.json`, stamp('qa-test-plan', 'codex', cid))
    mkdirSync(join(codexRoot, '2026', '11', '15'), { recursive: true })
    writeFileSync(join(codexRoot, '2026', '11', '15', `rollout-2026-11-15T09-00-00-${cid}.jsonl`), [
      JSON.stringify({ type: 'session_meta', payload: { id: cid, session_id: cid, base_instructions: { text: 'hello' } } }),
      JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6-luna' } }),
      JSON.stringify({ type: 'response_item', payload: { type: 'message', content: 'hello' } }),
      JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 8, cached_input_tokens: 5, cache_write_input_tokens: 0, output_tokens: 2, total_tokens: 10 } } } }),
    ].join('\n'))
    const out = await read()
    const [row] = out.rows
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row).toMatchObject({
      id: `session-usage:codex:${cid}`, model: 'gpt-6-luna', source: { kind: 'usage-codex' },
      facts: { status: 'tokens-only', costUsd: null, costSkipReason: 'COST_NOT_REPORTED', tokens: { input: 3, cacheRead: 5, output: 2, cacheCreation: 0 } },
    })
    expect(JSON.stringify(row)).not.toContain('hello')
    expect(out.notes).toMatchObject({ fromLog: 1 })
  })

  it('a stamp from a runtime without a reader stays NO_READER', async () => {
    put('qa-test-plan/BCIN-2/receipts/session-grok-g1.json', stamp('qa-test-plan', 'grok', 'g1'))
    const [row] = (await read()).rows
    expect(row.facts).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_READER' })
  })

  it('a claude session with no log and no cache is not covered (NO_LOG), never zero', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-gone.json', stamp('qa-wdio-fix-jobs', 'claude', 'gone'))
    const [row] = (await read()).rows
    expect(row.facts).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_LOG', costUsd: null, tokens: null })
  })

  it('a deleted log keeps the cached reading and an identical row', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', stamp('qa-wdio-fix-jobs', 'claude', 's1'))
    log('s1', [costLine(1.5)])
    const first = await read()
    rmSync(join(projects, '-proj', 's1.jsonl'))
    const second = await read()
    expect(second.rows[0].facts).toEqual(first.rows[0].facts)
    expect(second.notes).toMatchObject({ fromCache: 1, fromLog: 0 })
  })

  it('a defect-verify session also gets run-cost rows; its session-usage row keeps the reported total', async () => {
    const runDir = 'defect-verify/BCIN-1/r1'
    put(`${runDir}/receipts/session-claude-v1.json`, { ...stamp('defect-verify', 'claude', 'v1'), endedAt: '2026-11-15T02:00:00.000Z' })
    put(`${runDir}/trace.jsonl`, [
      { kind: 'stage', stage: 'verdict', lifecycle: 'open', ts: '2026-11-15T01:00:00.000Z' },
      { kind: 'stage', stage: 'verdict', lifecycle: 'close', ts: '2026-11-15T01:30:00.000Z' },
    ].map((r) => JSON.stringify(r)).join('\n'))
    const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    log('v1', [
      JSON.stringify({ type: 'assistant', timestamp: '2026-11-15T01:10:00.000Z', requestId: 'q1', message: { id: 'm1', model: 'claude-opus-4-7', usage, content: [{ type: 'text', text: 'hello' }] } }),
      costLine(0.5, 'claude-opus-4-7'),
    ])
    const out = await read()
    expect(out.rows.map((r) => r.id)).toEqual(['session-usage:claude:v1', `run-cost:claude:v1:${runDir}`])
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
    const [session, runCost] = out.rows
    expect(session.facts).toMatchObject({ costUsd: 0.5, costSource: 'reported' })
    expect(runCost.facts).toMatchObject({ stepsFrom: 'trace', totals: { usd: 0.5, usdSource: 'reported' } })
    expect(runCost.facts.totals.pricedUsd).toBeCloseTo((1000 * 15 + 100 * 75) / 1e6, 12)
    expect(JSON.stringify(out.rows)).not.toContain('hello')
    expect(out.notes.runCost).toEqual({ sessions: 1, rows: 1, unreconciled: [] })
  })

  it('a bad stamp makes the receipt partial', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', '{')
    const out = await read()
    expect(out.rows).toEqual([])
    expect(out.quarantine).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ status: 'partial', itemsRead: 0, quarantined: out.quarantine })
  })

  describe('Grok bot receipts from the qa-runs root', () => {
    it('a review receipt becomes a grok session row: reported cost, the bot run, the report day', async () => {
      receipt(`20261117-afternoon/usage/review-${GROK_SID}.json`, GROK_RECEIPT)
      const out = await read()
      expect(out.rows).toHaveLength(1)
      const [row] = out.rows
      expect(validateRow(row)).toEqual({ ok: true, errors: [] })
      expect(row).toMatchObject({
        id: `session-usage:grok:${GROK_SID}`, date: '2026-11-17', model: 'grok-4.5', source: { kind: 'usage-grok' },
        facts: {
          runtime: 'grok', status: 'reported', costUsd: 2.17345, costSource: 'reported', reportDay: '2026-11-17',
          runs: [{ skill: 'grok-review-bot', runDir: '20261117-afternoon' }],
          tokens: { input: 231306, output: 41877, cacheRead: 1611904, cacheCreation: 0 },
        },
      })
      expect(JSON.stringify(row)).not.toContain('PLANTED-PROMPT-TEXT')
      expect(out.notes).toMatchObject({ grokReceipts: 1, fromReceipt: 1, unknownSessionReceipts: [] })
      expect(out.receipts[0]).toMatchObject({ status: 'ok', itemsRead: 1 })
    })

    it('an error receipt is a not-covered row (NO_USAGE), never zero', async () => {
      receipt('20261117-reporteditor/usage/fix-g2.error.txt', 'Error: No usage recorded')
      const [row] = (await read()).rows
      expect(row).toMatchObject({ id: 'session-usage:grok:g2', facts: { status: 'not-covered', costSkipReason: 'NO_USAGE', costUsd: null, tokens: null, runs: [{ skill: 'grok-fix-bot', runDir: '20261117-reporteditor' }] } })
    })

    it('a <bot>-unknown.json receipt (GROK_SESSION_ID unset) gives no row and is listed in notes', async () => {
      receipt('20261117-afternoon/usage/test-unknown.json', '{"error":"GROK_SESSION_ID unset"}')
      const out = await read()
      expect(out.rows).toEqual([])
      expect(out.notes.unknownSessionReceipts).toEqual(['20261117-afternoon'])
    })

    it('a receipt removed from qa-runs keeps its cached reading', async () => {
      receipt(`20261117-afternoon/usage/review-${GROK_SID}.json`, GROK_RECEIPT)
      put(`qa-test-plan/BCIN-2/receipts/session-grok-${GROK_SID}.json`, stamp('qa-test-plan', 'grok', GROK_SID))
      const first = await read()
      rmSync(join(qaRuns, '20261117-afternoon'), { recursive: true })
      const second = await read()
      expect(second.rows[0].facts).toMatchObject({ status: 'reported', costUsd: 2.17345 })
      expect(second.notes).toMatchObject({ fromCache: 1, fromReceipt: 0 })
      expect(first.rows[0].facts.runs).toEqual([{ skill: 'grok-review-bot', runDir: '20261117-afternoon' }, { skill: 'qa-test-plan', runDir: 'qa-test-plan/BCIN-2' }])
    })

    it('an unreadable receipt is quarantined and makes the receipt partial', async () => {
      receipt('20261117-afternoon/usage/review-g9.json', 'x'.repeat(6 * 1024 * 1024))
      const out = await read()
      expect(out.rows).toEqual([])
      expect(out.quarantine).toEqual([{ ref: '20261117-afternoon/usage/review-g9.json', reason: 'RECEIPT_UNREADABLE', detail: 'CANDIDATE_TOO_LARGE' }])
      expect(out.receipts[0].status).toBe('partial')
    })

    it('without a qa-runs root nothing is walked', async () => {
      const out = await readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: codexRoot, cacheDir, readAt: READ_AT })
      expect(out.rows).toEqual([])
      expect(out.notes).toMatchObject({ grokReceipts: 0 })
    })
  })
})
