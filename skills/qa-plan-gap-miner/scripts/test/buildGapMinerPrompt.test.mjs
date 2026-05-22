// skills/qa-plan-gap-miner/scripts/test/buildGapMinerPrompt.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildGapMinerPrompt } from '../lib/buildGapMinerPrompt.mjs'

const TOKENS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'forbidden-tokens.txt'),
  'utf8'
)
  .split('\n')
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'))

const CTX = {
  issueKey: 'X-1',
  planMarkdown: 'plan body',
  defectsMarkdown: 'defects body',
  ledgerMarkdown: 'ledger body',
  existingPatterns: [{ pattern_id: 'xf_existing', status: 'published' }],
  outputFile: '/tmp/gap_findings.json',
}

describe('buildGapMinerPrompt (AC-P1-2)', () => {
  it('embeds the §5.4 schema, verdict table, and "no markdown fences" instruction', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toMatch(/gap_findings\.json/)
    expect(out).toMatch(/"verdict":/)
    expect(out).toMatch(/reinforce_additive/)
    expect(out).toMatch(/reinforce_mutating/)
    expect(out).toMatch(/non_gaps/)
    expect(out).toMatch(/no commentary, no markdown fences/i)
  })

  it('embeds plan / defects / ledger as feature data', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toContain('plan body')
    expect(out).toContain('defects body')
    expect(out).toContain('ledger body')
  })

  it('lists existing pattern ids + statuses for dedup awareness', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toContain('xf_existing')
    expect(out).toContain('published')
  })

  it('template (no user data) carries no forbidden token', () => {
    const empty = { ...CTX, planMarkdown: '', defectsMarkdown: '', ledgerMarkdown: '', existingPatterns: [] }
    const out = buildGapMinerPrompt(empty).toLowerCase()
    for (const tok of TOKENS) expect(out).not.toContain(tok)
  })

  it('adversarial: user-provided planMarkdown CAN contain a forbidden token (data, not template)', () => {
    const out = buildGapMinerPrompt({ ...CTX, planMarkdown: 'personal view stuff' })
    expect(out).toContain('personal view')
  })
})
