import { describe, it, expect } from 'vitest'
import { judgmentReport, planJudgment, spread } from '../../lib/judgment/plan.mjs'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { judgeGroupKey } from '../../lib/judgment/cluster.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'

const AGENT = '---\nname: automation-review-judge\nmodel: sonnet\n---\nx\n'
const tc = (tcId, message = 'Error: boom') => ({ ...makeCase({ job: 'Cluster_WDIO', n: 12, tcId, title: tcId, signature: 'aaaa1111' }), attempts: [{ n: 1, outcome: 'failed', message }] })

const plan = (cases) => planJudgment({
  runId: 'synth:2026-11-18', runDir: '/r', cases, rules: { pack: { sha: '41d2ddc5' }, pending: [] }, history: { cases: {} },
  sources: {}, existing: new Set(), agentText: AGENT, contextOf: () => [],
})

describe('planJudgment', () => {
  it('builds one input per cluster part and a manifest whose requests match them', () => {
    const cases = [...Array.from({ length: 13 }, (_, i) => tc(`TC1_${String(i + 1).padStart(2, '0')}`)), tc('TC2', 'Error: Format panel is not displayed')]
    const out = plan(cases)
    const a = judgeGroupKey(cases[0])
    const b = judgeGroupKey(cases[13])
    const expected = [`${a}:p1`, `${a}:p2`, b].sort().map((id) => `judgment/in/${slug(id)}.json`)
    expect(out.inputs.map((i) => i.path)).toEqual(expected)
    expect(out.manifest.requests.map((r) => r.input)).toEqual(out.inputs.map((i) => i.path))
    expect(out.manifest.requests.map((r) => r.cases).sort()).toEqual([1, 1, 12])
    expect(out.inputs.map((i) => i.input.cluster)).toContain(`${a}:p1`)
  })

  it('reports pending cases, base clusters, split clusters and requests', () => {
    const cases = [...Array.from({ length: 13 }, (_, i) => tc(`TC1_${String(i + 1).padStart(2, '0')}`)), tc('TC2', 'Error: Format panel is not displayed')]
    const out = plan(cases)
    const report = judgmentReport(out, { manifestPath: '/r/judgment/manifest.json', inputBytes: [2048, 1024, 4096] })
    expect(report).toMatchObject({ pendingCases: 14, clusters: 2, splitClusters: 1, requests: 3, manifest: '/r/judgment/manifest.json',
      inputKB: { min: 1, median: 2, max: 4 }, imagesPerRequest: { min: 0, median: 0, max: 0 } })
  })
})

describe('spread', () => {
  it('min / median / max, median of an even count is the lower middle', () => {
    expect(spread([5, 1, 3])).toEqual({ min: 1, median: 3, max: 5 })
    expect(spread([4, 1, 3, 2])).toEqual({ min: 1, median: 2, max: 4 })
    expect(spread([])).toEqual({ min: 0, median: 0, max: 0 })
  })
})
