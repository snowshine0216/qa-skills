/**
 * Unit tests for the writeScenarioMeta and verifyScenarioMeta helpers, now in
 * unit-commit/legacyMeta.mjs.
 *
 * These helpers implement post-dispatch verification (Block 1) and
 * the scenario telemetry write contract (Block 3).
 *
 * Test strategy:
 * - Use real mkdtempSync temp dirs (no filesystem mocks)
 * - Import exported functions directly (no subprocess)
 * - verifyScenarioMeta is called without async because it reads synchronously
 *   via existsSync + readFileSync when the file is present
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeScenarioMeta, verifyScenarioMeta } from '../lib/unit-commit/legacyMeta.mjs'

// ---------------------------------------------------------------------------
// writeScenarioMeta
// ---------------------------------------------------------------------------

describe('writeScenarioMeta', () => {
  it('writes scenario_meta_<id>.json to runDir', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-write-'))
    await writeScenarioMeta(runDir, 'scenario-03', {
      wiki_articles: 4,
      lessons_in: 2,
      lessons_out: 1,
      agent_name: 'qa-scenario-executor',
      agent_runtime: 'copilot',
      fallback_used: false,
    })

    const filePath = join(runDir, 'scenario_meta_scenario-03.json')
    expect(existsSync(filePath)).toBe(true)

    const meta = JSON.parse(readFileSync(filePath, 'utf8'))
    expect(meta.scenario_id).toBe('scenario-03')
    expect(meta.wiki_articles).toBe(4)
    expect(meta.lessons_in).toBe(2)
    expect(meta.lessons_out).toBe(1)
    expect(meta.agent_name).toBe('qa-scenario-executor')
    expect(meta.agent_runtime).toBe('copilot')
    expect(meta.fallback_used).toBe(false)
  })

  it('includes scenario_id derived from the scenarioId param', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-id-'))
    await writeScenarioMeta(runDir, 'scenario-07', { fallback_used: false })
    const meta = JSON.parse(readFileSync(join(runDir, 'scenario_meta_scenario-07.json'), 'utf8'))
    expect(meta.scenario_id).toBe('scenario-07')
  })
})

// ---------------------------------------------------------------------------
// verifyScenarioMeta
// ---------------------------------------------------------------------------

describe('verifyScenarioMeta', () => {
  it('returns null when meta file is missing — no false positive (pre-change compat)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-missing-'))
    const result = await verifyScenarioMeta(runDir, 'scenario-03', { allowFallback: false })
    expect(result).toBeNull()
  })

  it('returns structured degraded error when fallback_used=true and allowFallback=false', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-fallback-'))
    await writeScenarioMeta(runDir, 'scenario-03', {
      fallback_used: true,
      agent_name: 'qa-scenario-executor',
      agent_runtime: 'general-purpose',
    })

    const result = await verifyScenarioMeta(runDir, 'scenario-03', { allowFallback: false })
    expect(result).not.toBeNull()
    expect(result.degraded).toBe(true)
    expect(result.reason).toBe('named_agent_fallback')
    expect(result.scenario_id).toBe('scenario-03')
  })

  it('returns non-degraded result with fallback_used: true when allowFallback=true', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-allow-'))
    await writeScenarioMeta(runDir, 'scenario-03', {
      fallback_used: true,
      agent_runtime: 'general-purpose',
    })

    const result = await verifyScenarioMeta(runDir, 'scenario-03', { allowFallback: true })
    expect(result).not.toBeNull()
    expect(result.degraded).toBe(false)
    expect(result.fallback_used).toBe(true)
  })

  it('returns non-degraded result with fallback_used: false when named agent ran successfully', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'meta-ok-'))
    await writeScenarioMeta(runDir, 'scenario-03', {
      fallback_used: false,
      agent_name: 'qa-scenario-executor',
      agent_runtime: 'copilot',
    })

    const result = await verifyScenarioMeta(runDir, 'scenario-03', { allowFallback: false })
    expect(result).not.toBeNull()
    expect(result.degraded).toBe(false)
    expect(result.fallback_used).toBe(false)
  })
})
