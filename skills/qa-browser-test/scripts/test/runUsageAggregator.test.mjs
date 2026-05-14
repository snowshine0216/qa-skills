import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage } from '../lib/runUsageAggregator.mjs'

const usageBlock = (total, tools, dur) =>
  `Output...\n\n## Usage\n<usage>\ntotal_tokens: ${total}\ntool_uses: ${tools}\nduration_ms: ${dur}\n</usage>\n`

function writeManifest(runDir, name, requests) {
  writeFileSync(join(runDir, `spawn_manifest_${name}.json`), JSON.stringify({ requests }))
}

describe('runUsageAggregator', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums totals from all subagent output files referenced by spawn manifests', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), usageBlock(200, 3, 2000))
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(300)
    expect(result.canonical.totals.tool_uses).toBe(8)
    expect(result.canonical.totals.duration_ms).toBe(3000)
    expect(result.canonical.source).toBe('subagent_aggregate')
    expect(result.canonical.captured_keys.sort()).toEqual(['agent-a', 'agent-b'])
    expect(result.canonical.missing_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('complete')
  })

  it('marks output files without a usage block as missing_keys, partial coverage', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), 'no usage block here\n')
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toEqual(['agent-a'])
    expect(result.canonical.missing_keys).toEqual(['agent-b'])
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.totals.total_tokens).toBe(100)
  })

  it('returns zero totals + not_reported when no spawn manifests exist', async () => {
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(0)
    expect(result.canonical.captured_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('not_reported')
    expect(result.canonical.source).toBe('subagent_aggregate')
  })

})

describe('runUsageAggregator — JSON sidecar source (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-json-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums totals from objects/*/usage.json sidecars', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    mkdirSync(join(runDir, 'objects/B'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 100, output_tokens: 50, tool_uses: 5, duration_ms: 1000 }))
    writeFileSync(join(runDir, 'objects/B/usage.json'),
      JSON.stringify({ input_tokens: 200, output_tokens: 100, tool_uses: 3, duration_ms: 2000 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(450)
    expect(result.canonical.totals.tool_uses).toBe(8)
    expect(result.canonical.totals.duration_ms).toBe(3000)
    expect(result.canonical.captured_keys.sort()).toEqual(['object:A', 'object:B'])
  })

  it('sums totals from scenarios/*/usage.json sidecars', async () => {
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/scenario-01/usage.json'),
      JSON.stringify({ input_tokens: 30, output_tokens: 20, tool_uses: 2, duration_ms: 500 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(50)
    expect(result.canonical.captured_keys).toContain('scenario:scenario-01')
  })

  it('marks expected unit with no usage.json as missing_keys, partial coverage', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 100, output_tokens: 0, tool_uses: 1, duration_ms: 100 }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A', status: 'created' }, { name: 'B', status: 'created' }],
      standalone_files: [],
    }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.missing_keys).toContain('object:B')
  })

  it('combines JSON sidecar with markdown source from spawn manifests', async () => {
    writeFileSync(join(runDir, 'planner_out.md'),
      `## Usage\n<usage>\ntotal_tokens: 80\ntool_uses: 4\nduration_ms: 800\n</usage>\n`)
    writeFileSync(join(runDir, 'spawn_manifest_test_plan.json'),
      JSON.stringify({ requests: [{ openclaw: { args: { output_file: join(runDir, 'planner_out.md'), label: 'planner' } } }] }))
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 10, output_tokens: 0, tool_uses: 1, duration_ms: 100 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(90)
    expect(result.canonical.totals.tool_uses).toBe(5)
  })

  it('also scans test-data/*.usage.json sidecars (standalone files)', async () => {
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data/data.csv.usage.json'),
      JSON.stringify({ input_tokens: 0, output_tokens: 0, tool_uses: 2, duration_ms: 200 }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tool_uses).toBe(2)
    expect(result.canonical.captured_keys).toContain('standalone:data.csv')
  })
})

describe('runUsageAggregator — estimator-aware totals', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-est-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums input_tokens + output_tokens + usd_estimate across estimated sidecars', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    mkdirSync(join(runDir, 'objects/B'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'), JSON.stringify({
      input_tokens: 100, output_tokens: 50, cache_read_tokens: 0, cache_creation_tokens: 0,
      tool_uses: 4, duration_ms: 1000, usd_estimate: 0.0025, tokens_source: 'estimated_chars_div_4',
    }))
    writeFileSync(join(runDir, 'objects/B/usage.json'), JSON.stringify({
      input_tokens: 200, output_tokens: 100, cache_read_tokens: 0, cache_creation_tokens: 0,
      tool_uses: 6, duration_ms: 2000, usd_estimate: 0.005, tokens_source: 'estimated_chars_div_4',
    }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.input_tokens).toBe(300)
    expect(result.canonical.totals.output_tokens).toBe(150)
    expect(result.canonical.totals.usd_estimate).toBeCloseTo(0.0075, 6)
    expect(result.canonical.totals.tokens_source).toBe('estimated')
    expect(result.canonical.breakdown_status).toBe('estimated_total_and_io')
  })

  it('labels tokens_source: "not_reported" when every sidecar is estimator_skipped', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'), JSON.stringify({
      input_tokens: 0, output_tokens: 0, tool_uses: 0, duration_ms: 0,
      tokens_source: 'estimator_skipped', skip_reason: 'prompt_not_found',
    }))
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tokens_source).toBe('not_reported')
    expect(result.canonical.breakdown_status).toBe('total_only')
  })
})
