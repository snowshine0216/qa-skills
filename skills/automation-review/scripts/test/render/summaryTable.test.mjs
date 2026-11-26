import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { SUMMARY_HEADERS, handCell, notAssessedJobs, renderSummaryTable, summaryRows } from '../../lib/render/summaryTable.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticCases, syntheticSnapshots } from './fixtures/synthetic.mjs'

const rowsOf = (html) => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1])

describe('summary table', () => {
  it('has exactly the bot-contract columns', () => {
    expect(SUMMARY_HEADERS).toEqual(['Class', 'Job', 'Test IDs', 'Hand check', 'Action', 'Notes'])
    const html = renderSummaryTable(buildCards(syntheticCases(), ['ViewA']))
    expect(rowsOf(html)[0]).toBe('<th>Class</th><th>Job</th><th>Test IDs</th><th>Hand check</th><th>Action</th><th>Notes</th>')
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

  it('this run\'s hand check (handCheck, T18) wins over an earlier hand result in the Hand check column', () => {
    const [, a] = syntheticCases()
    const kase = { ...a, hand: { verdict: 'INCONCLUSIVE (fixture)', when: '2026-11-16' }, handCheck: { verdict: 'FAIL PRODUCT', when: '2026-11-19' } }
    expect(rowsOf(renderSummaryTable(buildCards([kase], ['ViewA'])))[1]).toContain('<td>TC1001_01</td><td>2026-11-19 FAIL PRODUCT</td>')
  })

  it('Action column: the case indicators after Hand check, a dash when nothing is needed (SPEC-actions F3)', () => {
    const [, a, b] = syntheticCases()
    const ind = (ticket, fix) => ({ ticket, fix, evidence: null })
    const nn = { state: 'not-needed' }
    const one = renderSummaryTable(buildCards([{ ...a, indicators: ind({ state: 'awaiting-approval' }, nn) }], ['ViewA']))
    expect(rowsOf(one)[1]).toContain('<td>TC1001_01</td><td></td><td>ticket: awaiting approval</td><td>')
    const none = renderSummaryTable(buildCards([{ ...b, indicators: ind(nn, nn) }], ['ViewA']))
    expect(rowsOf(none)[1]).toContain('<td>TC1001_02</td><td></td><td>—</td><td>')
  })

  it('escapes the hand verdict text', () => {
    const [, a] = syntheticCases()
    const html = renderSummaryTable(buildCards([{ ...a, hand: { verdict: 'BLOCKED (<owner> & stop)', when: '2026-11-17' } }], ['ViewA']))
    expect(html).toContain('<td>2026-11-17 BLOCKED (&lt;owner&gt; &amp; stop)</td>')
  })

  it('lists not-built / disabled / no-completed-build jobs as NOT ASSESSED rows after the NOT ASSESSED cards', () => {
    const cards = buildCards(syntheticCases(), ['ViewA'])
    const jobs = [
      { job: 'Off_WDIO', url: 'http://jenkins.test:8080/job/Off_WDIO/', notAssessedReason: 'disabled' },
      { job: 'New_WDIO', url: 'http://jenkins.test:8080/job/New_WDIO/', notAssessedReason: 'notbuilt' },
    ]
    const rows = rowsOf(renderSummaryTable(cards, jobs)).slice(1)
    expect(rows).toHaveLength(7)
    expect(rows[0]).toMatch(/^<td rowspan="7"><span class="badge"[^>]*>NOT ASSESSED<\/span><\/td>/)
    expect(rows[5]).toBe('<td><a href="http://jenkins.test:8080/job/Off_WDIO/" target="_blank">Off_WDIO</a></td><td>—</td><td></td><td></td><td>disabled</td>')
    expect(rows[6]).toBe('<td><a href="http://jenkins.test:8080/job/New_WDIO/" target="_blank">New_WDIO</a></td><td>—</td><td></td><td></td><td>notbuilt</td>')
  })

  it('a job row gets its own Class cell when the cards end with another class', () => {
    const [, a] = syntheticCases()
    const script = { ...a, decision: { class: 'SCRIPT', knownRef: null }, prose: { notes: 'x' } }
    const rows = rowsOf(renderSummaryTable(buildCards([script], ['ViewA']), [{ job: 'Off', url: 'javascript:alert(1)', notAssessedReason: 'disabled' }])).slice(1)
    expect(rows[1]).toMatch(/^<td><span class="badge"[^>]*>NOT ASSESSED<\/span><\/td><td>Off<\/td><td>—<\/td><td><\/td><td><\/td><td>disabled<\/td>$/)
  })

  it('notAssessedJobs: only not-assessed jobs with a reason and no card', () => {
    const cards = buildCards(syntheticCases(), ['ViewA'])
    const jobs = syntheticSnapshots()
    expect(notAssessedJobs(jobs, cards, syntheticCases()).map((j) => [j.job, j.notAssessedReason])).toEqual([['Off_WDIO', 'disabled']])
  })

  it('shows full ids, a dash for a job-level card, and the pending note', () => {
    const html = renderSummaryTable(buildCards(syntheticCases(), ['ViewA']))
    expect(html).toContain('<td>TC1001_01, TC1001_02, TC1001_03</td>')
    expect(html).toContain('Parent_MultiJob #9</a></td><td>—</td>')
    expect(html).toContain('<td>pending judgment <a href="#c2">c2</a></td>')
  })
})

describe('handCell', () => {
  it('names who gave a later verdict: a person, or the hand check of a later run (#1265)', () => {
    const one = (handCheck) => handCell({ cases: [{ tcId: 'TC1', handCheck }] })
    expect(one({ verdict: 'PASS', when: '2026-11-20', by: 'person' })).toBe('2026-11-20 PASS (reported by a person)')
    expect(one({ verdict: 'FAIL PRODUCT', when: '2026-11-24', by: 'hand', run: 'afternoon:2026-11-24' })).toBe('2026-11-24 FAIL PRODUCT (hand check of afternoon:2026-11-24)')
    expect(one({ verdict: 'FAIL PRODUCT', when: '2026-11-24' })).toBe('2026-11-24 FAIL PRODUCT')
  })
})
