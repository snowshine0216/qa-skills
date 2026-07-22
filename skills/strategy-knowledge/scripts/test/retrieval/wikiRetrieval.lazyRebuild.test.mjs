import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../../lib/retrieval/wikiRetrieval.mjs'

function seedArticle(dir, type, slug, status = 'reviewed') {
  const body = `---
title: ${slug}
type: ${type}
tags: [${slug}]
source: "test/${slug}"
status: ${status}
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# ${slug}

Content about ${slug}.
`
  writeFileSync(join(dir, type, `${slug}.md`), body)
}

describe('wikiRetrieval lazy rebuild', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'wiki-lazy-'))
    mkdirSync(join(dir, 'domain'), { recursive: true })
    mkdirSync(join(dir, 'operational'), { recursive: true })
    seedArticle(dir, 'domain', 'login-flow')
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('rebuilds catalog on missing file and returns real results', async () => {
    expect(existsSync(join(dir, '_catalog.json'))).toBe(false)
    const result = await retrieve(dir, 'login')
    expect(existsSync(join(dir, '_catalog.json'))).toBe(true)
    expect(existsSync(join(dir, '_index.md'))).toBe(true)
    expect(result.articles.length).toBe(1)
    expect(result.articles[0].slug).toBe('login-flow')
    expect(result.warnings).not.toContain(expect.stringContaining('[catalog:missing]'))
  })

  it('rebuilds catalog when content_hash drifts, returns updated results', async () => {
    // Prime catalog from initial state
    await retrieve(dir, 'login')
    // Add a new article, simulating a user edit after catalog was written
    seedArticle(dir, 'operational', 'session-timeout')
    const result = await retrieve(dir, 'session')
    expect(result.articles.length).toBe(1)
    expect(result.articles[0].slug).toBe('session-timeout')
    // Warning string should not claim stale — rebuild made it fresh
    const staleWarning = result.warnings.find(w => w.startsWith('[catalog:stale]'))
    expect(staleWarning).toBeUndefined()
  })
})
