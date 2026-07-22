import { describe, it, expect } from 'vitest'
import { buildFuseCompilePrompt } from '../../lib/fuse/fusePromptBuilder.mjs'

const target = {
  slug: 'banner-patterns-BCIN-2681',
  title: 'Schedule banner patterns',
  type: 'operational',
  tags: ['banner', 'schedule'],
  source: 'qa-browser-test/BCIN-2681',
}

const existingArticle = `---
title: Schedule banner patterns
type: operational
tags: [banner, schedule]
source: qa-browser-test/BCIN-2681
created_at: 2026-04-18T00:00:00Z
updated_at: 2026-04-18T00:00:00Z
status: draft
---

Summary.

## Key Facts
- Fact 1
`

describe('buildFuseCompilePrompt', () => {
  it('includes both articles verbatim under clearly labelled sections', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: '### File: raw.md\n\nNEW FACTS',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toContain('## Existing article')
    expect(prompt).toContain(existingArticle)
    expect(prompt).toContain('NEW FACTS')
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
  })

  it('instructs the compiler to preserve created_at and bump updated_at', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: '',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/preserve.*created_at/i)
    expect(prompt).toMatch(/updated_at.*2026-04-19T00:00:00Z/)
  })

  it('demands the target slug/title stay stable', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toContain(target.title)
  })

  it('requires source_history to list both sources on cross-source merges', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-plan-orchestrator/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/source_history/)
    expect(prompt).toContain('qa-plan-orchestrator/BCIN-2681')
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
  })

  it('explicitly forbids dropping Key Facts', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toMatch(/do not drop .*key facts/i)
  })

  it('appends the USAGE_REPORTING_INSTRUCTION so the cost tracker can parse token counts', () => {
    const prompt = buildFuseCompilePrompt({
      existingArticle,
      newRawContent: 'x',
      target,
      source: 'qa-browser-test/BCIN-2681',
      runKey: 'BCIN-2681',
      nowIso: '2026-04-19T00:00:00Z',
    })
    expect(prompt).toContain('## Usage reporting (REQUIRED)')
  })
})
