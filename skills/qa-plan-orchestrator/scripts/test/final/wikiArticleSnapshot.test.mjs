import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  extractArticleTitle,
  persistWikiArticleSnapshot,
  wikiArticleSnapshotPath,
} from '../../lib/final/wikiArticleSnapshot.mjs'

const ARTICLE = [
  '---',
  'title: Library SQL View Save Plan Recovery',
  'type: operational',
  'status: draft',
  '---',
  '',
  '# Library SQL View Save Plan Recovery',
  '',
  '- resume consumes the compiler output',
].join('\n')

let sandbox

afterEach(() => {
  if (sandbox) rmSync(sandbox, { recursive: true, force: true })
  sandbox = undefined
})

describe('extractArticleTitle', () => {
  it('prefers the frontmatter title', () => {
    expect(extractArticleTitle(ARTICLE)).toBe('Library SQL View Save Plan Recovery')
  })

  it('falls back to the first H1 when frontmatter has no title', () => {
    expect(extractArticleTitle('# Recovered article\n\nbody\n')).toBe('Recovered article')
  })
})

describe('persistWikiArticleSnapshot', () => {
  it('copies exact compiled bytes atomically and records sha/title', async () => {
    sandbox = mkdtempSync(join(tmpdir(), 'wiki-snapshot-'))
    const runDir = join(sandbox, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const articlePath = join(sandbox, 'knowledge', 'operational', 'library-sql-view.md')
    mkdirSync(join(sandbox, 'knowledge', 'operational'), { recursive: true })
    writeFileSync(articlePath, ARTICLE)

    const result = await persistWikiArticleSnapshot({
      runDir,
      featureId: 'BCIN-9122',
      articlePath,
    })

    const snapshotPath = wikiArticleSnapshotPath(runDir, 'BCIN-9122')
    const snapshotBytes = readFileSync(snapshotPath)
    const canonicalBytes = readFileSync(articlePath)
    expect(snapshotBytes.equals(canonicalBytes)).toBe(true)
    expect(result.article_snapshot_path).toBe('context/wiki_article_BCIN-9122.md')
    expect(result.article_sha256).toBe(createHash('sha256').update(canonicalBytes).digest('hex'))
    expect(result.article_title).toBe('Library SQL View Save Plan Recovery')
    expect(result.canonical_article_path).toBe(articlePath)
  })
})
