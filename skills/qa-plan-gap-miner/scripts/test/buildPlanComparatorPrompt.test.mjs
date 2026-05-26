import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildPlanComparatorPrompt } from '../lib/buildPlanComparatorPrompt.mjs'

const TOKENS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'forbidden-tokens.txt'),
  'utf8'
).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))

const CTX = {
  labelA: 'BCED-4819',
  labelB: 'copy-group-plan',
  planAMarkdown: 'plan A body',
  planBMarkdown: 'plan B body',
  outputFile: '/tmp/plan_comparison.json',
}

describe('buildPlanComparatorPrompt', () => {
  it('embeds schema, output file path, and labels', () => {
    const out = buildPlanComparatorPrompt(CTX)
    expect(out).toMatch(/plan_comparison\.json/)
    expect(out).toContain('BCED-4819')
    expect(out).toContain('copy-group-plan')
    expect(out).toMatch(/missing_scenarios/)
    expect(out).toMatch(/already_covered/)
    expect(out).toMatch(/skipped_in_reference/)
  })

  it('explicitly forbids silent cherry-picking and markdown fences', () => {
    const out = buildPlanComparatorPrompt(CTX)
    expect(out).toMatch(/cherry-picking/i)
    expect(out).toMatch(/no commentary, no markdown fences/i)
  })

  it('embeds both plan bodies as feature data', () => {
    const out = buildPlanComparatorPrompt(CTX)
    expect(out).toContain('plan A body')
    expect(out).toContain('plan B body')
  })

  it('describes the verdict semantics', () => {
    const out = buildPlanComparatorPrompt(CTX)
    expect(out).toMatch(/partially_covered/)
    expect(out).toMatch(/mechanism/i)
  })

  it('template (no user data) carries no forbidden token', () => {
    // Use the same semantics as forbiddenTokenScanner.compileToken:
    //   bare token  → case-insensitive substring on a lowercased line
    //   \b...\b     → case-insensitive whole-word regex on the raw line
    const SIGIL = '\\b'
    const empty = { ...CTX, planAMarkdown: '', planBMarkdown: '' }
    const out = buildPlanComparatorPrompt(empty)
    const outLower = out.toLowerCase()
    for (const tok of TOKENS) {
      if (tok.startsWith(SIGIL) && tok.endsWith(SIGIL) && tok.length > 2 * SIGIL.length) {
        const inner = tok.slice(2, tok.length - 2)
        const escaped = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const rx = new RegExp(`\\b${escaped}\\b`, 'i')
        expect(out, `forbidden word-token '${tok}' appeared in template`).not.toMatch(rx)
      } else {
        expect(outLower, `forbidden substring '${tok}' appeared in template`).not.toContain(tok.toLowerCase())
      }
    }
  })
})
