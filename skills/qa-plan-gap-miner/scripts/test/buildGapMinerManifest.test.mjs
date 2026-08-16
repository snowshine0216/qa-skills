// skills/qa-plan-gap-miner/scripts/test/buildGapMinerManifest.test.mjs
import { describe, it, expect } from 'vitest'
import { buildGapMinerManifest } from '../lib/buildGapMinerManifest.mjs'

describe('buildGapMinerManifest (AC-P1-1)', () => {
  it('returns the canonical spawn manifest shape with one request', () => {
    const m = buildGapMinerManifest({
      issueKey: 'X-1',
      outputFile: '/r/gap_findings.json',
      prompt: 'PROMPT',
    })
    expect(m).toEqual({
      requests: [{
        dispatch: {
          agentName: 'qa-gap-analyzer',
          args: {
            label: 'gap-miner-X-1',
            task: 'PROMPT',
            output_file: '/r/gap_findings.json',
            output_format: 'json',
          },
        },
      }],
    })
  })

  it('omits a top-level model field (driven by .agent.md)', () => {
    const m = buildGapMinerManifest({ issueKey: 'X-1', outputFile: 'o', prompt: 'P' })
    expect(m.requests[0].dispatch).not.toHaveProperty('model')
    expect(m.requests[0].dispatch.args).not.toHaveProperty('model')
  })

  it('does not mutate input ctx (FP)', () => {
    const ctx = { issueKey: 'X-1', outputFile: 'o', prompt: 'P' }
    const before = JSON.stringify(ctx)
    buildGapMinerManifest(ctx)
    expect(JSON.stringify(ctx)).toBe(before)
  })
})
