import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAGE_STYLES, STYLES } from '../../lib/render/styles.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REF = join(process.env.HOME ?? '', 'Work/qa-runs/review-html/afternoon-review-2026-10-26-ref.html')
const COMMITTED = readFileSync(join(HERE, 'fixtures/ref-style.css'), 'utf8')

const refStyle = () => /<style>([\s\S]*?)<\/style>/.exec(readFileSync(REF, 'utf8'))[1]

describe('styles.css', () => {
  it('is the ref <style> block verbatim (the ref page when present, else the committed copy)', () => {
    const expected = existsSync(REF) ? refStyle() : COMMITTED
    expect(STYLES).toBe(expected)
  })

  it.runIf(existsSync(REF))('the committed copy matches the ref page', () => {
    expect(COMMITTED).toBe(refStyle())
  })
})

// Owner 2026-11-18 (Checkpoint A): the ref overflows at phone width and on long console paths.
describe('PAGE_STYLES', () => {
  it('is the verbatim ref block followed by the two owner-approved overrides', () => {
    expect(PAGE_STYLES.startsWith(STYLES)).toBe(true)
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.sumwrap\{overflow-x:auto/)
    expect(extra).toMatch(/pre\{overflow-wrap:anywhere\}/)
  })

  // T10 review: long job names and spec paths in card fields still widened a 390px page to 678px.
  // Checkpoint B: `anywhere` shrank table min-content so desktop columns broke mid-word ("Han d chec k").
  // Card field tables are fixed-layout and may break anywhere; the summary table only breaks on overflow.
  it('lets long values in card and summary cells wrap without collapsing desktop columns', () => {
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.kv\{table-layout:fixed\}/)
    expect(extra).toMatch(/\.kv td\{overflow-wrap:anywhere\}/)
    expect(extra).toMatch(/\.sum td\{overflow-wrap:break-word\}/)
    expect(extra).not.toMatch(/\.sum td[^{]*\{overflow-wrap:anywhere/)
  })

  // Probe at 390px (afternoon -13): long view URLs, card titles with unbroken job names, and the
  // badges those titles push right. Text anywhere in the page may wrap; a card title may shrink.
  it('lets page text wrap and card titles shrink beside their badge', () => {
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.wrap\{overflow-wrap:break-word\}/)
    expect(extra).toMatch(/\.ch h3\{min-width:0\}/)
  })
})
