// lib/tests/wiki-retrieval.minScore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

describe('loadRelevantKnowledge: minScore pass-through + exposed fields', () => {
  let tmpDir
  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'facade-minscore-'))
    mkdirSync(join(tmpDir, 'operational'), { recursive: true })
    writeFileSync(join(tmpDir, 'operational', 'hit.md'),
      `---\ntitle: Prompt Import\ntype: operational\ntags: [prompt, import]\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
    writeFileSync(join(tmpDir, 'operational', 'miss.md'),
      `---\ntitle: Language\ntype: operational\ntags: [i18n]\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\nbody`)
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify({
      schema_version: 1, content_hash: 'h', entries: [
        { slug: 'hit', title: 'Prompt Import', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt import', body_path: 'operational/hit.md' },
        { slug: 'miss', title: 'Language', type: 'operational', tags: ['i18n'], status: 'reviewed', search_text: 'language', body_path: 'operational/miss.md' },
      ],
    }))
  })
  afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

  it('passes minScore through to retrieve', async () => {
    const res = await loadRelevantKnowledge({ knowledgeDir: tmpDir, queryTexts: ['prompt', 'import', 'i18n'], minScore: 6 })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('hit')
    expect(slugs).not.toContain('miss')
  })

  it('surfaces rejectedArticles + score + matchedTerms on the facade return', async () => {
    const res = await loadRelevantKnowledge({ knowledgeDir: tmpDir, queryTexts: ['prompt', 'import', 'i18n'], minScore: 6 })
    expect(res.rejectedArticles).toBeDefined()
    expect(res.rejectedArticles.some(r => r.slug === 'miss')).toBe(true)
    expect(res.articles[0].score).toBeGreaterThan(0)
    expect(res.articles[0].matchedTerms).toBeDefined()
  })
})
