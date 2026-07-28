// Integration test: end-to-end pipeline
// Writes articles → reindex → retrieve → list → verify results.
// Also covers Phase 2: collect → compile (with stub bridge) → reindex → retrieve.
// Uses real modules (no mocks) against a temp knowledge directory.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCatalog } from '../lib/catalog/catalogBuilder.mjs'
import { renderIndex } from '../lib/catalog/indexRenderer.mjs'
import { retrieve } from '../lib/retrieval/wikiRetrieval.mjs'
import { resolveWikilinks } from '../lib/retrieval/wikilinkResolver.mjs'
import { collect } from '../lib/ingest/rawCollector.mjs'
import { compileFromLlmOutput } from '../lib/compile/articleCompiler.mjs'

describe('integration: reindex → retrieve pipeline', () => {
  let knowledgeDir

  beforeAll(async () => {
    knowledgeDir = mkdtempSync(join(tmpdir(), 'sk-integration-'))
    mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })

    // Write two domain articles with wikilinks
    writeFileSync(join(knowledgeDir, 'domain', 'login-flow.md'), `---
title: Login Flow
type: domain
tags: [login, authentication]
source: "qa-plan-orchestrator/BCIN-100"
status: reviewed
created_at: "2026-04-14T10:00:00Z"
updated_at: "2026-04-14T10:00:00Z"
---

# Login Flow

The login flow starts at /api/auth/login with username and password.

## Key Facts

- POST /api/auth/login returns JSESSIONID cookie
- Session timeout is 30 minutes
- See [[session-recovery]] for handling expired sessions

## Evidence

- BCIN-100: login flow documented from browser test
`)

    writeFileSync(join(knowledgeDir, 'operational', 'session-recovery.md'), `---
title: Session Recovery
type: operational
tags: [session, login, selector]
source: "qa-browser-test/BCIN-100"
status: draft
created_at: "2026-04-14T10:00:00Z"
updated_at: "2026-04-14T10:00:00Z"
---

# Session Recovery

When a session expires, the browser shows a modal dialog.

## Key Facts

- Selector: div.mstr-session-expired-dialog
- Recovery: catch 401, re-authenticate, retry
- See [[login-flow]] for initial authentication

## Evidence

- BCIN-100: session recovery patterns from browser test
`)

    // Write a deprecated article (should be excluded from default retrieval)
    writeFileSync(join(knowledgeDir, 'domain', 'old-login.md'), `---
title: Old Login Flow (Deprecated)
type: domain
tags: [login]
status: deprecated
created_at: "2026-01-01T00:00:00Z"
updated_at: "2026-04-14T10:00:00Z"
---

# Old Login Flow

This login flow is no longer used.
`)

    // Run reindex
    const { catalog, warnings } = await buildCatalog(knowledgeDir)
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
    writeFileSync(join(knowledgeDir, '_index.md'), renderIndex(catalog))
  })

  afterAll(() => {
    rmSync(knowledgeDir, { recursive: true })
  })

  it('builds catalog with correct schema and entries', () => {
    const catalog = JSON.parse(readFileSync(join(knowledgeDir, '_catalog.json'), 'utf-8'))
    expect(catalog.schema_version).toBe(1)
    expect(catalog.content_hash).toBeTruthy()
    expect(catalog.entries).toHaveLength(3)
  })

  it('renders index with all entries', () => {
    const index = readFileSync(join(knowledgeDir, '_index.md'), 'utf-8')
    expect(index).toContain('[[login-flow]]')
    expect(index).toContain('[[session-recovery]]')
    expect(index).toContain('[[old-login]]')
    expect(index).toContain('3 articles indexed')
  })

  it('retrieve finds matching articles by keyword', async () => {
    const { articles } = await retrieve(knowledgeDir, 'login authentication')
    expect(articles.length).toBeGreaterThan(0)
    expect(articles[0].title).toBe('Login Flow')
  })

  it('retrieve excludes deprecated by default', async () => {
    const { articles } = await retrieve(knowledgeDir, 'login')
    const titles = articles.map(a => a.title)
    expect(titles).not.toContain('Old Login Flow (Deprecated)')
    expect(titles).toContain('Login Flow')
  })

  it('retrieve filters by type', async () => {
    const { articles } = await retrieve(knowledgeDir, 'session login', { type: 'operational' })
    const types = articles.map(a => a.type)
    expect(types.every(t => t === 'operational')).toBe(true)
    expect(articles[0].title).toBe('Session Recovery')
  })

  it('wikilinks resolve correctly against catalog', () => {
    const catalog = JSON.parse(readFileSync(join(knowledgeDir, '_catalog.json'), 'utf-8'))
    const body = 'Check [[login-flow]] and [[session-recovery]] and [[nonexistent]]'
    const { resolved, broken } = resolveWikilinks(body, catalog)
    expect(resolved).toContain('login-flow')
    expect(resolved).toContain('session-recovery')
    expect(broken).toContain('nonexistent')
  })

  it('writes retrieval telemetry log', async () => {
    await retrieve(knowledgeDir, 'session timeout')
    const logPath = join(knowledgeDir, '_retrieval.log.jsonl')
    expect(existsSync(logPath)).toBe(true)
    const lines = readFileSync(logPath, 'utf-8').trim().split('\n')
    expect(lines.length).toBeGreaterThan(0)
    const entry = JSON.parse(lines[lines.length - 1])
    expect(entry).toHaveProperty('query', 'session timeout')
    expect(entry).toHaveProperty('result_count')
    expect(entry).toHaveProperty('timestamp')
  })
})

describe('integration: Phase 2 collect → compile → reindex → retrieve', () => {
  let tmpRoot
  let outputDir
  let knowledgeDir

  const STUB_ARTICLE = `---
title: Browser Test Lessons
type: operational
tags: [login, selector, session]
source: qa-browser-test/BCIN-5000
source_files: []
created_at: 2026-04-14T10:00:00Z
updated_at: 2026-04-14T10:00:00Z
status: draft
---

# Browser Test Lessons

Key operational patterns discovered during BCIN-5000 test execution.

## Key Facts

- Selector: div.mstr-login-form
- Session timeout: 30 minutes
- Cookie: JSESSIONID

## Related

## Evidence

- BCIN-5000: lessons_learned.md
`

  beforeAll(async () => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'sk-phase2-integration-'))
    outputDir = join(tmpRoot, 'output')
    knowledgeDir = join(tmpRoot, 'knowledge')

    // Set up directories
    mkdirSync(join(outputDir, 'qa-browser-test', 'BCIN-5000'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'raw'), { recursive: true })

    // Write source run files
    writeFileSync(
      join(outputDir, 'qa-browser-test', 'BCIN-5000', 'lessons_learned.md'),
      '# Lessons Learned\nSelector: div.mstr-login-form\nSession timeout: 30 min'
    )
    writeFileSync(
      join(outputDir, 'qa-browser-test', 'BCIN-5000', 'test_progress.md'),
      '# Test Progress\n5 scenarios passed'
    )

    // Seed catalog so wikilinks work
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify({
      schema_version: 1,
      content_hash: 'seed',
      entries: [],
    }))
  })

  afterAll(() => {
    rmSync(tmpRoot, { recursive: true, force: true })
  })

  it('collect: copies output files into knowledge/raw/', async () => {
    const rawDir = join(knowledgeDir, 'raw')
    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-5000', rawDir)

    expect(result.warnings).toHaveLength(0)
    expect(result.collected.length).toBeGreaterThanOrEqual(2)
    expect(existsSync(join(rawDir, 'qa-browser-test', 'BCIN-5000', 'lessons_learned.md'))).toBe(true)
    expect(existsSync(join(rawDir, 'qa-browser-test', 'BCIN-5000', 'test_progress.md'))).toBe(true)
  })

  it('compile: produces a wiki article with status:draft', async () => {
    // STUB_ARTICLE stands in for the qa-wiki-compiler subagent's output — the
    // pipeline's LLM step, which the orchestrating agent dispatches.
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test', runKey: 'BCIN-5000', llmOutput: STUB_ARTICLE, knowledgeDir,
    })

    expect(result.error).toBeUndefined()
    expect(result.articlePath).toBeTruthy()
    expect(existsSync(result.articlePath)).toBe(true)

    const content = readFileSync(result.articlePath, 'utf-8')
    expect(content).toContain('status: draft')
    expect(content).toContain('BCIN-5000')
  })

  it('reindex: finds the compiled article in catalog', async () => {
    const { catalog } = await buildCatalog(knowledgeDir)
    expect(catalog.entries.length).toBeGreaterThan(0)

    const compiled = catalog.entries.find(e => e.slug.includes('BCIN-5000'))
    expect(compiled).toBeTruthy()
    expect(compiled.status).toBe('draft')
    expect(compiled.type).toBe('operational')
  })

  it('retrieve: returns compiled article matching query', async () => {
    // First build and write the catalog
    const { catalog } = await buildCatalog(knowledgeDir)
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(catalog, null, 2))

    const { articles, warnings } = await retrieve(knowledgeDir, 'login selector session browser')
    const found = articles.find(a => a.slug.includes('BCIN-5000'))
    expect(found).toBeTruthy()
    expect(found.status).toBe('draft')
  })

  it('full pipeline: collect raw exists, compiled article exists, catalog updated', async () => {
    const rawDir = join(knowledgeDir, 'raw')

    // Verify raw file is there
    expect(existsSync(join(rawDir, 'qa-browser-test', 'BCIN-5000', 'lessons_learned.md'))).toBe(true)

    // Verify article was written
    const operationalDir = join(knowledgeDir, 'operational')
    const articles = readdirSync(operationalDir)
    const compiledArticle = articles.find(f => f.includes('BCIN-5000'))
    expect(compiledArticle).toBeTruthy()

    // Verify catalog is up to date
    const catalog = JSON.parse(readFileSync(join(knowledgeDir, '_catalog.json'), 'utf-8'))
    expect(catalog.entries.some(e => e.slug.includes('BCIN-5000'))).toBe(true)
  })
})
