import { describe, expect, it } from 'vitest'
import { readCampaignConfig, validateCasesManifest } from '../../lib/campaign/campaignConfig.mjs'

const config = {
  campaign_id: 'golden-backtest-v1', output_root: 'output/plan-quality/golden-backtest-v1',
  cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: { cutoff_clean: { trials_required: 3 }, design_shadow: { trials_required: 1 } },
  answer_sets: { golden_root: 'benchmarks/knowledge-corpus/candidates', defects_root: 'fixtures/defects' },
  model_policy: { orchestrator: { model: 'gpt-5.6-sol', effort: 'high' } }, stop_gates: ['inputs-locked', 'trial-terminal'],
}

const canonicalConfig = {
  ...config,
  campaign_id: 'golden-backtest-v2',
  output_root: 'output/plan-quality/golden-backtest-v2',
  cases: ['BCVE-6124'],
  lanes: { canonical: { trials_required: 1, design_evidence: 'required' } },
}

describe('campaign config', () => {
  it('reads an immutable campaign contract with three cases and the approved lanes', async () => {
    const result = await readCampaignConfig({ readFile: async path => path === '/cases.json' ? JSON.stringify({ cases: config.cases.map(case_id => ({ case_id })) }) : JSON.stringify(config) }, '/campaign.json', '/cases.json')
    expect(result).toMatchObject({ id: 'golden-backtest-v1', outputRoot: config.output_root, cases: config.cases, lanes: ['cutoff_clean', 'design_shadow'] })
    expect(result.laneTrialCount('cutoff_clean')).toBe(3)
    expect(result.laneTrialCount('design_shadow')).toBe(1)
    expect(Object.isFrozen(result.modelPolicy.orchestrator)).toBe(true)
  })

  it('rejects mutable trial or judge state from the case manifest', () => {
    const threeCases = [{ case_id: 'BCVE-6124' }, { case_id: 'BCFR-4963' }, { case_id: 'BCED-5432' }]
    expect(() => validateCasesManifest({ cases: [{ ...threeCases[0], generation: {} }, ...threeCases.slice(1)] })).toThrow(/mutable/i)
    expect(validateCasesManifest({ cases: threeCases })).toEqual(['BCVE-6124', 'BCFR-4963', 'BCED-5432'])
  })

  it('rejects coordinates outside the exact approved cohort and bound case manifest', async () => {
    const invalidLane = { ...config, lanes: { ...config.lanes, exploratory: { trials_required: 1 } } }
    await expect(readCampaignConfig({ readFile: async () => JSON.stringify(invalidLane) }, '/campaign.json')).rejects.toThrow(/invalid campaign/i)
    const reorderedManifest = { cases: ['BCFR-4963', 'BCVE-6124', 'BCED-5432'].map(case_id => ({ case_id })) }
    await expect(readCampaignConfig({ readFile: async path => path === '/cases.json' ? JSON.stringify(reorderedManifest) : JSON.stringify(config) }, '/campaign.json', '/cases.json')).rejects.toThrow(/approved cohort/i)
  })

  it('accepts the immutable one-case canonical reset contract against the shared case catalog', async () => {
    const result = await readCampaignConfig({
      readFile: async path => path === '/cases.json'
        ? JSON.stringify({ cases: config.cases.map(case_id => ({ case_id })) })
        : JSON.stringify(canonicalConfig),
    }, '/campaign.json', '/cases.json')

    expect(result).toMatchObject({
      id: 'golden-backtest-v2',
      cases: ['BCVE-6124'],
      lanes: ['canonical'],
      laneContracts: { canonical: { trials_required: 1, design_evidence: 'required' } },
    })
    expect(result.laneTrialCount('canonical')).toBe(1)
  })

  it('rejects a canonical reset that does not require design evidence', async () => {
    const invalid = { ...canonicalConfig, lanes: { canonical: { trials_required: 1 } } }
    await expect(readCampaignConfig({ readFile: async () => JSON.stringify(invalid) }, '/campaign.json')).rejects.toThrow(/design evidence|campaign contract/i)
  })
})
