import { describe, expect, it } from 'vitest'
import { campaignPaths } from '../../lib/campaign/campaignPaths.mjs'

describe('campaignPaths', () => {
  it('keeps every attempt-owned location isolated by case lane trial and attempt', () => {
    const paths = campaignPaths('/out', { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 2, attempt: 3 })
    expect(paths.workspace).toBe('/out/workspaces/BCVE-6124/cutoff_clean/trial-2/attempt-3')
    expect(paths.trial).toBe('/out/trials/BCVE-6124/cutoff_clean/trial-2/attempt-3')
    expect(paths.semantic).toBe('/out/semantic-judges/BCVE-6124/cutoff_clean/trial-2/attempt-3')
    expect(paths.reconciliation).toBe('/out/reconciliation/BCVE-6124/cutoff_clean/trial-2/attempt-3.json')
  })

  it('rejects incomplete or traversal-bearing identities at the exported path boundary', () => {
    for (const identity of [{ case_id: '../escape', lane: 'cutoff_clean', trial: 1, attempt: 1 }, { case_id: 'BCVE-6124', lane: '.', trial: 1, attempt: 1 }, { case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 0, attempt: 1 }]) {
      expect(() => campaignPaths('/out', identity)).toThrow(/identity|segment/i)
    }
  })
})
