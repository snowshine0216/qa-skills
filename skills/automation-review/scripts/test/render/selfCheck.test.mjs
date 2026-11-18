import { describe, it, expect } from 'vitest'
import { buildCards } from '../../lib/render/cards.mjs'
import { countJobs, renderCounts, summaryJobs } from '../../lib/render/counts.mjs'
import { countPlaceholders, countsMismatch, resolution, selfCheck, uncoveredJobs } from '../../lib/render/selfCheck.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { loadSummary } from '../../../../../lib/qa-review/tests/fixtures/exampleRun.mjs'
import { syntheticCases, syntheticRun, syntheticSnapshots } from './fixtures/synthetic.mjs'
import { imagesOf, shotCase } from './fixtures/shots.mjs'
import { planShots } from '../../lib/render/shotPlan.mjs'

const jobs = () => summaryJobs(syntheticSnapshots(), syntheticRun().gather.childBuilds)
const counts = () => countJobs(jobs(), syntheticCases())
const page = (body) => `<html><body>${renderCounts(counts())}${body}</body></html>`

describe('countPlaceholders', () => {
  it('counts escaped angle placeholders and {{…}} outside <pre>', () => {
    expect(countPlaceholders('<p>open &lt;object-guid&gt; then {{steps}}</p>')).toBe(2)
  })

  it('exempts raw console text inside <pre>', () => {
    expect(countPlaceholders('<pre>at &lt;Jasmine&gt;\nUserContext.&lt;anonymous&gt; {{x}}</pre><p>ok</p>')).toBe(0)
  })
})

describe('selfCheck', () => {
  const cards = buildCards(syntheticCases(), ['ViewA'])
  const input = (body) => ({ html: page(body), jobs: jobs(), cards, counts: counts(), cases: syntheticCases() })

  it('passes a clean page with at <Jasmine> inside <pre>', () => {
    const out = selfCheck(input('<pre>at &lt;Jasmine&gt;</pre>'))
    expect(out.errors).toEqual([])
    expect(out.ok).toBe(true)
    expect(out.quality).toMatchObject({ placeholders: 0, casesTotal: 7, casesFullyResolved: 0, possibleProdFullyResolved: 0, visualCases: 0, visualCasesWithShots: 0 })
  })

  it('fails on an injected placeholder outside <pre>', () => {
    const out = selfCheck(input('<p>Open &lt;open-url&gt;</p>'))
    expect(out.ok).toBe(false)
    expect(out.quality.placeholders).toBe(1)
    expect(out.errors[0]).toMatch(/placeholder/)
  })

  it('fails when a failed or unstable job has no card', () => {
    expect(uncoveredJobs(jobs(), cards.filter((c) => c.job !== 'Unstable_WDIO'))).toEqual(['Unstable_WDIO'])
    const out = selfCheck({ ...input(''), cards: cards.filter((c) => c.job !== 'Unstable_WDIO') })
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(/Unstable_WDIO has no card/)
  })

  it('fails when the page pills disagree with the counts or the invariant breaks', () => {
    expect(countsMismatch(page(''), counts(), syntheticCases())).toEqual([])
    expect(countsMismatch(page(''), { ...counts(), failed: 3 }, syntheticCases()).join('\n')).toMatch(/Failed/)
    expect(countsMismatch(page(''), counts(), syntheticCases().filter((c) => c.job !== 'Child_WDIO')).join('\n'))
      .toMatch(/failed \+ unstable/)
  })
})

describe('selfCheck visual numbers', () => {
  it('visualCases = screenshot-mismatch cases; visualCasesWithShots = all three images or a noted drop', () => {
    const full = shotCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_01', signature: 'aaaa1111' })
    const missing = shotCase({ job: 'Cluster_WDIO', n: 12, tcId: 'TC1001_02', signature: 'aaaa1111', over: { evidence: [] } })
    const cases = syntheticCases().map((c) => (c.tcId === full.tcId ? full : c.tcId === missing.tcId ? missing : c))
    const cards = buildCards(cases, ['ViewA'])
    const shots = planShots(cards, { images: imagesOf([full]), spectre: [] })
    const out = selfCheck({ html: page(''), jobs: jobs(), cards, counts: countJobs(jobs(), cases), cases, shots })
    expect(out.quality).toMatchObject({ visualCases: 2, visualCasesWithShots: 1 })
    expect(out.ok).toBe(true)
  })
})

describe('resolution', () => {
  it('reproduces the example run quality numbers', () => {
    const q = loadSummary().quality
    expect(resolution(exampleInput().cases)).toEqual({
      casesTotal: q.casesTotal, casesFullyResolved: q.casesFullyResolved,
      possibleProdFullyResolved: q.possibleProdFullyResolved, unresolvedByField: q.unresolvedByField,
    })
  })
})
