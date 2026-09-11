import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage, buildBackfillSidecar } from '../../lib/run-reporting/runUsageAggregator.mjs'
import { estimatedSidecarFor } from '../../lib/run-reporting/depClassifierUsageBackfill.mjs'

function writeManifest(runDir, name, requests) {
  writeFileSync(join(runDir, `spawn_manifest_${name}.json`), JSON.stringify({ requests }))
}

describe('usage accounting — coverage denominators', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'usage-acct-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('uses execution_scope selected_ids; excluded scenario ids are N/A, not missing', async () => {
    mkdirSync(join(runDir, 'scenarios/s-keep'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-keep/usage.json'), JSON.stringify({
      input_tokens: 4, output_tokens: 2, tool_uses: 0, duration_ms: 1,
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [{ id: 's-keep' }, { id: 's-excluded' }],
    }))
    writeFileSync(join(runDir, 'execution_scope.json'), JSON.stringify({
      selected_ids: ['s-keep'],
      excluded_ids: ['s-excluded'],
    }))

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.captured_keys).toEqual(['scenario:s-keep'])
    expect(canonical.missing_keys).toEqual([])
    expect(canonical.missing_keys).not.toContain('scenario:s-excluded')
    expect(canonical.not_applicable_keys).toContain('scenario:s-excluded')
    expect(canonical.not_applicable_keys).not.toContain('scenario:s-keep')
    expect(canonical.coverage_status).toBe('complete')
  })

  it('treats skipped object_creation inventory units as N/A, not missing', async () => {
    mkdirSync(join(runDir, 'scenarios/s-keep'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios/s-keep/usage.json'), JSON.stringify({
      input_tokens: 1, output_tokens: 1, duration_ms: 1,
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      scenarios: [{ id: 's-keep' }],
      stages: {
        object_creation: {
          status: 'skipped',
          expected_llm_calls: 0,
          execution_mode: 'inventory_reuse_skipped',
        },
      },
    }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'ReusedDash', status: 'created' }],
      standalone_files: [],
    }))

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.missing_keys).not.toContain('object:ReusedDash')
    expect(canonical.not_applicable_keys).toContain('object:ReusedDash')
    expect(canonical.coverage_status).not.toBe('partial')
    expect(canonical.coverage_status).toBe('complete')
  })

  it('still marks a dispatched object with no usage.json and no result as missing', async () => {
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    writeFileSync(join(runDir, 'objects/A/usage.json'),
      JSON.stringify({ input_tokens: 100, output_tokens: 0, tool_uses: 1, duration_ms: 100 }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A', status: 'created' }, { name: 'B', status: 'created' }],
      standalone_files: [],
    }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      stages: { object_creation: { status: 'complete', expected_llm_calls: 2, execution_mode: 'agent_dispatch' } },
    }))

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.coverage_status).toBe('partial')
    expect(canonical.missing_keys).toContain('object:B')
    expect(canonical.not_applicable_keys ?? []).not.toContain('object:B')
  })
})

describe('usage accounting — orchestrator totals and total-only records', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'usage-orch-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('folds orchestrator JSON sidecar input/output/usd into canonical totals', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [] }))
    writeFileSync(join(runDir, 'dep-classifier.usage.json'), JSON.stringify({
      input_tokens: 10, output_tokens: 20, usd_estimate: 1.5, tool_uses: 0, duration_ms: 0,
    }))
    writeManifest(runDir, 'dep_classifier', [
      { openclaw: { args: { output_file: join(runDir, 'objects_to_create.json'), label: 'dep-classifier' } } },
    ])

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.totals.input_tokens).toBe(10)
    expect(canonical.totals.output_tokens).toBe(20)
    expect(canonical.totals.usd_estimate).toBe(1.5)
    expect(canonical.totals.total_tokens).toBe(30)
  })

  it('keeps a total-only markdown <usage> record without fabricating input/output', async () => {
    writeFileSync(join(runDir, 'planner_out.md'), 'body\n<usage>total_tokens: 80</usage>\n')
    writeManifest(runDir, 'test_plan', [
      { openclaw: { args: { output_file: join(runDir, 'planner_out.md'), label: 'planner' } } },
    ])

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.totals.total_tokens).toBe(80)
    expect(canonical.totals.input_tokens).toBe(0)
    expect(canonical.totals.output_tokens).toBe(0)
  })

  it('reads a markdown ## Usage list before falling back to <usage> tags', async () => {
    writeFileSync(join(runDir, 'planner_out.md'), [
      '# Plan',
      '',
      '## Usage',
      '',
      '- input_tokens: 10',
      '- output_tokens: 20',
      '',
    ].join('\n'))
    writeManifest(runDir, 'test_plan', [
      { openclaw: { args: { output_file: join(runDir, 'planner_out.md'), label: 'planner' } } },
    ])

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.captured_keys).toContain('planner')
    expect(canonical.totals.input_tokens).toBe(10)
    expect(canonical.totals.output_tokens).toBe(20)
    expect(canonical.totals.total_tokens).toBe(30)
  })
})

describe('usage accounting — result-text estimates are output', () => {
  it('buildBackfillSidecar counts 40 result chars as 10 output tokens, not input', () => {
    const sidecar = buildBackfillSidecar({
      kind: 'scenario',
      unitId: 's-keep',
      resultText: 'x'.repeat(40),
    })
    expect(sidecar.output_tokens).toBe(10)
    expect(sidecar.input_tokens).toBe(0)
    expect(sidecar.cache_tokens_source).toBe('unavailable')
    expect(sidecar.tool_uses_source).toBe('unavailable')
  })

  it('buildBackfillSidecar uses prompt text for input when provided', () => {
    const sidecar = buildBackfillSidecar({
      kind: 'scenario',
      unitId: 's-keep',
      resultText: 'x'.repeat(40),
      promptText: 'y'.repeat(8),
    })
    expect(sidecar.output_tokens).toBe(10)
    expect(sidecar.input_tokens).toBe(2)
  })

  it('estimatedSidecarFor counts 40 result chars as 10 output tokens, not input', () => {
    const sidecar = estimatedSidecarFor('x'.repeat(40))
    expect(sidecar.output_tokens).toBe(10)
    expect(sidecar.input_tokens).toBe(0)
    expect(sidecar.cache_tokens_source).toBe('unavailable')
    expect(sidecar.tool_uses_source).toBe('unavailable')
  })
})
