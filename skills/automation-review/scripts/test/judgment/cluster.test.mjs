import { describe, it, expect } from 'vitest'
import { sha8 } from '../../../../../lib/qa-review/index.mjs'
import { CLUSTER_LIMITS, clusterCases, imageCount, judgeGroupKey, shapeOf } from '../../lib/judgment/cluster.mjs'
import { JUDGE_REQUEST_LIMITS } from '../../lib/judgment/limits.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'
import { shotCase } from '../render/fixtures/shots.mjs'

const failing = (message) => [1, 2].map((n) => ({ n, outcome: 'failed', message }))
const signalsOf = (ids) => ids.map((id, i) => ({ id, evidence: `console:L${i + 1}` }))

const tc = (tcId, { job = 'Cluster_WDIO', n = 12, signature = 'aaaa1111', message = 'Error: boom', signals = [] } = {}) =>
  ({ ...makeCase({ job, n, tcId, title: tcId, signature }), attempts: failing(message), signals: signalsOf(signals) })

const screenshotMessage = (name, run) =>
  `Screenshot "${name}" doesn't match the baseline. Visit http://10.23.33.4:3000/projects/wdio_ci/suites/report-apply-theme/runs/${run}#test_81${run} for details.`

// Theme#464-like: same job/build, different screenshot names (so different signatures).
const themeCase = (i) => {
  const tcId = `BCIN-6490_0${i}`
  const base = shotCase({ job: 'LibraryWeb_Report_Theme', n: 464, tcId, signature: sha8(`shot-${i}`) })
  return { ...base, attempts: failing(screenshotMessage(`${tcId}_01 - Before applying theme ${i}`, 570 + i)), signals: signalsOf(['retry-consistent', 'screenshot-mismatch']) }
}

const ids = (groups) => groups.map((g) => g.cases.map((k) => k.tcId))

describe('shapeOf: the first failure message, normalized aggressively', () => {
  it.each([
    ['screenshot names → SHOT, URLs → URL, numbers → #', screenshotMessage('BCIN-6490_01_01 - Before applying theme', 573),
      'screenshot SHOT doesn\'t match the baseline. visit URL for details.'],
    ['CSS / XPath selector bodies → SEL', 'Error: Can\'t call doubleClick on element with selector ".//div[contains(@class,\'edit-zone\')]" because element wasn\'t found',
      'error: can\'t call doubleclick on element with selector SEL because element wasn\'t found'],
    ['a CSS selector in quotes → SEL', 'Error: Can\'t call $ on element with selector "#mstrdossierPromptEditor, .mstrPromptEditor" because element wasn\'t found',
      'error: can\'t call $ on element with selector SEL because element wasn\'t found'],
    ['other quoted strings → "…" (double, single, backtick)', 'Expected "Books" to be \'Cameras\' in `grid` after 60000ms',
      'expected "…" to be "…" in "…" after #ms'],
    ['whitespace collapsed, apostrophes in words kept', '  Undo 2   set small\npadding, can\'t   be 3.4 ', 'undo # set small padding, can\'t be #.#'],
    ['an unterminated quote (cut message) → "…"', 'Error: dialog says "Intelligence Server Gateway Error: (Message not found in user', 'error: dialog says "…"'],
  ])('%s', (_label, message, shape) => {
    expect(shapeOf(message)).toBe(shape)
  })

  it('two screenshot mismatches of one suite with different names and runs share a shape', () => {
    expect(shapeOf(screenshotMessage('BCIN-6488_02_01 - Before applying Accounting auto style', 571)))
      .toBe(shapeOf(screenshotMessage('BCIN-6490_10_01 - After applying t07. row and columns formatting theme', 573)))
  })
})

describe('judgeGroupKey', () => {
  it('is <job>#<build>:<sorted signal ids>:<sha8 of the shape>', () => {
    const k = tc('TC1', { signals: ['screenshot-mismatch', 'retry-consistent'], message: 'Error: boom 42' })
    expect(judgeGroupKey(k)).toBe(`Cluster_WDIO#12:retry-consistent,screenshot-mismatch:${sha8('error: boom #')}`)
  })

  it('names an empty signal set "none"', () => {
    expect(judgeGroupKey(tc('TC1'))).toBe(`Cluster_WDIO#12:none:${sha8('error: boom')}`)
  })

  it('leaves case.signature and case.cluster untouched', () => {
    const k = tc('TC1')
    const before = JSON.stringify(k)
    judgeGroupKey(k)
    clusterCases([k])
    expect(JSON.stringify(k)).toBe(before)
  })
})

describe('clusterCases: judge groups', () => {
  it('a Theme#464-like set (7 screenshot cases, different screenshot names) costs at most 2 requests', () => {
    const cases = [1, 2, 3, 4, 5, 6, 7].map(themeCase)
    expect(new Set(cases.map((c) => c.cluster)).size).toBe(7)
    const groups = clusterCases(cases)
    expect(groups.length).toBeLessThanOrEqual(2)
    expect(groups.map((g) => [g.cases.length, g.images, g.part])).toEqual([[4, 12, 1], [3, 9, 2]])
    expect(groups[0].id).toMatch(/^LibraryWeb_Report_Theme#464:retry-consistent,screenshot-mismatch:[0-9a-f]{8}:p1$/)
  })

  it('two cases with different signal sets never share a group', () => {
    const a = tc('TC1', { signals: ['retry-consistent', 'screenshot-mismatch'] })
    const b = tc('TC2', { signals: ['api-5xx', 'retry-flaky', 'screenshot-mismatch'] })
    expect(ids(clusterCases([a, b]))).toEqual([['TC2'], ['TC1']])
  })

  it('different builds or jobs never share a group', () => {
    expect(clusterCases([tc('TC1'), tc('TC2', { n: 13 }), tc('TC3', { job: 'Other_WDIO' })])).toHaveLength(3)
  })

  it('different message shapes never share a group', () => {
    expect(clusterCases([tc('TC1', { message: 'Error: boom' }), tc('TC2', { message: 'Error: Format panel is not displayed' })])).toHaveLength(2)
  })

  it('five TCs with one failure in one build are one request', () => {
    const cases = ['_01', '_02', '_03', '_04', '_05'].map((s) => tc(`BCIN-152${s}`, { message: `Error: element ("//div[@id='row${s}']") still not displayed after 60000ms` }))
    expect(clusterCases(cases)).toHaveLength(1)
  })

  it('orders cases by TC id and gives each group a file slug', () => {
    const [g] = clusterCases([tc('TC1001_03'), tc('TC1001_01'), tc('TC1001_02')])
    expect(g.cases.map((k) => k.tcId)).toEqual(['TC1001_01', 'TC1001_02', 'TC1001_03'])
    expect(g).toMatchObject({ part: null, base: g.id, slug: `Cluster_WDIO_12_none_${sha8('error: boom')}` })
  })

  it('splits past 12 cases into …:p1, …:p2', () => {
    const cases = Array.from({ length: 13 }, (_, i) => tc(`TC1001_${String(i + 1).padStart(2, '0')}`))
    expect(clusterCases(cases).map((g) => [g.id.slice(-3), g.cases.length])).toEqual([[':p1', 12], [':p2', 1]])
  })

  it('splits past 12 images', () => {
    const cases = ['TC3001', 'TC3002', 'TC3003', 'TC3004', 'TC3005'].map((tcId) => shotCase({ tcId }))
    expect(clusterCases(cases).map((g) => [g.cases.length, g.images])).toEqual([[4, 12], [1, 3]])
  })

  it('a single case with more than 12 images still gets its own part', () => {
    const out = clusterCases([shotCase({ tcId: 'TC3001', shots: 5 }), shotCase({ tcId: 'TC3002' })])
    expect(out.map((g) => [ids([g])[0], g.images])).toEqual([[['TC3001'], 15], [['TC3002'], 3]])
  })

  it('is deterministic whatever the input order, and does not mutate the input', () => {
    const cases = [...[1, 2, 3, 4, 5, 6, 7].map(themeCase), tc('TC1', { signals: ['retry-flaky'] }), tc('TC2')]
    const reversed = [...cases].reverse()
    const before = JSON.stringify(reversed)
    expect(clusterCases(reversed).map((g) => [g.id, ids([g])[0]])).toEqual(clusterCases(cases).map((g) => [g.id, ids([g])[0]]))
    expect(JSON.stringify(reversed)).toBe(before)
  })

  it('accepts other limits', () => {
    expect(clusterCases(['TC1', 'TC2', 'TC3'].map((t) => tc(t)), { cases: 2, images: 6 }).map((g) => g.cases.length)).toEqual([2, 1])
  })

  it('uses the request limits from limits.mjs: 12 cases, 12 images', () => {
    expect(JUDGE_REQUEST_LIMITS).toEqual({ cases: 12, images: 12 })
    expect(CLUSTER_LIMITS).toBe(JUDGE_REQUEST_LIMITS)
  })
})

describe('imageCount', () => {
  it('counts Spectre baseline, test and diff evidence only', () => {
    expect(imageCount(shotCase({ shots: 2 }))).toBe(6)
    expect(imageCount(tc('TC1'))).toBe(0)
  })
})
