// lib/strategy-test/tests/usageCapture.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  USAGE_INSTRUCTION,
  parseUsageFromText,
  seedRunUsageFile,
  appendUsageObservation,
  recomputeCanonical,
  recordUsageAttempt,
} from '../usageCapture.mjs'

describe('parseUsageFromText', () => {
  it('returns valid with totals when block is well-formed', () => {
    const text = 'chatter\n<usage>\ntotal_tokens: 1234\ntool_uses: 4\nduration_ms: 12055\n</usage>\nmore'
    expect(parseUsageFromText(text)).toEqual({
      parse_status: 'valid',
      totals: { total_tokens: 1234, tool_uses: 4, duration_ms: 12055 },
    })
  })

  it('returns missing when no block present', () => {
    expect(parseUsageFromText('no block here')).toEqual({ parse_status: 'missing' })
  })

  it('returns malformed when block opens but content invalid', () => {
    const text = '<usage>\ntotal_tokens: not_a_number\n</usage>'
    expect(parseUsageFromText(text)).toEqual({ parse_status: 'malformed' })
  })
})

describe('seedRunUsageFile + recomputeCanonical + recordUsageAttempt', () => {
  let runDir
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-usage-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  const readUsage = async () => JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))

  it('seed file has the spec shape', async () => {
    await seedRunUsageFile(runDir)
    const seed = await readUsage()
    expect(seed).toMatchObject({
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported',
      },
    })
  })

  it('records a valid usage attempt and updates canonical totals', async () => {
    await seedRunUsageFile(runDir)
    const result = await recordUsageAttempt({
      runDir,
      usageKey: 'main',
      rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 2\nduration_ms: 500\n</usage>',
      now: () => '2026-04-23T10:00:00Z',
    })
    expect(result).toMatchObject({ usage_key: 'main', captured: true, source: 'usage_block' })
    expect(result.parse_status).toBeUndefined()
    const canon = await readUsage()
    expect(canon.coverage_status).toBe('complete')
    expect(canon.totals.total_tokens).toBe(100)
    expect(canon.totals.total_tokens_scope).toBe('exact_all_keys')
    expect(canon.breakdown_status).toBe('total_only')
  })

  it('records a malformed attempt without disturbing prior valid totals', async () => {
    await seedRunUsageFile(runDir)
    await recordUsageAttempt({ runDir, usageKey: 'main', rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 2\nduration_ms: 500\n</usage>', now: () => 't1' })
    const second = await recordUsageAttempt({ runDir, usageKey: 'main', rawText: '<usage>\ntotal_tokens: nope\n</usage>', now: () => 't2' })
    expect(second.captured).toBe(false)
    expect(second.parse_status).toBe('malformed')
    const canon = await readUsage()
    expect(canon.totals.total_tokens).toBe(100)
    expect(canon.captured_keys).toEqual(['main'])
  })

  it('computes partial coverage when one key missing and another captured', async () => {
    await seedRunUsageFile(runDir)
    await recordUsageAttempt({ runDir, usageKey: 'a', rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 0\nduration_ms: 0\n</usage>', now: () => 't' })
    await recordUsageAttempt({ runDir, usageKey: 'b', rawText: 'no usage block', now: () => 't' })
    const canon = await readUsage()
    expect(canon.coverage_status).toBe('partial')
    expect(canon.captured_keys).toEqual(['a'])
    expect(canon.missing_keys).toEqual(['b'])
    expect(canon.totals.total_tokens_scope).toBe('captured_keys_only')
  })

  it('skips malformed JSONL lines in observation log when recomputing', async () => {
    await seedRunUsageFile(runDir)
    const log = join(runDir, 'usage_observations.jsonl')
    await writeFile(log, '{not valid json\n{"usage_key":"a","recorded_at":"t","captured":true,"parse_status":"valid","total_tokens":50,"tool_uses":1,"duration_ms":0}\n', 'utf8')
    await recomputeCanonical(runDir)
    const canon = await readUsage()
    expect(canon.totals.total_tokens).toBe(50)
    expect(canon.captured_keys).toEqual(['a'])
  })

  it('exposes USAGE_INSTRUCTION with the expected shape', () => {
    expect(USAGE_INSTRUCTION).toContain('<usage>')
    expect(USAGE_INSTRUCTION).toContain('total_tokens:')
    expect(USAGE_INSTRUCTION).toContain('tool_uses:')
    expect(USAGE_INSTRUCTION).toContain('duration_ms:')
    expect(USAGE_INSTRUCTION).toContain('</usage>')
  })
})
