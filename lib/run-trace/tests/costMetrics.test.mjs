import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildLlmCompletion, buildLlmDispatch, foldLlmRecords } from '../llm.mjs'
import { extractMetrics } from '../metrics/index.mjs'
import { costUsdForCall, LLM_RATE_AUTHORITY, modelKeyOf, rateRowFor } from '../metrics/rateAuthority.mjs'
import { isUnmeasurable, measured } from '../schema.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const T0 = '2026-08-26T08:00:00.000Z'
const T1 = '2026-08-26T08:00:04.000Z'
const BASE = { stage: 'analyze', attempt: 1, callId: 'analyze::1::analyze-wdio-r1::draft.json', agentId: 'analyze-wdio-r1', outputPath: '/run/draft.json' }

function folded(records) {
  return foldLlmRecords(records)
}

function metricsFor(records) {
  return extractMetrics({ calls: folded(records) })
}

function complete({ callId = BASE.callId, agentId = BASE.agentId, outputPath = BASE.outputPath, model, tokenSource, tokens, stage = 'analyze' } = {}) {
  return buildLlmCompletion({
    stage, attempt: 1, callId, agentId, outputPath, timestamp: T1,
    model, tokens: measured(tokens), tokenSource,
  })
}

describe('versioned rate authority', () => {
  it('is a frozen document with verbatim model keys and no sonnet default', () => {
    expect(LLM_RATE_AUTHORITY.schema_version).toBe(1)
    expect(LLM_RATE_AUTHORITY.authority_id).toBe('qa-skills/llm-rates')
    expect(LLM_RATE_AUTHORITY.currency).toBe('USD')
    expect(LLM_RATE_AUTHORITY.unit).toBe('usd_per_million_tokens')
    expect(Object.isFrozen(LLM_RATE_AUTHORITY)).toBe(true)
    expect(Object.isFrozen(LLM_RATE_AUTHORITY.models)).toBe(true)
    for (const key of ['opus', 'sonnet', 'haiku', 'grok-4.5', 'grok-4.6', 'gpt-5.6-sol', 'gpt-5.6-terra']) {
      expect(LLM_RATE_AUTHORITY.models[key], key).toMatchObject({
        input: expect.any(Number), output: expect.any(Number),
        cache_read: expect.any(Number), cache_creation: expect.any(Number),
      })
    }
  })

  it('unwraps a measured model field through the alias map to the verbatim table key', () => {
    expect(modelKeyOf({ model: measured('opus') })).toBe('opus')
    expect(rateRowFor('opus')).toBe(LLM_RATE_AUTHORITY.models.opus)
    expect(rateRowFor('claude-opus-4-7')).toBe(LLM_RATE_AUTHORITY.models.opus)
  })

  it('returns no rate for an unknown model instead of defaulting to sonnet', () => {
    expect(rateRowFor('mystery-xyz')).toBeNull()
    expect(rateRowFor('claude-sonnet-4-6')).toBe(LLM_RATE_AUTHORITY.models.sonnet)
    expect(rateRowFor(null)).toBeNull()
  })
})

describe('per-call USD', () => {
  it('costs a measured opus call from the published per-million formula', () => {
    const call = folded([complete({ model: 'opus', tokenSource: 'exact', tokens: { input: 1000, output: 200 } })])[0]
    expect(costUsdForCall(call)).toMatchObject({ usd: 0.03, status: 'exact' })
  })

  it('includes cache classes when they are present', () => {
    const call = folded([complete({
      model: 'opus', tokenSource: 'reported',
      tokens: { input: 1000, output: 100, cache_read: 500, cache_creation: 50 },
    })])[0]
    expect(costUsdForCall(call).usd).toBe(0.0241875)
  })

  it('does not invent a sonnet price for an unknown model with measured tokens', () => {
    const call = folded([complete({
      model: 'mystery-xyz', tokenSource: 'exact', tokens: { input: 10, output: 20 },
    })])[0]
    const priced = costUsdForCall(call)
    expect(priced.usd).toBeNull()
    expect(priced.status).toBe('unavailable')
    expect(priced.usd).not.toBe((10 * 3 + 20 * 15) / 1_000_000)
  })

  it('does not coerce unmeasured tokens to a zero-dollar cost', () => {
    const call = folded([buildLlmDispatch({ ...BASE, timestamp: T0, model: 'opus' })])[0]
    const priced = costUsdForCall(call)
    expect(priced.usd).toBeNull()
    expect(priced.status).toBe('unavailable')
  })
})

describe('llm_cost extractors', () => {
  it('registers cost metrics after LLM metrics', () => {
    const ids = extractMetrics({ calls: [] })
    expect(Object.keys(ids)).toEqual(expect.arrayContaining(['llm_cost_usd', 'llm_cost_status', 'llm_cost_reason']))
    const keys = Object.keys(ids)
    expect(keys.indexOf('llm_cost_usd')).toBeGreaterThan(keys.indexOf('llm_calls_with_declared_model'))
  })

  it('reports measured zero with status none when the run made no llm call', () => {
    const metrics = extractMetrics({ calls: [] })
    expect(metrics.llm_cost_usd).toEqual(measured(0))
    expect(metrics.llm_cost_status).toEqual(measured('none'))
  })

  it('labels unavailable — not measured zero — when calls exist and none can be costed', () => {
    const metrics = metricsFor([buildLlmDispatch({ ...BASE, timestamp: T0, model: 'opus' })])
    expect(isUnmeasurable(metrics.llm_cost_usd)).toBe(true)
    expect(metrics.llm_cost_usd.value).toBeNull()
    expect(metrics.llm_cost_status).toEqual(measured('unavailable'))
    expect(metrics.llm_cost_reason.value).toMatch(/matching rate|unmeasured|tokens/i)
  })

  it('labels exact when every call is measured, rated, and exact or reported', () => {
    const metrics = metricsFor([
      complete({ model: 'opus', tokenSource: 'exact', tokens: { input: 1000, output: 200 } }),
      complete({
        callId: 'author::1::author-wdio::script.js', agentId: 'author-wdio',
        outputPath: '/run/script.js', stage: 'author', model: 'sonnet', tokenSource: 'reported',
        tokens: { input: 100, output: 10 },
      }),
    ])
    expect(metrics.llm_cost_usd.measurable).toBe(true)
    expect(metrics.llm_cost_usd.value).toBeCloseTo(0.03045, 10)
    expect(metrics.llm_cost_status).toEqual(measured('exact'))
  })

  it('labels estimated when every call can be costed but a source is estimated', () => {
    const metrics = metricsFor([
      complete({ model: 'opus', tokenSource: 'exact', tokens: { input: 1000, output: 200 } }),
      complete({
        callId: 'author::1::author-wdio::script.js', agentId: 'author-wdio',
        outputPath: '/run/script.js', stage: 'author', model: 'sonnet', tokenSource: 'estimated',
        tokens: { input: 300, output: 50 },
      }),
    ])
    expect(metrics.llm_cost_usd).toEqual(measured(0.03165))
    expect(metrics.llm_cost_status).toEqual(measured('estimated'))
  })

  it('labels partial and still reports the floor when some calls cannot be costed', () => {
    const metrics = metricsFor([
      complete({ model: 'opus', tokenSource: 'exact', tokens: { input: 1000, output: 200 } }),
      buildLlmDispatch({
        ...BASE, callId: 'analyze::1::b::other.json', agentId: 'b',
        outputPath: '/run/other.json', timestamp: T0, model: 'sonnet',
      }),
    ])
    expect(metrics.llm_cost_usd).toEqual(measured(0.03))
    expect(metrics.llm_cost_status).toEqual(measured('partial'))
    expect(metrics.llm_cost_reason.value).toMatch(/floor/i)
  })

  it('does not import eval-harness cost defaults', () => {
    const root = join(HERE, '..', 'metrics')
    for (const file of ['rateAuthority.mjs', 'costMetrics.mjs']) {
      expect(readFileSync(join(root, file), 'utf8')).not.toMatch(/eval-harness\/cost/)
    }
  })
})
