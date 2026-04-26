import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCanonicalRunUsage } from '../runUsageReader.mjs'

describe('runUsageReader.readCanonicalRunUsage', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rur-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('returns null when run_usage.json is missing', async () => {
    const result = await readCanonicalRunUsage(join(runDir, 'run_usage.json'))
    expect(result).toBeNull()
  })

  it('passes through canonical shape with explicit source', async () => {
    const canonical = {
      requested: true,
      captured_keys: ['stage_a'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: { input_tokens: 10, output_tokens: 20, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 30, tool_uses: 5, duration_ms: 100, total_tokens_scope: 'subagent_aggregate' },
      source: 'subagent_aggregate',
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(canonical))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('subagent_aggregate')
    expect(result.totals.total_tokens).toBe(30)
    expect(result.captured_keys).toEqual(['stage_a'])
  })

  it('migrates legacy top-level shape and marks source legacy_top_level', async () => {
    const legacy = {
      input_tokens: 100,
      output_tokens: 200,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 300,
      tool_uses: 10,
      duration_ms: 500,
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(legacy))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('legacy_top_level')
    expect(result.totals.input_tokens).toBe(100)
    expect(result.totals.total_tokens).toBe(300)
  })

  it('canonical with no source falls back to source: run_usage.json', async () => {
    const canonical = {
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
    }
    const path = join(runDir, 'run_usage.json')
    writeFileSync(path, JSON.stringify(canonical))
    const result = await readCanonicalRunUsage(path)
    expect(result.source).toBe('run_usage.json')
  })
})
