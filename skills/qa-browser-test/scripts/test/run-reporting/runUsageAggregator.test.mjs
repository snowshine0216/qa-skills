import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, existsSync, readFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage, planUsageBackfill, backfillMissingUsageSidecars, runLevelTokensSource } from '../../lib/run-reporting/runUsageAggregator.mjs'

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

  // Since #474 an output file that EXISTS but carries no usage block is backfilled from its
  // own text rather than dropped, so it lands in captured_keys with an estimate. The
  // missing/partial path is now reserved for a request whose output cannot be read at all —
  // which is the only case where there is genuinely no number to be had.
  it('marks an UNREADABLE output file as missing_keys, partial coverage', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'never_written.md'), label: 'agent-c' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toEqual(['agent-a'])
    expect(result.canonical.missing_keys).toEqual(['agent-c'])
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.totals.total_tokens).toBe(100)
  })

  it('backfills an output file that exists but carries no usage block, and says it is an estimate', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), 'no usage block here\n')
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys.sort()).toEqual(['agent-a', 'agent-b'])
    expect(result.canonical.missing_keys).toEqual([])
    // agent-b's tokens are now IN the total (that is #474), and the run-level label refuses
    // to present the mixture as if every number were agent-reported.
    expect(result.canonical.totals.total_tokens).toBeGreaterThan(100)
    expect(result.canonical.totals.tokens_source).toBe('mixed')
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

  it('counts a completed strategy-test unit sidecar once and excludes its top-level spawn request', async () => {
    const unitDir = join(runDir, 'scenarios/scenario-01')
    mkdirSync(unitDir, { recursive: true })
    writeFileSync(join(unitDir, 'result.json'), JSON.stringify({ scenario_id: 'scenario-01', status: 'pass' }))
    writeFileSync(join(unitDir, 'usage.json'), JSON.stringify({
      input_tokens: 30, output_tokens: 20, tool_uses: 2, duration_ms: 500,
      tokens_source: 'estimated_chars_div_4', timing_source: 'orchestrator_envelope',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 'scenario-01' }] }))
    writeManifest(runDir, 'exec_batch', [{
      openclaw: {
        agentName: 'qa-scenario-executor',
        args: { label: 'execute-scenario-01', output_file: join(unitDir, 'result.json') },
        env: { QA_BROWSER_UNIT_ID: 'scenario-01' },
      },
    }])

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.captured_keys.filter((key) => key === 'scenario:scenario-01')).toHaveLength(1)
    expect(canonical.captured_keys).not.toContain('execute-scenario-01')
    expect(canonical.missing_keys).not.toContain('execute-scenario-01')
    expect(canonical.totals.total_tokens).toBe(50)
    expect(canonical.totals.duration_ms).toBe(500)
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

describe('runUsageAggregator — non-markdown output_file usage sidecar (Phase 4b / B3)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-jsonout-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a JSON output_file NEVER routes to parseAgentUsageBlock, even if its content happens to contain a <usage> tag', async () => {
    // dep-classifier's real contract requires "Write ONLY valid JSON to the output
    // file. No markdown wrapping, no commentary" — a <usage> tag embedded in a JSON
    // string value must never be mistaken for a genuine markdown usage block.
    writeFileSync(join(runDir, 'objects_to_create.json'),
      JSON.stringify({ note: '<usage>\ntotal_tokens: 999999\n</usage>' }))
    writeManifest(runDir, 'dep_classifier', [
      { openclaw: { args: { output_file: join(runDir, 'objects_to_create.json'), label: 'dep-classifier' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    // The invariant under test: the embedded tag is NEVER read as a usage block.
    expect(result.canonical.totals.total_tokens).not.toBe(999999)
    // Since #474 the call is captured from a backfilled estimate rather than dropped, so
    // its cost reaches the total — but never at the fabricated 999999.
    expect(result.canonical.captured_keys).toEqual(['dep-classifier'])
    expect(result.canonical.missing_keys).toEqual([])
    expect(result.canonical.totals.tokens_source).toBe('estimated_backfill')
  })

  it('reads a sibling <label>.usage.json sidecar for a JSON output_file instead', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [] }))
    writeFileSync(join(runDir, 'dep-classifier.usage.json'), JSON.stringify({
      input_tokens: 1000, output_tokens: 500, tool_uses: 2, duration_ms: 3000,
    }))
    writeManifest(runDir, 'dep_classifier', [
      { openclaw: { args: { output_file: join(runDir, 'objects_to_create.json'), label: 'dep-classifier' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toEqual(['dep-classifier'])
    expect(result.canonical.missing_keys).toEqual([])
    expect(result.canonical.totals.total_tokens).toBe(1500)
    expect(result.canonical.totals.tool_uses).toBe(2)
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

describe('planUsageBackfill — pure planner', () => {
  it('returns entries for expected keys that have a result but no usage sidecar', () => {
    const plan = planUsageBackfill({
      expectedKeys: ['scenario:s-01', 'scenario:s-02', 'object:MyObj'],
      existingSidecarKeys: new Set(['scenario:s-01']),
      hasResult: key => key === 'scenario:s-02' || key === 'object:MyObj',
    })
    expect(plan.map(e => e.key).sort()).toEqual(['object:MyObj', 'scenario:s-02'])
  })

  it('returns empty array when all expected keys already have sidecars', () => {
    const plan = planUsageBackfill({
      expectedKeys: ['scenario:s-01'],
      existingSidecarKeys: new Set(['scenario:s-01']),
      hasResult: () => true,
    })
    expect(plan).toEqual([])
  })

  it('skips keys with no result on disk (unit never ran)', () => {
    const plan = planUsageBackfill({
      expectedKeys: ['scenario:s-01', 'scenario:s-02'],
      existingSidecarKeys: new Set(),
      hasResult: key => key === 'scenario:s-01',
    })
    expect(plan.map(e => e.key)).toEqual(['scenario:s-01'])
  })

  it('parses kind and unitId correctly for each key type', () => {
    const plan = planUsageBackfill({
      expectedKeys: ['scenario:my-sc', 'object:MyObj', 'standalone:data.csv'],
      existingSidecarKeys: new Set(),
      hasResult: () => true,
    })
    const byKey = Object.fromEntries(plan.map(e => [e.key, e]))
    expect(byKey['scenario:my-sc']).toMatchObject({ kind: 'scenario', unitId: 'my-sc' })
    expect(byKey['object:MyObj']).toMatchObject({ kind: 'object', unitId: 'MyObj' })
    expect(byKey['standalone:data.csv']).toMatchObject({ kind: 'standalone', unitId: 'data.csv' })
  })
})

describe('backfillMissingUsageSidecars — I/O edge', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-backfill-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes usage.json with tokens_source estimated_backfill when result.json exists but usage.json is missing', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({
      status: 'pass', started_at: '2026-01-01T00:00:00.000Z', completed_at: '2026-01-01T00:01:00.000Z',
      summary: 'All checks passed with no issues found during testing.',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [{ id: 's-01' }],
    }))

    await backfillMissingUsageSidecars({ runDir })

    const usagePath = join(runDir, 'scenarios/s-01/usage.json')
    expect(existsSync(usagePath)).toBe(true)
    const usage = JSON.parse(readFileSync(usagePath, 'utf8'))
    expect(usage.tokens_source).toBe('estimated_backfill')
    expect(typeof usage.input_tokens).toBe('number')
    expect(typeof usage.output_tokens).toBe('number')
    expect(typeof usage.usd_estimate).toBe('number')
  })

  it('retains strategy-test timing from the valid meta envelope during per-unit backfill', async () => {
    mkdirSync(join(runDir, 'scenarios/scenario-subscription-list'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/scenario-subscription-list/result.json'), JSON.stringify({
      scenario_id: 'scenario-subscription-list', status: 'blocked',
      started_at: '2026-08-02T12:41:45.000Z',
      completed_at: '2026-08-02T12:28:11.000Z',
      observations: ['subscription fixture was not visible to the lane account'],
    }))
    writeFileSync(join(runDir, 'scenarios/scenario-subscription-list/meta.json'), JSON.stringify({
      scenario_id: 'scenario-subscription-list',
      started_at: '2026-08-02T12:28:11.000Z',
      completed_at: '2026-08-02T12:41:45.000Z',
      timing_source: 'orchestrator_envelope',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [{ id: 'scenario-subscription-list' }],
    }))

    await backfillMissingUsageSidecars({ runDir })

    const usage = JSON.parse(readFileSync(
      join(runDir, 'scenarios/scenario-subscription-list/usage.json'), 'utf8',
    ))
    expect(usage.duration_ms).toBe(814_000)
    expect(usage.timing_source).toBe('orchestrator_envelope')
    expect(usage.tokens_source).toBe('estimated_backfill')
  })

  it('does NOT overwrite an existing usage.json (idempotent)', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass' }))
    const existing = { input_tokens: 999, output_tokens: 111, tokens_source: 'estimated_chars_div_4' }
    writeFileSync(join(runDir, 'scenarios/s-01/usage.json'), JSON.stringify(existing))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))

    await backfillMissingUsageSidecars({ runDir })

    const usage = JSON.parse(readFileSync(join(runDir, 'scenarios/s-01/usage.json'), 'utf8'))
    expect(usage.input_tokens).toBe(999)
    expect(usage.tokens_source).toBe('estimated_chars_div_4')
  })

  it('also backfills object units that have result.json but no usage.json', async () => {
    mkdirSync(join(runDir, 'objects/MyObj'), { recursive: true })
    writeFileSync(join(runDir, 'objects/MyObj/result.json'), JSON.stringify({
      status: 'created', object_name: 'MyObj',
    }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'MyObj' }],
      standalone_files: [],
    }))

    await backfillMissingUsageSidecars({ runDir })

    const usagePath = join(runDir, 'objects/MyObj/usage.json')
    expect(existsSync(usagePath)).toBe(true)
    const usage = JSON.parse(readFileSync(usagePath, 'utf8'))
    expect(usage.tokens_source).toBe('estimated_backfill')
  })

  it('skips a scenario directory that has meta.json but no result.json (unit never ran)', async () => {
    mkdirSync(join(runDir, 'scenarios/s-02'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-02/meta.json'), JSON.stringify({ scenario_id: 's-02' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-02' }] }))

    await backfillMissingUsageSidecars({ runDir })

    expect(existsSync(join(runDir, 'scenarios/s-02/usage.json'))).toBe(false)
  })
})

describe('aggregateRunUsage — backfill integration', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-bfint-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('counts a backfilled scenario in captured_keys after aggregation', async () => {
    // scenario has result.json but no usage.json (re-opened run pattern)
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({
      status: 'pass', summary: 'OK',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))

    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toContain('scenario:s-01')
    expect(result.canonical.missing_keys).not.toContain('scenario:s-01')
    expect(result.canonical.coverage_status).toBe('complete')
  })

  it('does not require a usage sidecar for an inventory-reused object that dispatched no agent', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{
        name: 'Reused dashboard', object_type: 'dashboard', reused_from_inventory: true, created: true, status: 'created', source: 'inventory',
        object_id: 'ABC123', folder_path: 'Shared Reports/Fixtures',
      }],
      standalone_files: [],
    }))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context/inventory_reuse_manifest.json'), JSON.stringify({
      status: 'valid',
      selected: [{
        name: 'Reused dashboard', object_type: 'dashboard', object_id: 'ABC123',
        folder_path: 'Shared Reports/Fixtures', decision: 'reuse',
      }],
    }))

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.coverage_status).toBe('complete')
    expect(canonical.missing_keys).not.toContain('object:Reused dashboard')
  })

  it('does not let an unproven reuse flag suppress missing usage', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{
        name: 'Forged reuse', object_type: 'dashboard', reused_from_inventory: true, created: true,
        status: 'created', source: 'inventory', object_id: 'FORGED', folder_path: 'Shared Reports/Forged',
      }],
      standalone_files: [],
    }))

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.coverage_status).toBe('partial')
    expect(canonical.missing_keys).toContain('object:Forged reuse')
  })

  it('labels run-level tokens_source estimated_backfill for a pure-backfill run', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))

    const result = await aggregateRunUsage({ runDir })
    // 100% backfill estimates → estimated_backfill (NOT the catch-all 'mixed', which implies real captures)
    expect(result.canonical.totals.tokens_source).toBe('estimated_backfill')
  })

  it('labels run-level tokens_source mixed for a genuinely mixed run (backfill + real capture)', async () => {
    // Backfilled scenario sidecar (estimated_backfill) + a real captured object sidecar (estimated_chars_div_4)
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'), JSON.stringify({
      input_tokens: 100, output_tokens: 50, tool_uses: 1, duration_ms: 100,
      tokens_source: 'estimated_chars_div_4',
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A' }], standalone_files: [],
    }))

    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tokens_source).toBe('mixed')
  })

  // Phase 4b (B3 / item 9): dep-classifier's output_file (objects_to_create.json)
  // is JSON, and its own agent contract forbids "markdown wrapping, no commentary" —
  // it can never emit a ## Usage block itself. Rather than depend on the subagent
  // reliably writing a second, separate sidecar file, the orchestrator backfills
  // dep-classifier.usage.json the same way it already backfills per-unit sidecars —
  // by estimating tokens from the artifact the agent DID write.
  it('backfills dep-classifier.usage.json by estimating from its own JSON output_file', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_X' }], standalone_files: [],
    }))
    writeManifest(runDir, 'dep_classifier', [
      { openclaw: { agentName: 'qa-dep-classifier', args: { output_file: join(runDir, 'objects_to_create.json'), label: 'dep-classifier' } } },
    ])

    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toContain('dep-classifier')
    expect(result.canonical.missing_keys).not.toContain('dep-classifier')
    const sidecarPath = join(runDir, 'dep-classifier.usage.json')
    expect(existsSync(sidecarPath)).toBe(true)
    const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'))
    expect(sidecar.tokens_source).toBe('estimated_backfill')
    expect(typeof sidecar.input_tokens).toBe('number')
  })

  it('does not overwrite an existing dep-classifier.usage.json (idempotent)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [] }))
    writeFileSync(join(runDir, 'dep-classifier.usage.json'), JSON.stringify({
      input_tokens: 5, output_tokens: 2, tool_uses: 0, duration_ms: 0, tokens_source: 'real',
    }))
    writeManifest(runDir, 'dep_classifier', [
      { openclaw: { agentName: 'qa-dep-classifier', args: { output_file: join(runDir, 'objects_to_create.json'), label: 'dep-classifier' } } },
    ])

    await aggregateRunUsage({ runDir })
    const sidecar = JSON.parse(readFileSync(join(runDir, 'dep-classifier.usage.json'), 'utf8'))
    expect(sidecar.tokens_source).toBe('real')
  })
})

describe('runLevelTokensSource — pure label collapse', () => {
  it('returns not_reported for an empty source set', () => {
    expect(runLevelTokensSource(new Set())).toBe('not_reported')
  })

  it('returns estimated when every sidecar is estimated_chars_div_4', () => {
    expect(runLevelTokensSource(new Set(['estimated_chars_div_4']))).toBe('estimated')
  })

  it('returns estimated_backfill when every sidecar is estimated_backfill', () => {
    expect(runLevelTokensSource(new Set(['estimated_backfill']))).toBe('estimated_backfill')
  })

  it('returns not_reported when every sidecar is estimator_skipped / not_reported', () => {
    expect(runLevelTokensSource(new Set(['estimator_skipped', 'not_reported']))).toBe('not_reported')
  })

  it('returns mixed when sources combine distinct estimator labels', () => {
    expect(runLevelTokensSource(new Set(['estimated_chars_div_4', 'estimated_backfill']))).toBe('mixed')
  })
})

describe('backfillMissingUsageSidecars — write failure is best-effort', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-wfail-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('does NOT throw and leaves the sidecar missing when the writer throws', async () => {
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))

    const failingWriter = async () => { const e = new Error('EACCES'); e.code = 'EACCES'; throw e }
    await expect(backfillMissingUsageSidecars({ runDir, writeSidecar: failingWriter })).resolves.toBeDefined()
    // The sidecar must not exist (write failed) — it stays a coverage gap, not a fabricated capture
    expect(existsSync(join(runDir, 'scenarios/s-01/usage.json'))).toBe(false)
  })

  it('aggregateRunUsage still returns canonical totals when a sidecar write would fail (read-only runDir)', async () => {
    // Simulate a read-only mount: pre-create the scenario dir then make it unwritable so writeFile EACCES.
    mkdirSync(join(runDir, 'scenarios/s-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-01/result.json'), JSON.stringify({ status: 'pass', summary: 'OK' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: 's-01' }] }))
    chmodSync(join(runDir, 'scenarios/s-01'), 0o500) // r-x: writeFile of usage.json → EACCES

    try {
      const result = await aggregateRunUsage({ runDir })
      // Aggregation must still succeed and return a canonical shape; the unmade sidecar is a coverage gap.
      // With 0 captured keys, coverage_status is not_reported (the honest "nothing captured" outcome),
      // and the unwritten scenario stays in missing_keys rather than being fabricated as a capture.
      expect(result.canonical.totals).toBeDefined()
      expect(result.canonical.coverage_status).toBe('not_reported')
      expect(result.canonical.captured_keys).not.toContain('scenario:s-01')
      expect(result.canonical.missing_keys).toContain('scenario:s-01')
    } finally {
      chmodSync(join(runDir, 'scenarios/s-01'), 0o700) // restore so afterEach rmSync can clean up
    }
  })
})
