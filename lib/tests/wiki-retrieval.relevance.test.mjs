import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = JSON.parse(readFileSync(join(here, 'fixtures/wiki-retrieval-bcin-8194.json'), 'utf8'))
const tempDirs = []

function seedCorpus() {
  const knowledgeDir = mkdtempSync(join(tmpdir(), 'wiki-relevance-'))
  tempDirs.push(knowledgeDir)
  mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
  const entries = fixture.entries.map((entry) => {
    const bodyPath = `operational/${entry.slug}.md`
    writeFileSync(join(knowledgeDir, bodyPath), [
      '---',
      `title: ${entry.title}`,
      'type: operational',
      `tags: [${entry.tags.join(', ')}]`,
      `source: ${entry.source || 'manual'}`,
      'status: reviewed',
      'created_at: "2026-07-01T00:00:00Z"',
      'updated_at: "2026-07-01T00:00:00Z"',
      '---',
      '',
      entry.search_text,
    ].join('\n'))
    return { ...entry, type: 'operational', status: 'reviewed', body_path: bodyPath }
  })
  writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({ schema_version: 1, content_hash: 'fixture', entries }))
  return knowledgeDir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('BCIN-8194 wiki relevance corpus', () => {
  it('selects substantive matches, penalizes same-feature output, and audits every rejection', async () => {
    const result = await loadRelevantKnowledge({
      knowledgeDir: seedCorpus(),
      queryTexts: [fixture.query],
      featureId: fixture.featureId,
      limit: 5,
    })

    expect(result.articles.map(({ slug }) => slug)).toEqual(fixture.expectedSelected)
    expect(result.rejectedArticles.map(({ slug }) => slug).sort()).toEqual([...fixture.expectedRejected].sort())
    expect(result.rejectedArticles.every(({ reason }) => reason === 'no_substantive_overlap')).toBe(true)
    expect(result.articles[1].scoreAdjustments).toEqual([
      expect.objectContaining({ code: 'same_feature_prior_output' }),
    ])
  })
})
