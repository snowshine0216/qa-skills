import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readCampaignConfig, validateCasesManifest } from '../../lib/campaign/campaignConfig.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const replayCampaignPath = join(here, '../../campaigns/dynamic-template-v5-replay/campaign.json')
const casesPath = join(here, '../../cases.json')

const config = {
  campaign_id: 'golden-backtest-v1', output_root: 'output/plan-quality/golden-backtest-v1',
  cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: { unified: { trials_required: 3, design_evidence: 'retrospective' } },
  canaries: [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }],
  answer_sets: { golden_root: 'benchmarks/knowledge-corpus/candidates', defects_root: 'fixtures/defects' },
  model_policy: { orchestrator: { model: 'gpt-5.6-sol', effort: 'high' } }, stop_gates: ['inputs-locked', 'trial-terminal'],
}

describe('campaign config', () => {
  it('reads an immutable campaign contract with the configured cases and unified lane', async () => {
    const result = await readCampaignConfig({ readFile: async path => path === '/cases.json' ? JSON.stringify({ cases: config.cases.map(case_id => ({ case_id })) }) : JSON.stringify(config) }, '/campaign.json', '/cases.json')
    expect(result).toMatchObject({ id: 'golden-backtest-v1', outputRoot: config.output_root, cases: config.cases, lanes: ['unified'], canaries: config.canaries })
    expect(result.laneTrialCount('unified')).toBe(3)
    expect(Object.isFrozen(result.modelPolicy.orchestrator)).toBe(true)
  })

  it('rejects mutable trial or judge state from the case manifest', () => {
    const cases = [{ case_id: 'QAT-9001' }]
    expect(() => validateCasesManifest({ cases: [{ ...cases[0], generation: {} }] })).toThrow(/mutable/i)
    expect(validateCasesManifest({ cases })).toEqual(['QAT-9001'])
  })

  it('accepts an unrelated configured Jira ticket against the shared case catalog', async () => {
    const generic = { ...config, campaign_id: 'future-cohort', output_root: 'output/plan-quality/future-cohort', cases: ['QAT-9001'], canaries: [{ case_id: 'QAT-9001', lane: 'unified', trial: 1, attempt: 1 }] }
    const result = await readCampaignConfig({
      readFile: async path => path === '/cases.json' ? JSON.stringify({ cases: [{ case_id: 'QAT-9001' }] }) : JSON.stringify(generic),
    }, '/campaign.json', '/cases.json')
    expect(result).toMatchObject({ id: 'future-cohort', cases: ['QAT-9001'], lanes: ['unified'] })
  })

  it('rejects invalid or duplicate configured coordinates', async () => {
    for (const invalid of [
      { ...config, campaign_id: '../escape' },
      { ...config, cases: ['BCVE-6124', 'BCVE-6124'] },
      { ...config, lanes: { unified: { trials_required: 0 } } },
      { ...config, lanes: { unified: { trials_required: 1 } } },
      { ...config, lanes: { unified: { trials_required: 1, design_evidence: 'sometimes' } } },
      { ...config, canaries: [{ case_id: 'QAT-9001', lane: 'unified', trial: 1, attempt: 1 }] },
      { ...config, canaries: [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 0 }] },
    ]) await expect(readCampaignConfig({ readFile: async () => JSON.stringify(invalid) }, '/campaign.json')).rejects.toThrow(/campaign|case|trials/i)
  })

  it('defaults omitted historical_canaries to a frozen empty list', async () => {
    const result = await readCampaignConfig({ readFile: async () => JSON.stringify(config) }, '/campaign.json')
    expect(result.historicalCanaries).toEqual([])
    expect(Object.isFrozen(result.historicalCanaries)).toBe(true)
  })

  it('accepts one active canary and a disjoint historical list', async () => {
    const canaries = [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 3 }]
    const historical_canaries = [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }]
    const result = await readCampaignConfig({
      readFile: async () => JSON.stringify({ ...config, canaries, historical_canaries }),
    }, '/campaign.json')
    expect(result.canaries).toEqual(canaries)
    expect(result.historicalCanaries).toEqual(historical_canaries)
    expect(Object.isFrozen(result.historicalCanaries)).toBe(true)
    expect(Object.isFrozen(result.historicalCanaries[0])).toBe(true)
  })

  it('rejects overlapping canaries and historical_canaries', async () => {
    const overlap = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 3 }
    await expect(readCampaignConfig({
      readFile: async () => JSON.stringify({ ...config, canaries: [overlap], historical_canaries: [overlap] }),
    }, '/campaign.json')).rejects.toThrow(/historical|overlap|disjoint/i)
  })

  it('loads the minted dynamic-template-v5-replay campaign and sibling cases.json', async () => {
    const result = await readCampaignConfig({ readFile }, replayCampaignPath, casesPath)
    expect(result.id).toBe('dynamic-template-v5-replay')
    expect(result.cases).toEqual(['BCVE-6124', 'BCFR-4963', 'BCED-5432'])
    expect(result.modelPolicy.generator).toBe('dynamic-template-v5')
    expect(result.canaries).toEqual([])
    expect(result.stopGates).toEqual(['inputs-locked', 'per-trial-terminal'])
  })

  it('rejects historical attempt 0 or a foreign case or lane', async () => {
    const canaries = [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 3 }]
    for (const historical_canaries of [
      { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 },
      [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 0 }],
      [{ case_id: 'QAT-9001', lane: 'unified', trial: 1, attempt: 1 }],
      [{ case_id: 'BCVE-6124', lane: 'baseline', trial: 1, attempt: 1 }],
      [
        { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 },
        { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 },
      ],
    ]) {
      await expect(readCampaignConfig({
        readFile: async () => JSON.stringify({ ...config, canaries, historical_canaries }),
      }, '/campaign.json')).rejects.toThrow(/campaign|historical|invalid|unique|array/i)
    }
  })
})
