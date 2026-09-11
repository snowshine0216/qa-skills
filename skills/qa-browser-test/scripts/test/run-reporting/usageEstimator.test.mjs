import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { estimateTokensFromText, estimateUsdCost, MODEL_RATES } from '../../lib/run-reporting/usageEstimator.mjs'

describe('estimateTokensFromText', () => {
  it('returns 0 for empty / null / undefined input', () => {
    expect(estimateTokensFromText('')).toBe(0)
    expect(estimateTokensFromText(null)).toBe(0)
    expect(estimateTokensFromText(undefined)).toBe(0)
  })

  it('returns ceil(length / 4)', () => {
    expect(estimateTokensFromText('a')).toBe(1)
    expect(estimateTokensFromText('abcd')).toBe(1)
    expect(estimateTokensFromText('abcde')).toBe(2)
    expect(estimateTokensFromText('x'.repeat(4000))).toBe(1000)
  })
})

describe('MODEL_RATES table', () => {
  it('lists opus, sonnet, haiku rates per million tokens', () => {
    expect(MODEL_RATES['claude-opus-4']).toBeDefined()
    expect(MODEL_RATES['claude-sonnet-4']).toBeDefined()
    expect(MODEL_RATES['claude-haiku-4']).toBeDefined()
  })

  it('opus rates are higher than sonnet rates', () => {
    expect(MODEL_RATES['claude-opus-4'].inputUsdPerMTok)
      .toBeGreaterThan(MODEL_RATES['claude-sonnet-4'].inputUsdPerMTok)
    expect(MODEL_RATES['claude-opus-4'].outputUsdPerMTok)
      .toBeGreaterThan(MODEL_RATES['claude-sonnet-4'].outputUsdPerMTok)
  })
})

describe('estimateUsdCost', () => {
  it('computes USD via per-million rate table', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 100_000,
      model: 'claude-sonnet-4-6',
    })
    const rate = MODEL_RATES['claude-sonnet-4']
    const expected = rate.inputUsdPerMTok + (rate.outputUsdPerMTok * 0.1)
    expect(result.usd).toBeCloseTo(expected, 6)
    expect(result.rate_source).toBe('model_table')
  })

  it('falls back to opus rates for unknown models and flags rate_source', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 0,
      model: 'unknown-future-model',
    })
    expect(result.usd).toBeCloseTo(MODEL_RATES['claude-opus-4'].inputUsdPerMTok, 6)
    expect(result.rate_source).toBe('fallback_opus')
  })

  it('matches model id prefix (claude-opus-4-7[1m] → opus rates)', () => {
    const result = estimateUsdCost({
      inputTokens: 1_000_000,
      outputTokens: 0,
      model: 'claude-opus-4-7[1m]',
    })
    expect(result.rate_source).toBe('model_table')
    expect(result.usd).toBeCloseTo(MODEL_RATES['claude-opus-4'].inputUsdPerMTok, 6)
  })

  it('returns 0 USD when both token counts are 0', () => {
    expect(estimateUsdCost({ inputTokens: 0, outputTokens: 0, model: 'claude-opus-4-7' }).usd).toBe(0)
  })
})

import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { estimateUnitUsage } from '../../lib/run-reporting/usageEstimator.mjs'

describe('estimateUnitUsage', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'eue-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seedScenarioManifest(unitId, taskText) {
    writeFileSync(join(runDir, `spawn_manifest_exec_${unitId}.json`), JSON.stringify({
      requests: [{
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: { label: `execute-${unitId}`, task: taskText, output_file: join(runDir, 'scenarios', unitId, 'result.json') },
          env: { QA_BROWSER_UNIT_ID: unitId },
        },
      }],
    }))
  }

  function seedResult(unitId, kind, payload) {
    const dir = join(runDir, kind === 'scenario' ? 'scenarios' : 'objects', unitId)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'result.json'), JSON.stringify(payload))
  }

  it('returns estimated tokens and duration_ms from prompt+result on disk', async () => {
    seedScenarioManifest('scenario-01', 'x'.repeat(4000))
    seedResult('scenario-01', 'scenario', {
      scenario_id: 'scenario-01', status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z',
      completed_at: '2026-05-04T00:00:30.000Z',
      steps_total: 6, steps_pass: 6,
      observations: ['a', 'b'],
    })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-01', model: 'claude-opus-4-7[1m]' })
    expect(usage.input_tokens).toBe(1000)
    expect(usage.output_tokens).toBeGreaterThan(0)
    expect(usage.duration_ms).toBe(30_000)
    expect(usage.tool_uses).toBe(0)
    expect(usage.tool_uses_source).toBe('unavailable')
    expect(usage.cache_read_tokens).toBe(0)
    expect(usage.cache_creation_tokens).toBe(0)
    expect(usage.cache_tokens_source).toBe('unavailable')
    expect(usage.tokens_source).toBe('estimated_chars_div_4')
    expect(usage.rate_source).toBe('model_table')
    expect(usage.usd_estimate).toBeGreaterThan(0)
    expect(usage.agent).toBe('qa-scenario-executor')
    expect(usage.model).toBe('claude-opus-4-7[1m]')
    expect(usage.model_source).toBe('caller_default')
  })

  it('uses committed orchestrator-envelope timing when a completed result omitted timestamps', async () => {
    seedScenarioManifest('scenario-blocked', 'blocked prompt')
    seedResult('scenario-blocked', 'scenario', {
      scenario_id: 'scenario-blocked', status: 'blocked', observations: ['setup failed'],
    })
    writeFileSync(join(runDir, 'scenarios/scenario-blocked/meta.json'), JSON.stringify({
      scenario_id: 'scenario-blocked',
      started_at: '2026-08-02T12:28:11.000Z', completed_at: '2026-08-02T12:41:45.000Z',
      timing_source: 'orchestrator_envelope',
    }))

    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-blocked', model: 'claude-opus-4-7',
    })

    expect(usage.duration_ms).toBe(814_000)
    expect(usage.timing_source).toBe('orchestrator_envelope')
    expect(usage.tokens_source).toBe('estimated_chars_div_4')
  })

  it('rejects an inverted executor span so the valid orchestrator envelope wins', async () => {
    seedScenarioManifest('scenario-inverted', 'blocked prompt')
    seedResult('scenario-inverted', 'scenario', {
      scenario_id: 'scenario-inverted', status: 'blocked',
      started_at: '2026-08-02T12:41:45.000Z',
      completed_at: '2026-08-02T12:28:11.000Z',
    })
    writeFileSync(join(runDir, 'scenarios/scenario-inverted/meta.json'), JSON.stringify({
      scenario_id: 'scenario-inverted',
      started_at: '2026-08-02T12:28:11.000Z', completed_at: '2026-08-02T12:41:45.000Z',
      timing_source: 'orchestrator_envelope',
    }))

    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-inverted', model: 'claude-opus-4-7',
    })

    expect(usage.duration_ms).toBe(814_000)
    expect(usage.timing_source).toBe('orchestrator_envelope')
  })

  it('labels a valid unstamped legacy meta span without fabricating envelope provenance', async () => {
    seedScenarioManifest('scenario-legacy-meta', 'legacy prompt')
    seedResult('scenario-legacy-meta', 'scenario', {
      scenario_id: 'scenario-legacy-meta', status: 'pass',
    })
    writeFileSync(join(runDir, 'scenarios/scenario-legacy-meta/meta.json'), JSON.stringify({
      scenario_id: 'scenario-legacy-meta',
      started_at: '2026-08-02T12:28:11.000Z', completed_at: '2026-08-02T12:41:45.000Z',
    }))

    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-legacy-meta', model: 'claude-opus-4-7',
    })

    expect(usage.duration_ms).toBe(814_000)
    expect(usage.timing_source).toBe('legacy_meta_span')
    expect(usage.timing_source).not.toBe('orchestrator_envelope')
  })

  it('handles object kind via spawn_manifest_objects.json env match', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
      requests: [
        { openclaw: { agentName: 'qa-object-creator', args: { label: 'create-object-1-FOO', task: 'x'.repeat(40), output_file: join(runDir, 'objects/FOO/result.json') }, env: { QA_BROWSER_UNIT_ID: 'FOO' } } },
        { openclaw: { agentName: 'qa-object-creator', args: { label: 'create-object-2-BAR', task: 'y'.repeat(80), output_file: join(runDir, 'objects/BAR/result.json') }, env: { QA_BROWSER_UNIT_ID: 'BAR' } } },
      ],
    }))
    seedResult('BAR', 'object', { object_name: 'BAR', status: 'created', started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:00:01Z' })
    const usage = await estimateUnitUsage({ runDir, kind: 'object', unitId: 'BAR', model: 'claude-sonnet-4-6' })
    expect(usage.input_tokens).toBe(20) // 80/4
    expect(usage.agent).toBe('qa-object-creator')
    expect(usage.object_name).toBe('BAR')
  })

  it('returns degraded sidecar with skip_reason when spawn manifest is missing', async () => {
    seedResult('scenario-99', 'scenario', { scenario_id: 'scenario-99', status: 'pass' })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-99', model: 'claude-opus-4-7' })
    expect(usage.tokens_source).toBe('estimator_skipped')
    expect(usage.skip_reason).toBe('prompt_not_found')
    expect(usage.input_tokens).toBe(0)
    expect(usage.output_tokens).toBe(0)
  })

  it('returns degraded sidecar with skip_reason when result.json is missing', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_exec_scenario-77.json'), JSON.stringify({
      requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-77', task: 'hi', output_file: join(runDir, 'scenarios/scenario-77/result.json') }, env: { QA_BROWSER_UNIT_ID: 'scenario-77' } } }],
    }))
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-77', model: 'claude-opus-4-7' })
    expect(usage.tokens_source).toBe('estimator_skipped')
    expect(usage.skip_reason).toBe('response_not_found')
  })

  it('returns degraded sidecar when manifest JSON is malformed', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_exec_scenario-66.json'), 'not-json{{')
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-66', model: 'claude-opus-4-7' })
    expect(usage.tokens_source).toBe('estimator_skipped')
    expect(usage.skip_reason).toBe('manifest_parse_error')
  })

  it('does not treat steps_total as measured tool_uses', async () => {
    seedScenarioManifest('scenario-01-tools', 'hi')
    seedResult('scenario-01-tools', 'scenario', {
      scenario_id: 'scenario-01-tools', status: 'pass',
      steps_total: 6, steps_pass: 6,
    })
    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-01-tools', model: 'claude-opus-4-7',
    })
    expect(usage.tool_uses).not.toBe(6)
    expect(usage.tool_uses).toBe(0)
    expect(usage.tool_uses_source).toBe('unavailable')
    expect(usage.cache_tokens_source).toBe('unavailable')
  })

  it('does not invent tool_uses from errors[].length', async () => {
    seedScenarioManifest('scenario-02', 'hi')
    seedResult('scenario-02', 'scenario', {
      scenario_id: 'scenario-02', status: 'fail',
      errors: [{ step: 1 }, { step: 2 }, { step: 3 }],
    })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-02', model: 'claude-opus-4-7' })
    expect(usage.tool_uses).toBe(0)
    expect(usage.tool_uses_source).toBe('unavailable')
  })

  it('prefers a sibling dispatch receipt model over the caller-supplied model', async () => {
    seedScenarioManifest('scenario-01', 'hi')
    seedResult('scenario-01', 'scenario', { scenario_id: 'scenario-01', status: 'pass' })
    writeFileSync(join(runDir, 'scenarios/scenario-01/result.json.dispatch-receipt.json'), JSON.stringify({
      model: 'grok-4.6',
      model_source: 'parent_attested_runtime',
    }))
    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-01', model: 'claude-opus-4-7',
    })
    expect(usage.model).toBe('grok-4.6')
    expect(usage.model_source).toBe('parent_attested_runtime')
  })

  it('reads a dispatch receipt under attempts/n beside the result', async () => {
    const resultPath = join(runDir, 'scenarios/scenario-attempt/attempts/2/result.json')
    writeFileSync(join(runDir, 'spawn_manifest_exec_scenario-attempt.json'), JSON.stringify({
      requests: [{
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: { label: 'execute-scenario-attempt', task: 'hi', output_file: resultPath },
          env: { QA_BROWSER_UNIT_ID: 'scenario-attempt' },
        },
      }],
    }))
    mkdirSync(join(runDir, 'scenarios/scenario-attempt/attempts/2'), { recursive: true })
    writeFileSync(resultPath, JSON.stringify({ scenario_id: 'scenario-attempt', status: 'pass' }))
    writeFileSync(`${resultPath}.dispatch-receipt.json`, JSON.stringify({
      model: 'grok-4.6',
      model_source: 'parent_attested_runtime',
    }))
    const usage = await estimateUnitUsage({
      runDir, kind: 'scenario', unitId: 'scenario-attempt', model: 'claude-opus-4-7',
    })
    expect(usage.model).toBe('grok-4.6')
    expect(usage.model_source).toBe('parent_attested_runtime')
  })

  it('resolves a scenario prompt from the parallel batch manifest', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_exec_batch.json'), JSON.stringify({
      parallel: true,
      lane_count: 2,
      requests: [
        { openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-01', task: 'x'.repeat(40), output_file: join(runDir, 'scenarios/scenario-01/result.json') }, env: { QA_BROWSER_UNIT_ID: 'scenario-01' } } },
        { openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-02', task: 'y'.repeat(80), output_file: join(runDir, 'scenarios/scenario-02/result.json') }, env: { QA_BROWSER_UNIT_ID: 'scenario-02' } } },
      ],
    }))
    seedResult('scenario-02', 'scenario', {
      scenario_id: 'scenario-02', status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z', completed_at: '2026-05-04T00:00:01.000Z',
      steps_total: 3,
    })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-02', model: 'claude-opus-4-7' })
    expect(usage.tokens_source).toBe('estimated_chars_div_4')
    expect(usage.input_tokens).toBe(20) // 80 chars / 4
    expect(usage.skip_reason).toBeUndefined()
    expect(usage.agent).toBe('qa-scenario-executor')
  })

  it('still resolves a scenario prompt from a serial per-unit manifest', async () => {
    seedScenarioManifest('scenario-03', 'z'.repeat(40))
    seedResult('scenario-03', 'scenario', { scenario_id: 'scenario-03', status: 'pass' })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-03', model: 'claude-opus-4-7' })
    expect(usage.input_tokens).toBe(10)
    expect(usage.skip_reason).toBeUndefined()
  })

  it('picks the matching lane request out of a batch manifest, not the first', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_exec_batch.json'), JSON.stringify({
      parallel: true,
      requests: [
        { openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-10', task: 'a'.repeat(4000), output_file: join(runDir, 'scenarios/scenario-10/result.json') }, env: { QA_BROWSER_UNIT_ID: 'scenario-10' } } },
        { openclaw: { agentName: 'qa-scenario-executor', args: { label: 'execute-scenario-11', task: 'b'.repeat(8), output_file: join(runDir, 'scenarios/scenario-11/result.json') }, env: { QA_BROWSER_UNIT_ID: 'scenario-11' } } },
      ],
    }))
    seedResult('scenario-11', 'scenario', { scenario_id: 'scenario-11', status: 'pass' })
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-11', model: 'claude-opus-4-7' })
    expect(usage.input_tokens).toBe(2) // 8/4 — scenario-11's own prompt, not scenario-10's 1000
  })

  it('reports not_applicable for a reused fixture that was never dispatched', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_Reused', created: true, reused_from_inventory: true }],
      standalone_files: [],
    }))
    const usage = await estimateUnitUsage({ runDir, kind: 'object', unitId: 'RPT_Reused', model: 'claude-opus-4-7' })
    expect(usage.skip_reason).toBe('not_applicable')
    expect(usage.tokens_source).toBe('estimator_skipped')
    expect(usage.input_tokens).toBe(0)
    expect(usage.usd_estimate).toBe(0)
  })

  it('still reports prompt_not_found for a non-reused object with no manifest', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_Built', created: false, reused_from_inventory: false }],
      standalone_files: [],
    }))
    const usage = await estimateUnitUsage({ runDir, kind: 'object', unitId: 'RPT_Built', model: 'claude-opus-4-7' })
    expect(usage.skip_reason).toBe('prompt_not_found')
  })

  it('does not mask a real lookup failure as not_applicable when objects_to_create.json is absent', async () => {
    const usage = await estimateUnitUsage({ runDir, kind: 'object', unitId: 'RPT_Unknown', model: 'claude-opus-4-7' })
    expect(usage.skip_reason).toBe('prompt_not_found')
  })

  // Reuse is an object/standalone concept. A scenario is never "reused", so a
  // scenario whose id collides with a reused object's name must still report a real
  // lookup failure — not be written off as expected zero cost.
  it('never reports a scenario as not_applicable, even on a name collision with a reused object', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'scenario-42', created: true, reused_from_inventory: true }],
      standalone_files: [],
    }))
    const usage = await estimateUnitUsage({ runDir, kind: 'scenario', unitId: 'scenario-42', model: 'claude-opus-4-7' })
    expect(usage.skip_reason).toBe('prompt_not_found')
  })

  it('does not mask a manifest parse error as not_applicable for a reused fixture', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_Reused', created: true, reused_from_inventory: true }],
      standalone_files: [],
    }))
    writeFileSync(join(runDir, 'spawn_manifest_objects.json'), 'not-json{{')
    const usage = await estimateUnitUsage({ runDir, kind: 'object', unitId: 'RPT_Reused', model: 'claude-opus-4-7' })
    expect(usage.skip_reason).toBe('manifest_parse_error')
  })

  it('handles standalone files via spawn_manifest_standalone_*.json', async () => {
    writeFileSync(join(runDir, 'spawn_manifest_standalone_files.json'), JSON.stringify({
      requests: [{ openclaw: { agentName: 'qa-standalone-file-creator', args: { label: 'create-file-1-data.csv', task: 'x'.repeat(40), output_file: join(runDir, 'test-data/data.csv') }, env: { QA_BROWSER_UNIT_ID: 'data.csv' } } }],
    }))
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data/data.csv'), 'a,b,c\n1,2,3\n')
    const usage = await estimateUnitUsage({ runDir, kind: 'standalone', unitId: 'data.csv', model: 'claude-haiku-4-5' })
    expect(usage.tokens_source).toBe('estimated_chars_div_4')
    expect(usage.agent).toBe('qa-standalone-file-creator')
  })
})
