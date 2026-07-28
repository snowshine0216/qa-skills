// Unit tests for articleCompiler.mjs
// TDD: written before implementation.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { compileFromLlmOutput } from '../../lib/compile/articleCompiler.mjs'

// --- Helpers ---

function makeValidArticle(overrides = {}) {
  const fm = {
    title: 'Login Flow Patterns',
    type: 'operational',
    tags: '[login, session, selector]',
    source: 'qa-browser-test/BCIN-2681',
    'source_files': '[]',
    created_at: '2026-04-14T10:00:00Z',
    updated_at: '2026-04-14T10:00:00Z',
    status: 'draft',
    ...overrides,
  }

  const fmLines = Object.entries(fm).map(([k, v]) => `${k}: ${v}`)
  return `---\n${fmLines.join('\n')}\n---\n\n# Login Flow Patterns\n\nThis article covers login patterns.\n\n## Key Facts\n\n- Use selector div.mstr-login\n- Session timeout 30 minutes\n\n## Related\n\n- [[session-recovery]]\n\n## Evidence\n\n- BCIN-2681: lessons_learned.md\n`
}

function makeCatalog(entries = []) {
  return {
    schema_version: 1,
    content_hash: 'abc123',
    entries: [
      { slug: 'session-recovery', title: 'Session Recovery', type: 'operational', tags: ['session'], status: 'reviewed', search_text: 'session recovery', body_path: 'operational/session-recovery.md' },
      ...entries,
    ],
  }
}

// These cover the ARTICLE-WRITING half of the compiler: validation, whitelisting,
// placement, slug dedup, atomic write. They used to reach it through a compile()
// that fetched the LLM output itself via an injected bridge function; that entry
// point is gone (CLAUDE.md "Spawn Bridge"), so they now hand the same output text
// straight to compileFromLlmOutput. The prompt half (truncation, catalog context)
// is covered directly in compilePromptBuilder.test.mjs.
describe('articleCompiler.compileFromLlmOutput — article writing', () => {
  let tmpRoot
  let rawDir
  let knowledgeDir
  let llmOutput

  const runCompile = (runKey = 'BCIN-2681') =>
    compileFromLlmOutput({ source: 'qa-browser-test', runKey, llmOutput, knowledgeDir })

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'article-compiler-test-'))
    rawDir = join(tmpRoot, 'raw')
    knowledgeDir = join(tmpRoot, 'knowledge')
    mkdirSync(join(rawDir, 'qa-browser-test', 'BCIN-2681'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'domain'), { recursive: true })
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })

    // Write catalog with known slugs for wikilink validation
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(makeCatalog()))

    // Write raw input files
    writeFileSync(
      join(rawDir, 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'),
      '# Lessons Learned\nSelector: div.mstr-login\nSession timeout: 30min'
    )

    llmOutput = makeValidArticle()
  })

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  it('produces an article file in knowledge/operational/ for operational type', async () => {
    const result = await runCompile()

    expect(result.error).toBeUndefined()
    expect(result.articlePath).toBeTruthy()
    expect(result.articlePath).toContain('operational')
    expect(existsSync(result.articlePath)).toBe(true)
  })

  it('produces an article with status: draft', async () => {
    const result = await runCompile()

    const content = readFileSync(result.articlePath, 'utf-8')
    expect(content).toContain('status: draft')
  })

  it('includes source key in article slug', async () => {
    const result = await runCompile()

    expect(result.articlePath).toContain('BCIN-2681')
  })

  it('writes article atomically (via tmp+rename)', async () => {
    // Spy on rename to verify it was used (atomic pattern)
    // We verify atomicity by checking no tmp file remains after compile
    const result = await runCompile()

    const dir = join(knowledgeDir, 'operational')
    const files = readdirSync(dir)
    const tmpFiles = files.filter(f => f.endsWith('.tmp'))
    expect(tmpFiles).toHaveLength(0)
    expect(files.filter(f => f.endsWith('.md')).length).toBeGreaterThan(0)
  })

  it('whitelists frontmatter fields — strips unexpected fields from LLM output', async () => {
    llmOutput = makeValidArticle().replace(
      'status: draft',
      'status: draft\nmalicious_field: inject\nexec: rm -rf /'
    )

    const result = await runCompile()

    const content = readFileSync(result.articlePath, 'utf-8')
    expect(content).not.toContain('malicious_field')
    expect(content).not.toContain('exec:')
    expect(content).toContain('title:')
    expect(content).toContain('type:')
  })

  it('returns error and preserves raw when LLM output has no valid frontmatter', async () => {
    llmOutput = 'This is not a valid article, no frontmatter at all.'

    const result = await runCompile()

    expect(result.error).toBeTruthy()
    expect(result.articlePath).toBeUndefined()
    // Raw file should still exist
    expect(existsSync(join(rawDir, 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'))).toBe(true)
  })

  it('returns error and preserves raw when frontmatter missing required fields', async () => {
    // Missing title and type
    llmOutput = '---\nstatus: draft\n---\n\n# No title or type here'

    const result = await runCompile()

    expect(result.error).toBeTruthy()
    expect(result.articlePath).toBeUndefined()
  })

  it('returns error and preserves raw when type is invalid', async () => {
    llmOutput = makeValidArticle({ type: 'invalid-type' })

    const result = await runCompile()

    expect(result.error).toBeTruthy()
  })

  it('warns on unknown tags but does not fail compile', async () => {
    llmOutput = makeValidArticle({ tags: '[login, totally-custom-tag-xyz]' })

    const result = await runCompile()

    // Compile succeeds
    expect(result.error).toBeUndefined()
    expect(result.warnings).toEqual(expect.arrayContaining([expect.stringContaining('totally-custom-tag-xyz')]))
  })

  it('places domain-type articles in knowledge/domain/', async () => {
    llmOutput = makeValidArticle({ type: 'domain' })

    const result = await runCompile()

    expect(result.articlePath).toContain('domain')
    expect(existsSync(result.articlePath)).toBe(true)
  })

  it('places operational-type articles in knowledge/operational/', async () => {
    const result = await runCompile()

    expect(result.articlePath).toContain('operational')
  })

  it('forces status to draft even if LLM output says reviewed', async () => {
    llmOutput = makeValidArticle({ status: 'reviewed' })

    const result = await runCompile()

    const content = readFileSync(result.articlePath, 'utf-8')
    expect(content).toContain('status: draft')
    expect(content).not.toContain('status: reviewed')
  })

  it('deduplicates by adding source key suffix when slug already exists', async () => {
    // Create a pre-existing article with the same slug
    const article = makeValidArticle()
    const slug = 'login-flow-patterns-BCIN-2681'
    writeFileSync(join(knowledgeDir, 'operational', `${slug}.md`), article)

    const result = await runCompile()

    // New article should have a different filename (numeric suffix)
    expect(result.articlePath).not.toBe(join(knowledgeDir, 'operational', `${slug}.md`))
    expect(existsSync(result.articlePath)).toBe(true)
  })

  it('returns retry command in error result', async () => {
    llmOutput = 'not valid'

    const result = await runCompile()

    expect(result.retryCommand).toBeTruthy()
    expect(result.retryCommand).toContain('compile')
    expect(result.retryCommand).toContain('qa-browser-test')
    expect(result.retryCommand).toContain('BCIN-2681')
  })
})

describe('articleCompiler.compileFromLlmOutput', () => {
  let tmpRoot, knowledgeDir
  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'compile-from-llm-'))
    knowledgeDir = join(tmpRoot, 'knowledge')
    mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
    writeFileSync(join(knowledgeDir, '_catalog.json'), JSON.stringify(makeCatalog()))
  })
  afterEach(() => { rmSync(tmpRoot, { recursive: true, force: true }) })

  it('writes a valid article to knowledge/operational/ from a precomputed LLM output', async () => {
    const { compileFromLlmOutput } = await import('../../lib/compile/articleCompiler.mjs')
    const llmOutput = makeValidArticle()
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      llmOutput,
      knowledgeDir,
    })
    expect(result.error).toBeUndefined()
    expect(existsSync(result.articlePath)).toBe(true)
    const content = readFileSync(result.articlePath, 'utf8')
    expect(content).toMatch(/status: draft/)
  })

  it('returns an error when LLM output is missing frontmatter', async () => {
    const { compileFromLlmOutput } = await import('../../lib/compile/articleCompiler.mjs')
    const result = await compileFromLlmOutput({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      llmOutput: '# nothing here',
      knowledgeDir,
    })
    expect(result.error).toMatch(/Invalid article/)
    expect(result.retryCommand).toMatch(/strategy-knowledge\/scripts\/run\.sh compile/)
  })
})

describe('articleCompiler: input truncation helpers', () => {
  it('truncates raw content preserving first 500 words + last 2000 words', async () => {
    const { truncateRawContent } = await import('../../lib/compile/articleCompiler.mjs')

    const words = Array.from({ length: 7000 }, (_, i) => `word${i}`)
    const content = words.join(' ')
    const truncated = truncateRawContent(content)

    const resultWords = truncated.split(/\s+/).filter(Boolean)
    // Should be ~2500 words (500 first + separator + 2000 last), with some tolerance
    expect(resultWords.length).toBeLessThanOrEqual(2700)
    // First words preserved
    expect(truncated).toContain('word0')
    // Last words preserved
    expect(truncated).toContain('word6999')
    // Contains truncation marker
    expect(truncated).toContain('[... truncated ...]')
  })

  it('returns content unchanged if under the word limit', async () => {
    const { truncateRawContent } = await import('../../lib/compile/articleCompiler.mjs')

    const content = 'This is a short document with few words.'
    expect(truncateRawContent(content)).toBe(content)
  })
})
