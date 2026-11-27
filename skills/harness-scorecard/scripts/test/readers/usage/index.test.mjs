import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readUsage } from '../../../lib/readers/usage/index.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
// T37 adopted every stamp skill, so collect reads no stamp's log. These tests keep exercising the log readers
// with the list from before T37 (an explicit readUsage input) until T41 deletes them.
const PRE_T37_ADOPTED = Object.freeze(['automation-review', 'defect-verify'])
const stamp = (skill, runtime, sessionId, startedAt = '2026-11-15T01:00:00.000Z') =>
  ({ schema: 1, skill, runtime, sessionId, startedAt, endedAt: null })
const costLine = (cost, model = 'claude-opus-5-5') => JSON.stringify({
  type: 'cost-state', totalCostUSD: cost,
  modelUsage: { [model]: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheCreationInputTokens: 40, costUSD: cost } },
})

describe('readUsage (real temp roots)', () => {
  let tmp, outputRoot, projects, codexRoot, cacheDir
  const put = (rel, value) => {
    mkdirSync(join(outputRoot, rel, '..'), { recursive: true })
    writeFileSync(join(outputRoot, rel), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const log = (sessionId, lines) => {
    mkdirSync(join(projects, '-proj'), { recursive: true })
    writeFileSync(join(projects, '-proj', `${sessionId}.jsonl`), `${lines.join('\n')}\n`)
  }
  const read = (adoptedSkills = PRE_T37_ADOPTED) => readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: codexRoot, cacheDir, readAt: READ_AT, adoptedSkills })

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-usage-'))
    outputRoot = join(tmp, 'output')
    projects = join(tmp, 'projects')
    codexRoot = join(tmp, 'sessions')
    cacheDir = join(tmp, 'cache')
    mkdirSync(outputRoot)
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('one row per session: claude from its log, codex with no rollout as NO_LOG, unknown runtime only in notes', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', stamp('qa-wdio-fix-jobs', 'claude', 's1'))
    put('qa-wdio-author/BCIN-1/runs/r1/receipts/session-claude-s1.json', stamp('qa-wdio-author', 'claude', 's1'))
    put('qa-test-plan/BCIN-2/receipts/session-codex-c1.json', stamp('qa-test-plan', 'codex', 'c1'))
    put('qa-test-run/BCIN-3/runs/r2/receipts/session-unknown-unknown.json', stamp('qa-test-run', 'unknown', null))
    log('s1', ['{"type":"user","message":"hello"}', costLine(2.5)])
    const out = await read()
    // A qa-wdio-fix-jobs session also gets its run-cost row (SPEC-verify-areview-cost §4.8), and so
    // does a qa-test-plan session (SPEC-plan-stage-trace §4).
    expect(out.rows.map((r) => r.id)).toEqual(['session-usage:claude:s1', 'session-usage:codex:c1', 'run-cost:claude:s1:qa-wdio-fix-jobs/A', 'run-cost:codex:c1:qa-test-plan/BCIN-2'])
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

  it('stamps of adopted skills (automation-review stages, defect-verify, rtt-verify) are not priced: no session or run-cost row, no log read (SPEC D6)', async () => {
    put('defect-verify/BCIN-1/r1/receipts/session-claude-v1.json', stamp('defect-verify', 'claude', 'v1'))
    put('defect-verify/BCIN-2/r1/receipts/session-claude-v2.json', stamp('rtt-verify', 'claude', 'v2'))
    put('automation-review/grid/2026-11-26/receipts/session-claude-a1.json', stamp('automation-review', 'claude', 'a1'))
    put('automation-review/grid/2026-11-26/receipts/session-claude-a2.json', stamp('automation-review-hand', 'claude', 'a2'))
    put('automation-review/grid/2026-11-26/handoff/fix/tc-1/receipts/session-claude-a3.json', stamp('automation-review-fix', 'claude', 'a3'))
    put('automation-review/grid/2026-11-26/handoff/fix/tc-1/receipts/session-claude-a4.json', stamp('qa-wdio-fix-jobs', 'claude', 'a4'))
    put('qa-test-plan/BCIN-9/receipts/session-claude-p1.json', stamp('qa-test-plan', 'claude', 'p1'))
    ;['v1', 'v2', 'a1', 'a2', 'a3', 'a4', 'p1'].forEach((sid) => log(sid, [costLine(1)]))
    const out = await read()
    expect(out.rows.map((r) => r.id)).toEqual(['session-usage:claude:p1', 'run-cost:claude:p1:qa-test-plan/BCIN-9'])
    expect(out.receipts[0]).toMatchObject({ status: 'ok', itemsRead: 1 })
    expect(out.notes).toMatchObject({ stamps: 1, sessions: 1, adoptedSkipped: 6 })
  })

  it('with the pre-T37 list a direct qa-wdio-fix-jobs run is not adopted: it still gets its rows', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-d1.json', stamp('qa-wdio-fix-jobs', 'claude', 'd1'))
    log('d1', [costLine(1)])
    expect((await read()).rows.map((r) => r.id)).toEqual(['session-usage:claude:d1', 'run-cost:claude:d1:qa-wdio-fix-jobs/A'])
  })

  it('by default (T37) every stamp skill is adopted: no session or run-cost row, no log read; the receipt reads 0 stamps', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-d1.json', stamp('qa-wdio-fix-jobs', 'claude', 'd1'))
    put('qa-wdio-author/BCIN-1/runs/r1/receipts/session-claude-w1.json', stamp('qa-wdio-author', 'claude', 'w1'))
    put('qa-test-plan/BCIN-2/receipts/session-claude-p1.json', stamp('qa-test-plan', 'claude', 'p1'))
    put('qa-test-run/BCIN-3/runs/r2/receipts/session-claude-r1.json', stamp('qa-test-run', 'claude', 'r1'))
    put('defect-verify/BCIN-4/r1/receipts/session-claude-v1.json', stamp('defect-verify', 'claude', 'v1'))
    ;['d1', 'w1', 'p1', 'r1', 'v1'].forEach((sid) => log(sid, [costLine(1)]))
    const out = await readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: codexRoot, cacheDir, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts[0]).toMatchObject({ status: 'ok', itemsRead: 0 })
    expect(out.notes).toMatchObject({ stamps: 0, sessions: 0, adoptedSkipped: 5, fromLog: 0 })
  })

  it('a bad stamp makes the receipt partial', async () => {
    put('qa-wdio-fix-jobs/A/receipts/session-claude-s1.json', '{')
    const out = await read()
    expect(out.rows).toEqual([])
    expect(out.quarantine).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ status: 'partial', itemsRead: 0, quarantined: out.quarantine })
  })

  it('the retired Grok bots\' usage receipts are never read, even with a qa-runs root passed (SPEC-verify-areview-cost §4.2)', async () => {
    const qaRuns = join(tmp, 'qa-runs')
    mkdirSync(join(qaRuns, '20261117-afternoon', 'usage'), { recursive: true })
    writeFileSync(join(qaRuns, '20261117-afternoon', 'usage', 'review-g1.json'), JSON.stringify({ session: { primaryModelId: 'grok-4.5', inputTokens: 1, cachedReadTokens: 0, outputTokens: 1, cacheCreationTokens: 0, costUsdTicks: 1e10 } }))
    const out = await readUsage({ outputRoot, claudeProjectsRoot: projects, codexSessionsRoot: codexRoot, cacheDir, qaRunsRoot: qaRuns, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.notes).not.toHaveProperty('grokReceipts')
  })
})
