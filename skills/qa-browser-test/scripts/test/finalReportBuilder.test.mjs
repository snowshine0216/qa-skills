import { describe, it, expect } from 'vitest'
import { buildFinalReportPrompt, buildFinalReportManifest } from '../lib/finalReportBuilder.mjs'

const sampleResults = [
  { scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, observations: ['o1'], lessons_out: [{ summary: 'lesson1' }] },
  { scenario_id: 'scenario-02', status: 'fail', steps_total: 4, steps_pass: 2, observations: ['fail-obs'], lessons_out: [] },
]

describe('buildFinalReportPrompt', () => {
  it('embeds run metadata, status counts, per-scenario breakdown, and the output_file path', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 1, blocked: 0 },
      scenarioResults: sampleResults,
      lessonsLearnedPath: '/abs/run/lessons_learned.md',
      outputFile: '/abs/run/final_report.md',
    })
    expect(prompt).toContain('BCIN-2681')
    expect(prompt).toContain('Total: 2')
    expect(prompt).toContain('Pass: 1')
    expect(prompt).toContain('Fail: 1')
    expect(prompt).toContain('scenario-01')
    expect(prompt).toContain('scenario-02')
    expect(prompt).toContain('/abs/run/final_report.md')
    expect(prompt).toContain('/abs/run/lessons_learned.md')
  })
})

describe('buildFinalReportManifest', () => {
  it('targets qa-run-summarizer agent with the prompt and output_file in args', () => {
    const m = buildFinalReportManifest('/abs/run', 'PROMPT')
    expect(m.requests[0].openclaw.agentName).toBe('qa-run-summarizer')
    expect(m.requests[0].openclaw.args.task).toBe('PROMPT')
    expect(m.requests[0].openclaw.args.output_file).toBe('/abs/run/final_report.md')
    expect(m.requests[0].openclaw.args.output_format).toBe('markdown')
  })
})

describe('buildFinalReportPrompt — Usage block', () => {
  it('prompt instructs the agent to append a ## Usage block with token counts', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 1, blocked: 0 },
      scenarioResults: sampleResults,
      lessonsLearnedPath: '/abs/run/lessons_learned.md',
      outputFile: '/abs/run/final_report.md',
    })
    expect(prompt).toMatch(/## Usage/)
    expect(prompt).toMatch(/input_tokens/)
    expect(prompt).toMatch(/output_tokens/)
    expect(prompt).toMatch(/cache_read_tokens/)
    expect(prompt).toMatch(/cache_creation_tokens/)
  })
})
