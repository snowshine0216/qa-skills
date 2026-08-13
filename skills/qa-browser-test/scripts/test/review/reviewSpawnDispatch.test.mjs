// Unit tests for review/reviewSpawnDispatch.mjs's pure core,
// buildReviewSpawnManifest — the orchestrator manifest for one reviewer dispatch.
// Extracted from review/reviewStage.mjs's runReview, where it was an object literal
// inline in the I/O and the agent name was spelled separately here and in the spawn
// event's audit record.
import { describe, it, expect } from 'vitest'
import { buildReviewSpawnManifest } from '../../lib/review/reviewSpawnDispatch.mjs'

const manifestFor = (overrides = {}) => buildReviewSpawnManifest({
  prompt: '# QA Test Review\n\nrubrics here', outputFile: '/runs/r1/review_result.md', ...overrides,
})

describe('buildReviewSpawnManifest', () => {
  it('emits exactly one request, in the dispatch shape the orchestrator dispatches', () => {
    const manifest = manifestFor()
    expect(manifest.requests).toHaveLength(1)
    expect(Object.keys(manifest.requests[0])).toEqual(['dispatch'])
    expect(manifest.requests[0]).not.toHaveProperty('openclaw')
  })

  it('names qa-test-reviewer as the agent', () => {
    // The agent whose .agent.md carries the qualitative-only clause —
    // agentTestReviewerQualitativeOnlyClause.test.mjs pins the clause itself.
    expect(manifestFor().requests[0].dispatch.agentName).toBe('qa-test-reviewer')
  })

  it('carries the prompt as the task, unmodified', () => {
    const prompt = '# QA Test Review\n\n```json\n{"scores":{}}\n```'
    expect(manifestFor({ prompt }).requests[0].dispatch.args.task).toBe(prompt)
  })

  it('routes output to the caller-supplied file, as markdown', () => {
    const args = manifestFor({ outputFile: '/somewhere/else.md' }).requests[0].dispatch.args
    expect(args.output_file).toBe('/somewhere/else.md')
    expect(args.output_format).toBe('markdown')
  })

  it('labels the request test-plan-review', () => {
    expect(manifestFor().requests[0].dispatch.args.label).toBe('test-plan-review')
  })

  it('embeds no artifact path of its own — every path comes from the caller', () => {
    // The review-result artifact names live only in shardedReviewStage.mjs
    // (repositoryBoundary.test.mjs's ALLOWLIST). Proven by construction: with a
    // caller-supplied path that names no artifact, nothing in the manifest does.
    const serialized = JSON.stringify(manifestFor({ prompt: 'p', outputFile: '/tmp/OUT' }))
    expect(serialized).not.toContain('review_result')
    expect(serialized).not.toContain('test_progress')
  })

  it('sets exactly the four args the reviewer contract defines, and no more', () => {
    expect(Object.keys(manifestFor().requests[0].dispatch.args).sort())
      .toEqual(['label', 'output_file', 'output_format', 'task'])
  })

  it('returns a fresh object each call — no shared mutable manifest', () => {
    const a = manifestFor()
    const b = manifestFor()
    expect(a).not.toBe(b)
    expect(a.requests[0]).not.toBe(b.requests[0])
  })
})
