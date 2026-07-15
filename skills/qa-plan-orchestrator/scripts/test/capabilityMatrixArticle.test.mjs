import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const ARTICLE = resolve(REPO_ROOT, 'knowledge', 'domain', 'capability-matrix-advanced-sort.md')

describe('capability-matrix-advanced-sort article (criteria 1-4)', () => {
  const raw = readFileSync(ARTICLE, 'utf8')

  it('has valid domain frontmatter with the capability-matrix tag and draft|reviewed status', () => {
    const fm = raw.split('---')[1]
    expect(fm).toMatch(/type:\s*domain/)
    expect(fm).toMatch(/tags:.*capability-matrix/)
    // Reconciled with the 3-feature consolidation, which advanced the article to
    // `status: reviewed`. The machine block must survive that promotion; the status
    // itself is not reverted merely to satisfy the pre-consolidation assertion.
    expect(fm).toMatch(/status:\s*(draft|reviewed)/)
    expect(fm).toMatch(/created_at:/)
    expect(fm).toMatch(/updated_at:/)
  })

  it('has a machine-liftable "## Capability matrix" fenced block enumerating the required dimensions', () => {
    const section = raw.split('## Capability matrix')[1] || ''
    const fenced = (section.match(/```[\s\S]*?```/) || [''])[0]
    expect(fenced).toContain('id: metric-data-type')
    for (const v of ['Integer', 'Long', 'Float', 'Double', 'Big Decimal', 'Date', 'DateTime', 'Time', 'Text', 'HTML']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toMatch(/axes:\s*rows\|columns/)
    expect(fenced).toContain('id: grid-metric-position')
    expect(fenced).toContain('id: object-type')
    for (const v of ['derived metric', 'metric (OP)', 'derived attribute', 'custom group', 'multi-form attribute', 'consolidation']) {
      expect(fenced).toContain(v)
    }
    expect(fenced).toContain('id: hierarchical-variant')
    expect(fenced).toContain('id: xfunc-mode')
    expect(fenced).toContain('id: platform-leg')
    expect(fenced).toMatch(/source:/)
  })

  it('every stanza value is "|"-separated with NO ";" anywhere in the fenced block', () => {
    const section = raw.split('## Capability matrix')[1] || ''
    const fenced = (section.match(/```[\s\S]*?```/) || [''])[0]
    expect(fenced.includes(';')).toBe(false)
  })

  it('cites legacy sources and references NO golden fixture (criterion 3)', () => {
    expect(raw).toMatch(/KB236004|KB8453|KB220151|www2\.strategy\.com\/producthelp/)
    expect(raw).toMatch(/verified:/)
    expect(raw).not.toMatch(/goldens\//)
    expect(raw).not.toMatch(/BCIN-8337\.xmind/)
    expect(raw).not.toMatch(/qa_plan_final\.md/)
  })

  it('has no NUL bytes (criterion 4)', () => {
    expect(raw.includes('\u0000')).toBe(false)
  })
})
