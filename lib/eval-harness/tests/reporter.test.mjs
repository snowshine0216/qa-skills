import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeReport } from '../reporter.mjs'

function makeBatchReport(overrides = {}) {
  return {
    adapter: 'test-adapter',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: '2026-01-01T00:01:00.000Z',
    cases: [
      {
        caseId: 'CASE-001',
        verdict: 'pass',
        stages: [
          {
            stageId: 'stage_a',
            round: 1,
            ok: true,
            durationMs: 1200,
            guardrails: [],
            judge: { mode: 'stub', scores: { clarity: null }, overall: null, details: [] },
            retryable: true,
            maxRounds: 3,
          },
        ],
        gates: { passed: true, blocking: [] },
        metrics: { first_pass_quality: 1, quality_score: 1, total_duration_ms: 1200, total_tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 } },
      },
      {
        caseId: 'CASE-002',
        verdict: 'fail',
        stages: [
          {
            stageId: 'stage_a',
            round: 2,
            ok: true,
            durationMs: 2500,
            guardrails: [{ id: 'ledger_exists', ok: false, failure: 'file missing' }],
            judge: { mode: 'stub', scores: {}, overall: null, details: [] },
            retryable: true,
            maxRounds: 3,
          },
        ],
        gates: { passed: false, blocking: [{ stageId: 'stage_a', gateId: 'ledger_exists', failure: 'file missing' }] },
        metrics: { first_pass_quality: 0, quality_score: 0.5, total_duration_ms: 2500, total_tokens: { input: 100, output: 50, total: 150, cache_read: 0, cache_creation: 0 } },
      },
    ],
    aggregate: {
      pass_rate: 0.5,
      first_pass_quality_mean: 0.5,
      quality_score_mean: 0.75,
      overall_judge: null,
      rescued_count: 1,
      exhausted_count: 0,
      cost_mean: 0,
      p95_latency_ms: 2500,
      judge_mean_by_dimension: {},
    },
    ...overrides,
  }
}

describe('writeReport', () => {
  let outDir
  beforeEach(() => { outDir = mkdtempSync(join(tmpdir(), 'reporter-')) })
  afterEach(() => { rmSync(outDir, { recursive: true, force: true }) })

  it('writes eval_report.json with the full batch report', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const json = JSON.parse(readFileSync(join(outDir, 'eval_report.json'), 'utf8'))
    expect(json.adapter).toBe('test-adapter')
    expect(json.cases).toHaveLength(2)
    expect(json.aggregate.pass_rate).toBe(0.5)
  })

  it('writes eval_report.md', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(typeof md).toBe('string')
    expect(md.length).toBeGreaterThan(0)
  })

  it('markdown includes top-line metrics', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('pass_rate')
    expect(md).toContain('50%')   // 0.5 as percentage
    expect(md).toContain('first_pass_quality')
    expect(md).toContain('quality_score')
  })

  it('markdown includes per-case verdict table', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('CASE-001')
    expect(md).toContain('CASE-002')
    expect(md).toContain('pass')
    expect(md).toContain('fail')
  })

  it('markdown includes adapter name and timestamps', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('test-adapter')
    expect(md).toContain('2026-01-01')
  })

  it('returns paths to both written files', async () => {
    const report = makeBatchReport()
    const result = await writeReport(report, { outDir })
    expect(result.jsonPath).toBe(join(outDir, 'eval_report.json'))
    expect(result.mdPath).toBe(join(outDir, 'eval_report.md'))
  })

  it('returns htmlPath', async () => {
    const report = makeBatchReport()
    const result = await writeReport(report, { outDir })
    expect(result.htmlPath).toBe(join(outDir, 'eval_report.html'))
  })

  it('writes eval_report.html', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(typeof html).toBe('string')
    expect(html.length).toBeGreaterThan(0)
  })

  it('html includes adapter name in title and heading', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('Eval Report — test-adapter')
  })

  it('html includes pass_rate in top-line metrics', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('pass_rate')
    expect(html).toContain('50%')
  })

  it('html includes per-case results with color classes', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('CASE-001')
    expect(html).toContain('CASE-002')
    expect(html).toContain('class="pass"')
    expect(html).toContain('class="fail"')
  })

  it('html includes judge scores section when dimensions present', async () => {
    const report = makeBatchReport({
      aggregate: {
        pass_rate: 0.5,
        first_pass_quality_mean: 0.5,
        quality_score_mean: 0.75,
        rescued_count: 1,
        exhausted_count: 0,
        cost_mean: 0,
        p95_latency_ms: 2500,
        judge_mean_by_dimension: { clarity: 0.8, correctness: 0.9 },
      },
    })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('Judge Scores')
    expect(html).toContain('clarity')
    expect(html).toContain('correctness')
  })

  it('html omits judge scores section when no dimensions', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).not.toContain('Judge Scores')
  })

  it('markdown includes cost_mean in top-line metrics', async () => {
    const report = makeBatchReport({ aggregate: { ...makeBatchReport().aggregate, cost_mean: 0.42 } })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('cost_mean')
    expect(md).toContain('0.42')
  })

  it('markdown includes overall_judge in top-line metrics when present', async () => {
    const report = makeBatchReport({ aggregate: { ...makeBatchReport().aggregate, overall_judge: 0.73 } })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('overall_judge')
    expect(md).toContain('0.730')
  })

  it('markdown includes overall_judge per case when present', async () => {
    const report = makeBatchReport({
      cases: [{
        caseId: 'CASE-JUDGE',
        verdict: 'pass',
        stages: [],
        gates: { passed: true, blocking: [] },
        metrics: { first_pass_quality: 1, quality_score: 1, overall_judge: 0.85, total_cost_usd: 0, total_duration_ms: 500, total_tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 } },
      }],
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('overall_judge')
    expect(md).toContain('0.850')
  })

  it('html includes cost_mean in top-line metrics', async () => {
    const report = makeBatchReport({ aggregate: { ...makeBatchReport().aggregate, cost_mean: 0.33 } })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('cost_mean')
    expect(html).toContain('0.33')
  })

  it('html includes overall_judge in top-line metrics when present', async () => {
    const report = makeBatchReport({ aggregate: { ...makeBatchReport().aggregate, overall_judge: 0.91 } })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('overall_judge')
    expect(html).toContain('0.910')
  })

  // Issue #2: suite breakdown in reports
  it('markdown includes suite breakdown section when suite_breakdown present', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        suite_breakdown: {
          regression: { count: 2, pass_rate: 0.5 },
          capability: { count: 1, pass_rate: 1 },
        },
      },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('Suite Breakdown')
    expect(md).toContain('regression')
    expect(md).toContain('capability')
  })

  it('html includes suite breakdown section when suite_breakdown present', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        suite_breakdown: { regression: { count: 3, pass_rate: 0.67 } },
      },
    })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('Suite Breakdown')
    expect(html).toContain('regression')
  })

  it('markdown omits suite breakdown section when suite_breakdown is empty', async () => {
    const report = makeBatchReport({
      aggregate: { ...makeBatchReport().aggregate, suite_breakdown: {} },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).not.toContain('Suite Breakdown')
  })

  it('html is a self-contained document with inline styles', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<style>')
    expect(html).not.toContain('<link')
  })

  it('html has inline <script> block for interactivity', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('<script>')
  })

  it('html has pass-rate progress bar', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('progress-bar')
  })

  it('html has expandable case detail rows (detail-row class)', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('detail-row')
  })

  it('html has sparkline elements for per-case quality scores', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('sparkline')
  })

  it('html cells have heatmap-style background for quality scores', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('heatmap')
  })

  // Task 3: authority banner (non-authoritative Copilot path)
  it('markdown includes non-authoritative banner when aggregate.authoritative is false', async () => {
    const report = makeBatchReport({
      aggregate: { ...makeBatchReport().aggregate, authoritative: false },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('not benchmark-comparable')
  })

  it('markdown banner mentions token/cost unreliability on Copilot path', async () => {
    const report = makeBatchReport({
      aggregate: { ...makeBatchReport().aggregate, authoritative: false },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md.toLowerCase()).toMatch(/token|cost/)
  })

  it('markdown omits authority banner when authoritative is true', async () => {
    const report = makeBatchReport({
      aggregate: { ...makeBatchReport().aggregate, authoritative: true },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).not.toContain('not benchmark-comparable')
  })

  it('markdown omits authority banner when authoritative is undefined', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).not.toContain('not benchmark-comparable')
  })

  it('html includes non-authoritative banner when aggregate.authoritative is false', async () => {
    const report = makeBatchReport({
      aggregate: { ...makeBatchReport().aggregate, authoritative: false },
    })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('not benchmark-comparable')
  })

  it('html omits authority banner when authoritative is not false', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).not.toContain('not benchmark-comparable')
  })

  // Task 3: phase breakdown table
  it('markdown includes Phase Breakdown section when phase_breakdown is present and non-empty', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        phase_breakdown: {
          phase3: { count: 2, pass_rate: 0.5, total_duration_ms: 2000, cost_total: 0.10, token_coverage: { full: 1, partial: 0, none: 1 }, models: ['gpt-4'], guardrail_pass_rate: 0.8 },
          phase4a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase4b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase6: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase7: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
        },
      },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('Phase Breakdown')
    expect(md).toContain('phase3')
  })

  it('markdown phase breakdown table has pass_rate and duration columns', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        phase_breakdown: {
          phase3: { count: 1, pass_rate: 1, total_duration_ms: 500, cost_total: 0, token_coverage: { full: 1, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase4a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase4b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase6: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase7: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
        },
      },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('pass_rate')
    expect(md).toContain('Duration')
  })

  it('phase breakdown rendering includes validator summaries when present', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        phase_breakdown: {
          phase3: {
            count: 1,
            pass_rate: 1,
            total_duration_ms: 500,
            cost_total: 0,
            token_coverage: { full: 1, partial: 0, none: 0 },
            models: [],
            validator_pass_rate: { coverage: 1, structure: 0.5 },
            guardrail_pass_rate: 1,
          },
          phase4a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
          phase4b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
          phase5a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
          phase5b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
          phase6: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
          phase7: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], validator_pass_rate: {}, guardrail_pass_rate: null },
        },
      },
    })

    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')

    expect(md).toContain('coverage: 100%')
    expect(md).toContain('structure: 50%')
    expect(html).toContain('coverage: 100%')
    expect(html).toContain('structure: 50%')
  })

  it('html includes Phase Breakdown section when phase_breakdown has entries', async () => {
    const report = makeBatchReport({
      aggregate: {
        ...makeBatchReport().aggregate,
        phase_breakdown: {
          phase3: { count: 3, pass_rate: 0.67, total_duration_ms: 3000, cost_total: 0.30, token_coverage: { full: 2, partial: 1, none: 0 }, models: ['claude-3'], guardrail_pass_rate: 0.9 },
          phase4a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase4b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5a: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase5b: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase6: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
          phase7: { count: 0, pass_rate: null, total_duration_ms: 0, cost_total: 0, token_coverage: { full: 0, partial: 0, none: 0 }, models: [], guardrail_pass_rate: null },
        },
      },
    })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).toContain('Phase Breakdown')
    expect(html).toContain('phase3')
  })

  it('markdown omits Phase Breakdown section when phase_breakdown is absent', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).not.toContain('Phase Breakdown')
  })

  it('html omits Phase Breakdown when phase_breakdown is absent', async () => {
    const report = makeBatchReport()
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).not.toContain('Phase Breakdown')
  })

  it('handles empty cases array', async () => {
    const report = makeBatchReport({
      cases: [],
      aggregate: {
        pass_rate: 0, first_pass_quality_mean: null, quality_score_mean: null,
        overall_judge: null, rescued_count: 0, exhausted_count: 0, cost_mean: 0, p95_latency_ms: null,
        judge_mean_by_dimension: {},
      },
    })
    await writeReport(report, { outDir })
    const md = readFileSync(join(outDir, 'eval_report.md'), 'utf8')
    expect(md).toContain('0%')  // 0 pass_rate
  })

  // Issue #7: HTML escaping
  it('html-escapes special chars in adapter name to prevent XSS', async () => {
    const report = makeBatchReport({ adapter: 'test<script>alert(1)</script>adapter' })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('html-escapes special chars in caseId cells', async () => {
    const report = makeBatchReport({
      cases: [{
        caseId: 'CASE-<b>001</b>',
        verdict: 'pass',
        stages: [],
        gates: { passed: true, blocking: [] },
        metrics: { first_pass_quality: 1, quality_score: 1, total_duration_ms: 0, total_tokens: { input: 0, output: 0, total: 0, cache_read: 0, cache_creation: 0 } },
      }],
    })
    await writeReport(report, { outDir })
    const html = readFileSync(join(outDir, 'eval_report.html'), 'utf8')
    expect(html).not.toContain('<b>001</b>')
    expect(html).toContain('&lt;b&gt;001&lt;/b&gt;')
  })
})
