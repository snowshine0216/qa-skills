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
  it('lets long values in card cells wrap', () => {
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.kv\{table-layout:fixed\}/)
    expect(extra).toMatch(/\.kv td\{overflow-wrap:anywhere\}/)
  })

  // Owner 2026-11-19 (after Checkpoint D): long hand verdicts widened the summary table past its
  // 1100px wrapper. The table must follow the screen width and wrap text instead of growing. Fixed
  // layout with set column widths keeps desktop columns whole (`anywhere` alone collapsed them at
  // Checkpoint B); at phone width each row stacks as a block (the class badge heads its group, the header row hides).
  it('keeps the summary table within the screen: fixed columns on desktop, wrapping on phones', () => {
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.sum\{table-layout:fixed\}/)
    expect(extra).toMatch(/\.sum th:nth-child\(1\)\{width:\d+%\}/)
    expect(extra).toMatch(/\.sum th:nth-child\(4\)\{width:\d+%\}/)
    expect(extra).toMatch(/\.sum td\{overflow-wrap:anywhere\}/)
    expect(extra).toMatch(/@media \(max-width:640px\)\{.*\.sum,\.sum tbody,\.sum tr,\.sum td\{display:block;width:auto\}/)
    expect(extra).toMatch(/\.sum tr:first-child\{display:none\}/)
    expect(extra).not.toMatch(/\.sum td\{overflow-wrap:break-word\}/)
  })

  // Probe at 390px (afternoon -13): long view URLs, card titles with unbroken job names, and the
  // badges those titles push right. Text anywhere in the page may wrap; a card title may shrink.
  it('lets page text wrap and card titles shrink beside their badge', () => {
    const extra = PAGE_STYLES.slice(STYLES.length)
    expect(extra).toMatch(/\.wrap\{overflow-wrap:break-word\}/)
    expect(extra).toMatch(/\.ch h3\{min-width:0\}/)
  })
})
