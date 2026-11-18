import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { parseReviewHtml } from '../../../../harness-scorecard/scripts/lib/readers/grok/reviewHtml.mjs'
import { renderRun } from '../../lib/render/renderRun.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const TRIAGE = { 'POSSIBLE PROD': 'possible-prod', SCRIPT: 'script', IMAGE: 'image', ENV: 'env', KNOWN: 'known', 'NOT ASSESSED': 'not-assessed' }
const isJobLevel = (c) => c.tcId === `${c.job}#job`

const expectedEntries = (summary) =>
  summary.cases.map((c) => ({ tc: isJobLevel(c) ? `JOB:${c.job}` : c.tcId, triage: TRIAGE[c.class], job: c.job, build: c.build }))

describe('renderRun', () => {
  it('renders the example run: valid summary, sha256 of the page, clean self-check', () => {
    const out = renderRun(exampleInput())
    expect(out.errors).toEqual([])
    expect(out.ok).toBe(true)
    expect(validateRunSummary(out.summary).ok).toBe(true)
    expect(out.summary.rendered).toEqual({ html: 'report.html', sha256: sha256(out.html) })
    expect(out.summary.quality).toMatchObject({ placeholders: 0, casesTotal: 4, casesFullyResolved: 2 })
    expect(out.cards).toHaveLength(4)
  })

  it('renders the synthetic MultiJob run with every failed job carded', () => {
    const out = renderRun(syntheticInput())
    expect(out.errors).toEqual([])
    expect(out.summary.counts).toEqual({ overall: 7, passed: 1, failed: 2, unstable: 1, notAssessed: 2, running: 1 })
    expect(out.html).toContain('at &lt;Jasmine&gt;')
  })

  it('stops on a placeholder outside <pre> (no summary)', () => {
    const input = exampleInput()
    const cases = input.cases.map((c) => (c.tcId === 'BCIN-152_01' ? { ...c, prose: { ...c.prose, notes: 'Open <object-guid> first' } } : c))
    const out = renderRun({ ...input, cases })
    expect(out.ok).toBe(false)
    expect(out.summary).toBe(null)
    expect(out.errors.join('\n')).toMatch(/self-check: 1 placeholder/)
  })

  it('stops when the summary does not validate', () => {
    const input = syntheticInput()
    const out = renderRun({ ...input, run: { ...input.run, gather: { ...input.run.gather, childBuilds: [] } } })
    expect(out.ok).toBe(false)
    expect(out.errors.some((e) => e.startsWith('summary: '))).toBe(true)
  })
})

describe('parser round trip (harness-scorecard review-page reader)', () => {
  it.each([
    ['example run', exampleInput],
    ['synthetic MultiJob run', syntheticInput],
  ])('reads every summary row of the %s without warnings', (_, make) => {
    const out = renderRun(make())
    const parsed = parseReviewHtml(out.html, { fileName: 'afternoon-review-2026-11-20.html' })
    expect(parsed.ok).toBe(true)
    expect(parsed.warnings).toEqual([])
    expect(parsed.entries.map(({ tc, triage, job, build }) => ({ tc, triage, job, build })))
      .toEqual(expect.arrayContaining(expectedEntries(out.summary)))
    expect(parsed.entries).toHaveLength(expectedEntries(out.summary).length)
    expect(parsed.counts).toMatchObject({ jobs: out.summary.counts.overall, passed: out.summary.counts.passed, failed: out.summary.counts.failed, notAssessed: out.summary.counts.notAssessed })
  })
})
