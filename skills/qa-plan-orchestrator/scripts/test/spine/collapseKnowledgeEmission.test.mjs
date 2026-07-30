import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { emitCollapseKnowledgeArticles, resolveKnowledgeDir } from '../../lib/spine/collapseKnowledgeEmission.mjs'
import { collapseArticleSlug } from '../../lib/spine/collapseKnowledgeArticle.mjs'

const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

const decision = (extra = {}) => ({
  verdict: 'accept', rationale: 'because', evidence_refs: ['CT10'],
  decided_by: 'bill', decided_at: '2026-07-30T00:00:00.000Z', ...extra,
})

describe('resolveKnowledgeDir', () => {
  it('honours the KNOWLEDGE_DIR injection point', () => {
    expect(resolveKnowledgeDir({ KNOWLEDGE_DIR: '/tmp/kb' })).toBe('/tmp/kb')
  })

  it('defaults to the repo-root knowledge/ directory — the same one lib/wiki-retrieval.mjs auto-discovers', () => {
    expect(resolveKnowledgeDir({})).toMatch(/[/\\]knowledge$/)
  })
})

describe('emitCollapseKnowledgeArticles', () => {
  it('writes nothing when nothing was just decided', async () => {
    const knowledgeDir = tempDir('collapse-kb-')
    const written = await emitCollapseKnowledgeArticles({
      featureId: 'BCIN-1', justDecided: {}, proposals: [], env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(written).toEqual([])
    expect(existsSync(join(knowledgeDir, 'domain'))).toBe(false)
  })

  it('writes one article per decided key, under knowledge/domain/', async () => {
    const knowledgeDir = tempDir('collapse-kb-')
    const written = await emitCollapseKnowledgeArticles({
      featureId: 'BCIN-1',
      justDecided: { 'd:c': decision() },
      proposals: [],
      env: { KNOWLEDGE_DIR: knowledgeDir },
    })
    expect(written).toHaveLength(1)
    const path = join(knowledgeDir, 'domain', `${collapseArticleSlug('d:c')}.md`)
    expect(written[0]).toBe(path)
    expect(readFileSync(path, 'utf8')).toContain('ACCEPTED')
  })

  it('is idempotent — re-emitting the same decision overwrites rather than duplicating', async () => {
    const knowledgeDir = tempDir('collapse-kb-')
    await emitCollapseKnowledgeArticles({ featureId: 'BCIN-1', justDecided: { 'd:c': decision() }, proposals: [], env: { KNOWLEDGE_DIR: knowledgeDir } })
    const second = await emitCollapseKnowledgeArticles({ featureId: 'BCIN-1', justDecided: { 'd:c': decision({ decided_by: 'alice' }) }, proposals: [], env: { KNOWLEDGE_DIR: knowledgeDir } })
    const path = second[0]
    expect(readFileSync(path, 'utf8')).toContain('alice')
  })
})

describe('6.6 — the emitted article is retrievable by phase-0 knowledge retrieval on a DIFFERENT feature key', () => {
  it('is found by retrieve() once written, with no manual reindex step', async () => {
    const knowledgeDir = tempDir('collapse-kb-')
    await emitCollapseKnowledgeArticles({
      featureId: 'BCIN-8194',
      justDecided: {
        'subscription-localization-strings:localization-string': decision({
          verdict: 'reject', rationale: 'each client reads a distinct message id, not a shared string',
        }),
      },
      proposals: [],
      env: { KNOWLEDGE_DIR: knowledgeDir },
    })

    // A DIFFERENT feature's phase-0 retrieval, querying by the surface/dimension
    // terms it would plausibly search on — not by the originating feature key.
    const { retrieve } = await import('../../../../strategy-knowledge/scripts/lib/retrieval/wikiRetrieval.mjs')
    const result = await retrieve(knowledgeDir, 'subscription-localization-strings collapse', { type: 'domain' })

    expect(result.warnings).toEqual([])
    expect(result.articles.map((a) => a.slug)).toContain(
      'collapse-subscription-localization-strings-localization-string',
    )
  })

  it('self-heals a catalog written before the article existed (no separate reindex call is required)', async () => {
    const knowledgeDir = tempDir('collapse-kb-')
    const { retrieve } = await import('../../../../strategy-knowledge/scripts/lib/retrieval/wikiRetrieval.mjs')
    // First retrieval with an empty knowledge dir builds an (empty) catalog.
    await retrieve(knowledgeDir, 'anything')

    await emitCollapseKnowledgeArticles({
      featureId: 'BCIN-1', justDecided: { 'd:c': decision() }, proposals: [], env: { KNOWLEDGE_DIR: knowledgeDir },
    })

    const result = await retrieve(knowledgeDir, 'collapse')
    expect(result.articles.map((a) => a.slug)).toContain('collapse-d-c')
  })
})
