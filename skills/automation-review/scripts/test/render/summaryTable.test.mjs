import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { SUMMARY_HEADERS, renderSummaryTable, summaryRows } from '../../lib/render/summaryTable.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticCases } from './fixtures/synthetic.mjs'

const rowsOf = (html) => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1])

describe('summary table', () => {
  it('has exactly the bot-contract columns', () => {
    expect(SUMMARY_HEADERS).toEqual(['Class', 'Job', 'Test IDs', 'Hand check', 'Notes'])
    const html = renderSummaryTable(buildCards(syntheticCases(), ['ViewA']))
    expect(rowsOf(html)[0]).toBe('<th>Class</th><th>Job</th><th>Test IDs</th><th>Hand check</th><th>Notes</th>')
  })

  it('orders rows by contract class order and links each Notes cell to its card', () => {
    const cards = buildCards(exampleInput().cases, ['LibraryHome', 'ReportEditor'])
    expect(summaryRows(cards).map((r) => [r.cell, r.card.id])).toEqual([
      ['POSSIBLE PROD', 'c3'], ['SCRIPT', 'c1'], ['KNOWN (BCIN-10526)', 'c2'], ['NOT ASSESSED', 'c4'],
    ])
    const html = renderSummaryTable(cards)
    expect(html).toContain('<td><a href="https://ci.example.test/job/LibraryHomePage_WDIO/812/" target="_blank">LibraryHomePage_WDIO #812</a></td><td>TC99187_04</td><td></td>')
    expect(html).toContain('<a href="#c3">c3</a>')
    expect(html).toMatchSnapshot()
  })

  it('row-spans the Class cell across consecutive rows of the same class', () => {
    const rows = rowsOf(renderSummaryTable(buildCards(syntheticCases(), ['ViewA']))).slice(1)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatch(/^<td rowspan="5"><span class="badge"[^>]*>NOT ASSESSED<\/span><\/td><td>/)
    expect(rows.slice(1).every((r) => !r.includes('class="badge"'))).toBe(true)
  })

  it('Hand check column: YYYY-MM-DD <verdict> from the attached hand result, empty otherwise', () => {
    const [, a, b, c, ...rest] = syntheticCases()
    const withHand = (kase, verdict, when) => ({ ...kase, hand: { verdict, when, source: 'hand-file' } })
    const single = renderSummaryTable(buildCards([withHand(rest[0], 'INCONCLUSIVE (fixture)', '2026-11-17')], ['ViewA']))
    expect(rowsOf(single)[1]).toContain('</a></td><td>TC1002</td><td>2026-11-17 INCONCLUSIVE (fixture)</td><td>')
    const cluster = renderSummaryTable(buildCards([withHand(a, 'PASS', '2026-11-16'), b, withHand(c, 'FAIL SCRIPT', '2026-11-17')], ['ViewA']))
    expect(rowsOf(cluster)[1]).toContain('<td>TC1001_01, TC1001_02, TC1001_03</td><td>TC1001_01: 2026-11-16 PASS; TC1001_03: 2026-11-17 FAIL SCRIPT</td>')
    const none = renderSummaryTable(buildCards([b], ['ViewA']))
    expect(rowsOf(none)[1]).toContain('<td>TC1001_02</td><td></td>')
  })

  it('escapes the hand verdict text', () => {
    const [, a] = syntheticCases()
    const html = renderSummaryTable(buildCards([{ ...a, hand: { verdict: 'BLOCKED (<owner> & stop)', when: '2026-11-17' } }], ['ViewA']))
    expect(html).toContain('<td>2026-11-17 BLOCKED (&lt;owner&gt; &amp; stop)</td>')
  })

  it('shows full ids, a dash for a job-level card, and the pending note', () => {
    const html = renderSummaryTable(buildCards(syntheticCases(), ['ViewA']))
    expect(html).toContain('<td>TC1001_01, TC1001_02, TC1001_03</td>')
    expect(html).toContain('Parent_MultiJob #9</a></td><td>—</td>')
    expect(html).toContain('<td>pending judgment <a href="#c2">c2</a></td>')
  })
})
