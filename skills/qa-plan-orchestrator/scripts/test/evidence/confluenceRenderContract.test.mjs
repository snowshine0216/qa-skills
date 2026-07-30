import { describe, expect, it } from 'vitest'
import {
  CONFLUENCE_FETCH_PROTOCOL,
  TEXT_RENDER_SIGNATURE,
  isTextRenderArtifact,
} from '../../lib/evidence/confluenceRenderContract.mjs'

describe('isTextRenderArtifact — check 3.1', () => {
  it('rejects a body containing typescriptwide1800', () => {
    expect(isTextRenderArtifact('## Data model\n\ntypescriptwide1800\n\nThe registry is keyed by id.')).toBe(true)
  })

  it('rejects every language tag the signature enumerates', () => {
    for (const tag of ['typescript', 'tsx', 'js', 'jsx', 'json', 'bash', 'java', 'python', 'xml', 'sql']) {
      expect(isTextRenderArtifact(`intro\n${tag}wide1200\ntail`)).toBe(true)
    }
  })

  it('accepts a properly fetched markdown body with a real fenced block', () => {
    const body = ['# Design', '', '```typescript', 'interface Registry { id: string }', '```', ''].join('\n')
    expect(isTextRenderArtifact(body)).toBe(false)
  })

  it('does not fire on the token appearing inside a sentence about this defect', () => {
    expect(isTextRenderArtifact('The text render collapses blocks to typescriptwide1800 tokens.')).toBe(false)
  })

  it('does not fire on a language tag with no width', () => {
    expect(isTextRenderArtifact('typescriptwide')).toBe(false)
  })

  it('treats an absent body as not-a-text-render rather than throwing', () => {
    expect(isTextRenderArtifact(undefined)).toBe(false)
    expect(isTextRenderArtifact(null)).toBe(false)
    expect(isTextRenderArtifact('')).toBe(false)
  })

  it('is repeatable — the shared regex carries no lastIndex state', () => {
    const body = 'jsonwide900'
    expect(isTextRenderArtifact(body)).toBe(true)
    expect(isTextRenderArtifact(body)).toBe(true)
    expect(TEXT_RENDER_SIGNATURE.test(body)).toBe(true)
  })
})

describe('CONFLUENCE_FETCH_PROTOCOL — what the agent is actually told', () => {
  it('mandates --format markdown', () => {
    expect(CONFLUENCE_FETCH_PROTOCOL).toContain('--format markdown')
  })

  it('quotes the same signature the check uses, so the two cannot drift', () => {
    expect(CONFLUENCE_FETCH_PROTOCOL).toContain(TEXT_RENDER_SIGNATURE.source)
  })

  it('tells the agent to reject and re-fetch rather than write the collapsed body', () => {
    expect(CONFLUENCE_FETCH_PROTOCOL).toMatch(/REJECT it, do not write it to disk, and re-fetch/)
  })

  it('gives a named degraded outcome for a re-fetch that still collapses', () => {
    expect(CONFLUENCE_FETCH_PROTOCOL).toContain('FETCH_DEGRADED:')
  })
})
