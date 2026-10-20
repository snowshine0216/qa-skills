import { describe, it, expect } from 'vitest'
import {
  buildCompilePrompt,
  validateAndPrepareArticle,
  truncateRawContent,
  buildSlug,
  whitelistFrontmatter,
} from '../../lib/compile/compilePromptBuilder.mjs'

describe('buildCompilePrompt', () => {
  it('embeds source, runKey, raw content, ISO timestamp, and catalog wikilink hints', () => {
    const prompt = buildCompilePrompt(
      'qa-browser-test',
      'BCIN-2681',
      'lessons body here',
      ['session-recovery', 'login-flow'],
      '2026-04-18T10:00:00Z',
    )
    expect(prompt).toContain('qa-browser-test/BCIN-2681')
    expect(prompt).toContain('2026-04-18T10:00:00Z')
    expect(prompt).toContain('lessons body here')
    expect(prompt).toContain('- session-recovery')
    expect(prompt).toContain('- login-flow')
    expect(prompt).toContain('IMPORTANT: Output ONLY the markdown file')
  })
})

describe('validateAndPrepareArticle', () => {
  const validMd = `---\ntitle: Foo\ntype: operational\ntags: [login]\nsource: x/Y\nsource_files: []\ncreated_at: 2026-04-18T10:00:00Z\nupdated_at: 2026-04-18T10:00:00Z\nstatus: draft\n---\n\n# Foo\n\nbody`

  it('accepts a well-formed article and returns frontmatter+body', () => {
    const r = validateAndPrepareArticle(validMd)
    expect(r.ok).toBe(true)
    expect(r.frontmatter.title).toBe('Foo')
    expect(r.body).toContain('# Foo')
  })

  it('rejects missing frontmatter', () => {
    const r = validateAndPrepareArticle('# no fm')
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/frontmatter/i)
  })

  it('rejects invalid type', () => {
    const bad = validMd.replace('type: operational', 'type: bogus')
    const r = validateAndPrepareArticle(bad)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Invalid type/)
  })
})

describe('truncateRawContent', () => {
  it('returns input unchanged when under the word limit', () => {
    const small = 'one two three'
    expect(truncateRawContent(small)).toBe(small)
  })
  it('truncates oversized inputs with a marker', () => {
    const big = Array.from({ length: 7000 }, (_, i) => `w${i}`).join(' ')
    const out = truncateRawContent(big)
    expect(out).toContain('[... truncated ...]')
    expect(out.length).toBeLessThan(big.length)
  })
})

describe('buildSlug', () => {
  it('lowercases, hyphenates, and appends runKey', () => {
    expect(buildSlug('Login Flow Patterns!', 'BCIN-2681')).toBe('login-flow-patterns-BCIN-2681')
    // T13-07: an RCA revision run path stays one flat slug.
    expect(buildSlug('Stale cache key', 'QAC-90001/1000001')).toBe('stale-cache-key-QAC-90001-1000001')
  })
})

describe('whitelistFrontmatter', () => {
  it('preserves optional source_history array', () => {
    const fm = {
      title: 'X', type: 'operational', tags: [], source: 'a/B-1',
      source_history: ['a/B-1', 'b/C-2'],
    }
    const clean = whitelistFrontmatter(fm)
    expect(clean.source_history).toEqual(['a/B-1', 'b/C-2'])
  })
})

describe('buildCompilePrompt — shared USAGE_REPORTING_INSTRUCTION', () => {
  it('appends the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildCompilePrompt('qa-browser-test', 'BCIN-2681', 'raw body', [], '2026-04-19T00:00:00Z')
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
    expect(prompt).toMatch(/output_tokens:/)
  })
})
