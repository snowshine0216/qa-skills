// skills/qa-artifact-map/scripts/test/buildSummarizerManifest.test.mjs
import { describe, it, expect } from 'vitest'
import { buildSummarizerManifest } from '../lib/buildSummarizerManifest.mjs'

describe('buildSummarizerManifest', () => {
  it('returns the canonical spawn manifest shape with one request', () => {
    const m = buildSummarizerManifest({
      issueKey: 'X-1',
      outputFile: '/r/.qa-artifact-map-narrative.json',
      prompt: 'PROMPT',
    })
    expect(m).toEqual({
      requests: [{
        dispatch: {
          agentName: 'qa-artifact-map-summarizer',
          args: {
            label: 'artifact-map-summary-X-1',
            task: 'PROMPT',
            output_file: '/r/.qa-artifact-map-narrative.json',
            output_format: 'json',
          },
        },
      }],
    })
  })

  it('omits a top-level model field (driven by .agent.md)', () => {
    const m = buildSummarizerManifest({ issueKey: 'X-1', outputFile: 'o', prompt: 'P' })
    expect(m.requests[0].dispatch).not.toHaveProperty('model')
    expect(m.requests[0].dispatch.args).not.toHaveProperty('model')
  })

  it('does not mutate input ctx (FP)', () => {
    const ctx = { issueKey: 'X-1', outputFile: 'o', prompt: 'P' }
    const before = JSON.stringify(ctx)
    buildSummarizerManifest(ctx)
    expect(JSON.stringify(ctx)).toBe(before)
  })
})
