import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileFromLlmOutput } from '../lib/articleCompiler.mjs'

function seedKnowledge(dir) {
  mkdirSync(join(dir, 'operational'), { recursive: true })
  writeFileSync(join(dir, 'operational', 'existing-BCIN-2681.md'),
    `---\ntitle: Existing\ntype: operational\ntags: [banner]\nsource: qa-browser-test/BCIN-2681\ncreated_at: 2026-04-18T00:00:00Z\nupdated_at: 2026-04-18T00:00:00Z\nstatus: draft\n---\n\nBody.\n`)
  writeFileSync(join(dir, '_catalog.json'), JSON.stringify({
    schema_version: 1,
    content_hash: 'x',
    entries: [{
      slug: 'existing-BCIN-2681',
      title: 'Existing',
      type: 'operational',
      tags: ['banner'],
      source: 'qa-browser-test/BCIN-2681',
    }],
  }))
}

describe('compileFromLlmOutput merge signal', () => {
  it('returns needsFuse when same-source match exists; does NOT overwrite the existing article', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'compile-merge-'))
    seedKnowledge(dir)
    const newLlm = `---\ntitle: Freshly-chosen title\ntype: operational\ntags: [banner, schedule]\nsource: qa-browser-test/BCIN-2681\nsource_files: []\ncreated_at: 2026-04-19T00:00:00Z\nupdated_at: 2026-04-19T00:00:00Z\nstatus: draft\n---\n\nNew body.\n\n## Key Facts\n- New fact A\n`
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test', runKey: 'BCIN-2681', llmOutput: newLlm, knowledgeDir: dir,
    })
    expect(result.needsFuse).toBe(true)
    expect(result.target.slug).toBe('existing-BCIN-2681')
    expect(result.existingArticle).toContain('title: Existing')
    expect(result.proposedFrontmatter).toBeDefined()
    rmSync(dir, { recursive: true, force: true })
  })
})
