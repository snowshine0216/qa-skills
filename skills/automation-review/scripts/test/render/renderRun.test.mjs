import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { parseReviewHtml } from '../../../../harness-scorecard/scripts/lib/readers/grok/reviewHtml.mjs'
import { renderRun } from '../../lib/render/renderRun.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'
import { PNG_1X1, imagesOf, shotCase } from './fixtures/shots.mjs'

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

describe('renderRun with Spectre shots (T10)', () => {
  const withShots = () => {
    const input = syntheticInput()
    const a = shotCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_01', signature: 'aaaa1111' })
    const b = shotCase({ job: 'Unstable_WDIO', n: 5, tcId: 'BCIN-5_01', signature: 'cccc3333' })
    const cases = input.cases.map((c) => (c.tcId === a.tcId ? a : c.tcId === b.tcId ? b : c))
    return { ...input, cases, images: imagesOf([a, b], BIG_PNG) }
  }
  // PNG signature + 20 KB: each embedded copy is ~27 KB of base64.
  const BIG_PNG = Buffer.concat([PNG_1X1, Buffer.alloc(20 * 1024)])
  const uriBytes = `data:image/png;base64,${BIG_PNG.toString('base64')}`.length

  it('embeds the three images per screenshot case and reports the visual numbers', () => {
    const out = renderRun(withShots())
    expect(out.ok).toBe(true)
    expect(out.html.match(/class="thumb"/g)).toHaveLength(6)
    expect(out.html.match(/class="lb"/g)).toHaveLength(6)
    expect(out.summary.quality).toMatchObject({ visualCases: 2, visualCasesWithShots: 2 })
    expect(out.html).not.toContain('<script')
  })

  it('past the page cap drops full-size copies (last card first), then thumbs, noting each drop', () => {
    const full = renderRun(withShots())
    const cap = Buffer.byteLength(full.html) - 2 * uriBytes
    const lightboxOnly = renderRun({ ...withShots(), pageCapBytes: cap })
    const kept = [...lightboxOnly.html.matchAll(/class="lb" id="(c\d+)_/g)].map((m) => m[1])
    const firstShotCard = /class="lb" id="(c\d+)_/.exec(full.html)[1]
    expect(kept.length).toBeGreaterThan(0)
    expect(kept.length).toBeLessThan(6)
    expect(kept.filter((id) => id === firstShotCard)).toHaveLength(3)
    expect(lightboxOnly.html.match(/class="thumb"/g)).toHaveLength(6)
    expect(Buffer.byteLength(lightboxOnly.html)).toBeLessThanOrEqual(cap)
    expect(lightboxOnly.html).toContain('Full-size copies of baseline, test, diff dropped (page size cap 25 MB); open the Spectre link.')
    const none = renderRun({ ...withShots(), pageCapBytes: 1 })
    expect(none.html).not.toMatch(/class="(thumb|lb)"/)
    expect(none.html.match(/Images baseline, test, diff dropped/g)).toHaveLength(2)
    expect(none.summary.quality).toMatchObject({ visualCases: 2, visualCasesWithShots: 2 })
  })
})
