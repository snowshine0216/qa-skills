import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cacheFile, hasReader, loadReading, readClaudeSession, readSession, saveReading } from '../../../lib/readers/usage/cache.mjs'

const SID = 'bbbb-2222'
const reading = (status, over = {}) => ({
  runtime: 'claude', sessionId: SID, status, costUsd: status === 'reported' ? 1 : null,
  costSkipReason: { reported: null, 'tokens-only': 'UNKNOWN_MODEL_COST', 'not-covered': 'NO_USAGE' }[status], readAt: 'T1', ...over,
})

describe('cache files', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'usage-cache-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('names the file <runtime>-<session-id>.json', () => {
    expect(cacheFile(dir, 'claude', SID)).toBe(join(dir, `claude-${SID}.json`))
  })

  it('throws on an unsafe runtime or session id', () => {
    expect(() => cacheFile(dir, 'claude', '../x')).toThrow()
    expect(() => cacheFile(dir, 'cl/aude', SID)).toThrow()
  })

  it('round-trips a reading, creating the directory and leaving no temp file', () => {
    const nested = join(dir, 'cache', 'usage')
    const full = { ...reading('reported'), costSource: 'reported', tokens: null, models: [], primaryModel: null, records: 1, skipped: 0, warnings: [], activeMs: 720000, timeSkipReason: null }
    saveReading(nested, full)
    expect(loadReading(nested, 'claude', SID)).toEqual(full)
    expect(readdirSync(nested)).toEqual([`claude-${SID}.json`])
  })

  it('loads only the allowlisted reading fields, filling a missing warnings list', () => {
    const { warnings: _w, ...stored } = { ...reading('reported'), tokens: null, models: [], primaryModel: null, records: 1, skipped: 0, costSource: 'reported' }
    writeFileSync(cacheFile(dir, 'claude', SID), JSON.stringify({ ...stored, prompt: 'secret text', cwd: '/Users/someone' }))
    expect(loadReading(dir, 'claude', SID)).toEqual({ ...stored, warnings: [], activeMs: null, timeSkipReason: 'TIME_NOT_CACHED' })
  })

  it('keeps the partial-report flag of a resumed session (cost-state covers its last process only)', () => {
    const partial = { reportedPartial: true, reportedFrom: '2026-11-21T05:20:31.000Z', firstUsageAt: '2026-11-21T02:16:00.000Z' }
    const stored = { ...reading('reported'), tokens: null, models: [], primaryModel: null, records: 1, skipped: 0, costSource: 'reported', warnings: [], activeMs: 1, timeSkipReason: null, ...partial }
    writeFileSync(cacheFile(dir, 'claude', SID), JSON.stringify(stored))
    expect(loadReading(dir, 'claude', SID)).toEqual(stored)
  })

  it('round-trips a priced reading with its rate date and the partial report it replaced', () => {
    const partial = { reportedPartial: true, reportedFrom: '2026-11-21T05:20:31.000Z', firstUsageAt: '2026-11-21T02:16:00.000Z' }
    const priced = {
      ...reading('priced'), costUsd: 35.35, costSource: 'priced', costSkipReason: null, tokens: { input: 1, output: 2, cacheRead: 3, cacheCreation: 4 }, models: [], primaryModel: null,
      records: 1, skipped: 0, warnings: [], activeMs: 1, timeSkipReason: null, ...partial, rateAsOf: '2026-11-22', reportedPartialUsd: 7.96,
    }
    saveReading(dir, priced)
    expect(loadReading(dir, 'claude', SID)).toEqual(priced)
  })

  it.each([
    ['free text as a rate date', { status: 'priced', costSource: 'priced', rateAsOf: 'my notes' }],
    ['a non-number partial report USD', { status: 'priced', costSource: 'priced', rateAsOf: '2026-11-22', reportedPartialUsd: '7' }],
    ['a priced cost source on a reported reading', { costSource: 'priced' }],
    ['free text as a partial-report time', { reportedPartial: true, reportedFrom: 'my notes', firstUsageAt: '2026-11-21T02:16:00.000Z' }],
    ['another session id', { sessionId: 'other' }],
    ['another runtime', { runtime: 'codex' }],
    ['an unknown status', { status: 'great' }],
    ['text in a token field', { tokens: { input: 'secret', output: 1, cacheRead: 1, cacheCreation: 1 } }],
    ['free text as a model id', { primaryModel: 'a secret note' }],
    ['free text as a skip reason', { costSkipReason: 'see my notes' }],
    ['a non-number cost', { costUsd: '4' }],
  ])('drops a cached reading with %s', (_, over) => {
    writeFileSync(cacheFile(dir, 'claude', SID), JSON.stringify({ ...reading('reported'), tokens: null, models: [], primaryModel: null, records: 1, skipped: 0, costSource: 'reported', warnings: [], ...over }))
    expect(loadReading(dir, 'claude', SID)).toBe(null)
  })

  it('removes its temp file when the write fails', () => {
    mkdirSync(join(cacheFile(dir, 'claude', SID), 'blocker'), { recursive: true })
    expect(() => saveReading(dir, reading('reported'))).toThrow()
    expect(readdirSync(dir)).toEqual([`claude-${SID}.json`])
  })

  it('loads null for a missing file, bad JSON or an unsafe id', () => {
    expect(loadReading(dir, 'claude', SID)).toBe(null)
    writeFileSync(cacheFile(dir, 'claude', SID), '{not json')
    expect(loadReading(dir, 'claude', SID)).toBe(null)
    expect(loadReading(dir, 'claude', '../x')).toBe(null)
  })
})

describe('readClaudeSession', () => {
  let root
  let projectsRoot
  let cacheDir
  const cost = (total, extra = '') => `{"type":"cost-state","sessionId":"${SID}","totalCostUSD":${total},` +
    `"modelUsage":{"claude-opus-5-5":{"inputTokens":1,"outputTokens":2,"cacheReadInputTokens":3,"cacheCreationInputTokens":4,"costUSD":${total}}}${extra}}`
  const writeLog = (lines) => {
    mkdirSync(join(projectsRoot, '-Users-a-proj'), { recursive: true })
    const path = join(projectsRoot, '-Users-a-proj', `${SID}.jsonl`)
    writeFileSync(path, lines.join('\n'))
    return path
  }
  const run = (readAt) => readClaudeSession({ projectsRoot, cacheDir, sessionId: SID, readAt })

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'usage-session-'))
    projectsRoot = join(root, 'projects')
    cacheDir = join(root, 'cache', 'usage')
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('reads the log and saves the reading to the cache', async () => {
    writeLog(['{"type":"user"}', cost(4.5)])
    const out = await run('T1')
    expect(out.from).toBe('log')
    expect(out.reading).toMatchObject({ status: 'reported', costUsd: 4.5, readAt: 'T1' })
    expect(JSON.parse(readFileSync(cacheFile(cacheDir, 'claude', SID), 'utf8'))).toEqual(out.reading)
  })

  it('falls back to the cache after the log is deleted', async () => {
    const path = writeLog([cost(4.5)])
    await run('T1')
    rmSync(path)
    const out = await run('T2')
    expect(out).toMatchObject({ from: 'cache', reading: { status: 'reported', costUsd: 4.5, readAt: 'T1' } })
  })

  it('does not let a worse fresh reading replace the cache', async () => {
    writeLog([cost(4.5)])
    await run('T1')
    writeLog(['{"type":"user"}', cost(0)])
    const out = await run('T2')
    expect(out).toMatchObject({ from: 'cache', reading: { status: 'reported', costUsd: 4.5, readAt: 'T1' } })
    expect(loadReading(cacheDir, 'claude', SID)).toMatchObject({ readAt: 'T1' })
  })

  it('replaces the cache with a newer reading of the same rank', async () => {
    writeLog([cost(4.5)])
    await run('T1')
    writeLog([cost(4.5), cost(6)])
    const out = await run('T2')
    expect(out).toMatchObject({ from: 'log', reading: { costUsd: 6, readAt: 'T2' } })
    expect(loadReading(cacheDir, 'claude', SID)).toMatchObject({ costUsd: 6 })
  })

  it('does not rewrite the cache when the fresh reading equals it apart from readAt', async () => {
    writeLog([cost(4.5)])
    await run('T1')
    const out = await run('T2')
    expect(out).toMatchObject({ from: 'log', reading: { costUsd: 4.5 } })
    expect(loadReading(cacheDir, 'claude', SID)).toMatchObject({ readAt: 'T1' })
  })

  it('marks a log rewritten to a lower cost COST_NOT_MONOTONIC and keeps that verdict', async () => {
    writeLog([cost(4.5)])
    await run('T1')
    writeLog([cost(2)])
    expect(await run('T2')).toMatchObject({ from: 'log', reading: { status: 'not-covered', costSkipReason: 'COST_NOT_MONOTONIC', costUsd: null, tokens: null } })
    writeLog([cost(9)])
    expect(await run('T3')).toMatchObject({ from: 'cache', reading: { costSkipReason: 'COST_NOT_MONOTONIC' } })
  })

  it('a symlinked transcript reads not-covered TRANSCRIPT_SYMLINK; a cached reading outranks it', async () => {
    mkdirSync(join(projectsRoot, '-Users-a-proj'), { recursive: true })
    writeFileSync(join(root, 'real.jsonl'), cost(4.5))
    symlinkSync(join(root, 'real.jsonl'), join(projectsRoot, '-Users-a-proj', `${SID}.jsonl`))
    expect(await run('T1')).toMatchObject({ from: 'log', reading: { status: 'not-covered', costUsd: null, costSkipReason: 'TRANSCRIPT_SYMLINK', timeSkipReason: 'TRANSCRIPT_SYMLINK' } })
    saveReading(cacheDir, { ...reading('reported'), costUsd: 2, costSource: 'reported', tokens: null, models: [], primaryModel: null, records: 1, skipped: 0, warnings: [], activeMs: 1, timeSkipReason: null })
    expect(await run('T2')).toMatchObject({ from: 'cache', reading: { status: 'reported', costUsd: 2 } })
  })

  it('re-reads a COST_NOT_MONOTONIC cached before the later-process rule: a drop at a later process start is a partial report', async () => {
    const verdict = { runtime: 'claude', sessionId: SID, status: 'not-covered', costUsd: null, costSource: null, costSkipReason: 'COST_NOT_MONOTONIC', tokens: null, models: [], primaryModel: null, records: 2, skipped: 0, warnings: [], activeMs: null, timeSkipReason: 'COST_NOT_MONOTONIC', readAt: 'T0' }
    saveReading(cacheDir, verdict)
    writeLog([cost(5, ',"startTime":"2026-11-21T02:16:00.000Z"'), cost(1, ',"startTime":"2026-11-21T05:20:00.000Z"')])
    const out = await run('T1')
    expect(out).toMatchObject({ from: 'log', reading: { status: 'reported', costUsd: 1, reportedPartial: true, reportedFrom: '2026-11-21T05:20:00.000Z' } })
    expect(loadReading(cacheDir, 'claude', SID)).toMatchObject({ status: 'reported', reportedPartial: true })
  })

  it('returns none when there is neither a log nor a cache, and writes nothing', async () => {
    expect(await run('T1')).toEqual({ reading: null, from: 'none' })
    expect(existsSync(cacheDir)).toBe(false)
  })
})

describe('readSession (per runtime)', () => {
  const CID = '01a1d8ef-aeb8-7a71-b42d-586c389ce75d'
  let root
  let roots
  let cacheDir
  const tokenCount = (total) => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: {
    input_tokens: total - 2, cached_input_tokens: 3, cache_write_input_tokens: 0, output_tokens: 2, reasoning_output_tokens: 1, total_tokens: total,
  } } } })
  const writeRollout = (lines) => {
    const dir = join(roots.codex, '2026', '11', '15')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, `rollout-2026-11-15T09-00-00-${CID}.jsonl`)
    writeFileSync(path, lines.join('\n'))
    return path
  }
  const run = (readAt, runtime = 'codex', sessionId = CID) => readSession({ runtime, roots, cacheDir, sessionId, readAt })

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'usage-runtime-'))
    roots = { claude: join(root, 'projects'), codex: join(root, 'sessions') }
    cacheDir = join(root, 'cache', 'usage')
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('knows which runtimes have a reader', () => {
    expect(['claude', 'codex', 'grok', 'unknown'].map(hasReader)).toEqual([true, true, false, false])
  })

  it('reads a codex rollout and caches it as codex-<id>.json', async () => {
    writeRollout(['{"type":"turn_context","payload":{"model":"gpt-6-luna"}}', '{"type":"response_item"}', tokenCount(10)])
    const out = await run('T1')
    expect(out).toMatchObject({ from: 'log', reading: { runtime: 'codex', status: 'tokens-only', primaryModel: 'gpt-6-luna', tokens: { input: 5, cacheRead: 3, output: 2 } } })
    expect(loadReading(cacheDir, 'codex', CID)).toEqual(out.reading)
  })

  it('keeps the codex reading after the rollout is deleted', async () => {
    const path = writeRollout([tokenCount(10)])
    await run('T1')
    rmSync(path)
    expect(await run('T2')).toMatchObject({ from: 'cache', reading: { status: 'tokens-only', readAt: 'T1' } })
  })

  it('lets a fresh TOKENS_NOT_MONOTONIC replace a cached tokens-only reading', async () => {
    writeRollout([tokenCount(10)])
    await run('T1')
    writeRollout([tokenCount(10), tokenCount(4)])
    expect(await run('T2')).toMatchObject({ from: 'log', reading: { status: 'not-covered', costSkipReason: 'TOKENS_NOT_MONOTONIC' } })
  })

  it('dispatches claude to the claude reader', async () => {
    mkdirSync(join(roots.claude, '-p'), { recursive: true })
    writeFileSync(join(roots.claude, '-p', `${SID}.jsonl`), '{"type":"cost-state","totalCostUSD":2,"modelUsage":{}}')
    expect(await run('T1', 'claude', SID)).toMatchObject({ from: 'log', reading: { runtime: 'claude', status: 'reported', costUsd: 2 } })
  })

  it('returns none for a runtime without a reader, and writes nothing', async () => {
    expect(await run('T1', 'grok', 'g1')).toEqual({ reading: null, from: 'none' })
    expect(existsSync(cacheDir)).toBe(false)
  })
})
