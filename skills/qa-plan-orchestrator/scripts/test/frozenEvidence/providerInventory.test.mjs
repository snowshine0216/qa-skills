import { describe, expect, it } from 'vitest'
import { resolveFrozenProviderInventory, requireFrozenFamily } from '../../lib/frozenEvidence/phaseAdapters.mjs'

const runtime = {
  manifestPath: '/locked/manifest.json', manifestDigest: 'a'.repeat(64), featureId: 'BCVE-6124',
  lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z',
  families: {
    jira: { status: 'frozen', files: [{ target_path: 'context/jira_issue_BCVE-6124.md' }] },
    capability: { status: 'not_applicable', reason: 'not required' },
  },
}

describe('frozen provider inventory', () => {
  it('projects only materialized run-relative targets without reopening the manifest', () => {
    expect(resolveFrozenProviderInventory({ runDir: '/trial/run', runtime, family: 'jira' })).toEqual({
      family: 'jira', status: 'frozen', targetPaths: ['/trial/run/context/jira_issue_BCVE-6124.md'], runtime,
    })
  })

  it('fails closed when a required frozen family has no frozen selection', () => {
    expect(() => requireFrozenFamily({ runDir: '/trial/run', runtime, family: 'capability' }))
      .toThrow('FROZEN_EVIDENCE_GAP: capability')
  })
})
