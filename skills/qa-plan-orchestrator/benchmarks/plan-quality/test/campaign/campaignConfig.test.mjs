import { describe, expect, it } from 'vitest'
import { readCampaignConfig, validateCasesManifest } from '../../lib/campaign/campaignConfig.mjs'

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
})
