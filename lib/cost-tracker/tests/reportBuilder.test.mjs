import { describe, it, expect } from 'vitest'
import { renderReportMarkdown, formatDuration } from '../reportBuilder.mjs'

const report = {
  run_id: 'BCIN-2681',
  started_at: '2026-04-18T00:00:00.000Z',
  ended_at: '2026-04-18T00:02:00.000Z',
  duration_ms: 120000,
  stages: [
    { stage: 'dep', attempt: 1, started_at: '2026-04-18T00:00:00.000Z', ended_at: '2026-04-18T00:00:30.000Z',
      duration_ms: 30000, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 25 }, tokens_source: 'usage.json' },
    { stage: 'plan', attempt: 1, started_at: '2026-04-18T00:00:30.000Z', ended_at: '2026-04-18T00:02:00.000Z',
      duration_ms: 90000, tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 }, tokens_source: 'not_reported' },
  ],
  totals: {
    duration_ms: 120000,
    input_tokens: 100, output_tokens: 50, cache_read_tokens: 0, cache_creation_tokens: 25,
    tokens_covered_stages: 1, tokens_missing_stages: 1,
  },
}

const runScopedReport = {
  ...report,
  run_usage: {
    source: 'usage.json',
    tokens: { input: 333, output: 111, cache_read: 0, cache_creation: 0 },
  },
  stages: report.stages.map((stage) => ({
    ...stage,
    tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
    tokens_source: 'not_reported',
  })),
  totals: {
    ...report.totals,
    input_tokens: 333,
    output_tokens: 111,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 444,
    tokens_covered_stages: 0,
    tokens_missing_stages: 2,
  },
}

describe('renderReportMarkdown', () => {
  it('contains the run id, total duration, and coverage ratio', () => {
    const md = renderReportMarkdown(report)
    expect(md).toContain('BCIN-2681')
    expect(md).toContain('2m 0s')
    expect(md).toMatch(/Token coverage.*1\s*\/\s*2/)
  })

  it('has one table row per stage with duration and source', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/\| dep \|.*30s.*usage\.json/)
    expect(md).toMatch(/\| plan \|.*1m 30s.*not_reported/)
  })

  it('per-stage breakdown table has a Cache creation column with values', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/\|\s*Stage\s*\|[^\n]*\|\s*Cache creation\s*\|/)
    expect(md).toMatch(/\| dep \|[^\n]*\|\s*25\s*\|[^\n]*usage\.json/)
    expect(md).toMatch(/\| plan \|[^\n]*\|\s*0\s*\|[^\n]*not_reported/)
  })

  it('totals row sums tokens', () => {
    const md = renderReportMarkdown(report)
    expect(md).toMatch(/Total input tokens.*100/)
    expect(md).toMatch(/Total output tokens.*50/)
  })

  it('prints run-level token scope when report.run_usage is present', () => {
    const md = renderReportMarkdown(runScopedReport)
    expect(md).toContain('Run-level token source: usage.json')
    expect(md).toContain('Token scope: run-level only')
    expect(md).toContain('Per-stage token coverage: 0 / 2 stages (run totals reported separately)')
  })

  it('does not call estimated run_usage exact', () => {
    const estimatedSources = ['estimated', 'mixed', 'estimated_backfill', 'estimated_chars_div_4']
    for (const source of estimatedSources) {
      const md = renderReportMarkdown({
        ...runScopedReport,
        run_usage: { ...runScopedReport.run_usage, source },
      })
      expect(md).not.toMatch(/\bexact\b/)
      expect(md).toMatch(/estimated\/mixed/)
    }
  })

  it('does not call exact when run_usage.tokens_source is estimated_chars_div_4', () => {
    const md = renderReportMarkdown({
      ...runScopedReport,
      run_usage: {
        ...runScopedReport.run_usage,
        source: 'usage.json',
        tokens_source: 'estimated_chars_div_4',
      },
    })
    expect(md).not.toMatch(/\bexact\b/)
    expect(md).toMatch(/estimated\/mixed/)
  })

  it('still says exact for measured or exact run_usage', () => {
    for (const source of ['exact', 'measured', 'agent-reported']) {
      const md = renderReportMarkdown({
        ...runScopedReport,
        run_usage: { ...runScopedReport.run_usage, source },
      })
      expect(md).toContain('exact totals for the full run')
    }
  })

  // Phase 4a (A5 / item 1): once per-stage attribution IS wired (costRecordingCli.mjs's
  // stageFiles map), a run can carry BOTH report.run_usage (run-level totals) AND real
  // per-stage coverage (tokens_covered_stages > 0) at the same time. The old unconditional
  // "per-stage attribution not recorded" line was true by construction before Phase 4a and
  // is false here — it must not print when stages are actually covered.
  it('does not claim per-stage attribution is unrecorded when some stages ARE covered alongside run_usage', () => {
    const mixedReport = {
      ...runScopedReport,
      stages: report.stages, // dep=usage.json (covered), plan=not_reported
      totals: { ...runScopedReport.totals, tokens_covered_stages: 1, tokens_missing_stages: 1 },
    }
    const md = renderReportMarkdown(mixedReport)
    expect(md).toContain('Run-level token source: usage.json')
    expect(md).not.toContain('per-stage attribution not recorded')
    expect(md).toContain('Per-stage token coverage: 1 / 2 stages (run totals reported separately)')
  })

  it('uses tokens.total_tokens directly when it is a number (agent_usage row)', () => {
    const agentReport = {
      run_id: 'AGENT-RUN',
      started_at: '2026-04-18T10:00:00.000Z',
      ended_at: '2026-04-18T10:01:00.000Z',
      duration_ms: 60000,
      run_usage: null,
      stages: [
        {
          stage: 'phase4a',
          attempt: 1,
          started_at: '2026-04-18T10:00:00.000Z',
          ended_at: '2026-04-18T10:01:00.000Z',
          duration_ms: 60000,
          tokens: { total_tokens: 5000, tool_uses: 3, duration_ms: 60000 },
          tokens_source: 'agent_usage',
        },
      ],
      totals: {
        duration_ms: 60000,
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 5000,
        tokens_covered_stages: 1, tokens_missing_stages: 0,
      },
    }
    const md = renderReportMarkdown(agentReport)
    // The per-stage total column must show 5000 (from tokens.total_tokens) not 0
    expect(md).toMatch(/\| phase4a \|[^\n]*\|\s*5000\s*\|/)
    expect(md).toContain('agent_usage')
  })

  it('escapes pipe characters in markdown table cells', () => {
    const md = renderReportMarkdown({
      ...report,
      stages: [
        {
          ...report.stages[0],
          stage: 'plan | execute',
          tokens_source: 'usage|json',
        },
      ],
    })

    expect(md).toContain('| plan \\| execute |')
    expect(md).toContain('| usage\\|json |')
  })
})

describe('renderReportMarkdown — object_creation span vs active', () => {
  it('shows span and active label when object_creation row has active_ms', () => {
    const r = {
      run_id: 'OC-TEST',
      started_at: '2026-05-27T00:00:00.000Z',
      ended_at: '2026-06-09T00:00:00.000Z',
      duration_ms: 1123200000,
      run_usage: null,
      stages: [
        {
          stage: 'object_creation',
          attempt: 1,
          started_at: '2026-05-27T00:00:00.000Z',
          ended_at: '2026-06-09T00:00:00.000Z',
          duration_ms: 1123200000, // 13 days
          active_ms: 4320000,      // 72 minutes
          tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
          tokens_source: 'not_reported',
        },
      ],
      totals: {
        duration_ms: 1123200000,
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tokens_covered_stages: 0, tokens_missing_stages: 1,
      },
    }
    const md = renderReportMarkdown(r)
    // Must contain "span" label and "active" label in the object_creation row
    expect(md).toMatch(/object_creation.*span.*active/i)
    // The active duration must appear: 72 minutes
    expect(md).toMatch(/active\s+1h\s+12m/i)
  })

  it('does NOT add span/active label for stages without active_ms', () => {
    const r = {
      run_id: 'OTHER-TEST',
      started_at: '2026-05-27T00:00:00.000Z',
      ended_at: '2026-05-27T00:01:00.000Z',
      duration_ms: 60000,
      run_usage: null,
      stages: [
        {
          stage: 'test_plan',
          attempt: 1,
          started_at: '2026-05-27T00:00:00.000Z',
          ended_at: '2026-05-27T00:01:00.000Z',
          duration_ms: 60000,
          tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
          tokens_source: 'not_reported',
        },
      ],
      totals: {
        duration_ms: 60000,
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tokens_covered_stages: 0, tokens_missing_stages: 1,
      },
    }
    const md = renderReportMarkdown(r)
    // The test_plan row must not say "span" or "active"
    expect(md).not.toMatch(/\| test_plan \|[^\n]*(span|active)/i)
  })

  // Phase 4c (B2 / item 3): span-vs-active rendering generalizes to any
  // single-spawn stage carrying active_ms, not just object_creation.
  it('shows span and active label for a non-object_creation stage carrying active_ms', () => {
    const r = {
      run_id: 'DC-TEST',
      started_at: '2026-07-21T08:20:17.430Z',
      ended_at: '2026-07-21T22:07:38.445Z',
      duration_ms: 49641015,
      run_usage: null,
      stages: [
        {
          stage: 'dependency_classification',
          attempt: 1,
          started_at: '2026-07-21T08:20:17.430Z',
          ended_at: '2026-07-21T22:07:38.445Z',
          duration_ms: 49641015, // ~13h47m span
          active_ms: 900000,     // 15 minutes of real agent time
          tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
          tokens_source: 'not_reported',
        },
      ],
      totals: {
        duration_ms: 49641015,
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tokens_covered_stages: 0, tokens_missing_stages: 1,
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).toMatch(/dependency_classification.*span.*active/i)
    expect(md).toMatch(/active\s+15m/i)
  })
})

describe('formatDuration', () => {
  it('returns "0s" for 0ms', () => expect(formatDuration(0)).toBe('0s'))
  it('returns "n/a" for null', () => expect(formatDuration(null)).toBe('n/a'))
  it('returns "n/a" for undefined', () => expect(formatDuration(undefined)).toBe('n/a'))
  it('returns "n/a" for negative ms', () => expect(formatDuration(-1)).toBe('n/a'))
  it('formats sub-minute as seconds', () => expect(formatDuration(30000)).toBe('30s'))
  it('formats minutes and seconds', () => expect(formatDuration(90000)).toBe('1m 30s'))
  it('formats hours, minutes, seconds', () => expect(formatDuration(3661000)).toBe('1h 1m 1s'))
})

describe('renderReportMarkdown — run-usage coverage warning', () => {
  const baseReport = {
    run_id: 'WARN-TEST',
    started_at: '2026-06-09T00:00:00.000Z',
    ended_at: '2026-06-09T00:01:00.000Z',
    duration_ms: 60000,
    stages: [],
    totals: {
      duration_ms: 60000,
      input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
      total_tokens: 0, tokens_covered_stages: 0, tokens_missing_stages: 0,
    },
  }

  it('shows HARD coverage warning when coverage_status is partial (missing_keys non-empty)', () => {
    const r = {
      ...baseReport,
      run_usage: {
        source: 'subagent_aggregate',
        coverage_status: 'partial',
        captured_keys: ['scenario:s-01', 'scenario:s-02'],
        missing_keys: ['scenario:s-03', 'scenario:s-04', 'scenario:s-05'],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).toMatch(/⚠️.*[Uu]sage coverage.*2\s*\/\s*5.*captured/)
    expect(md).toMatch(/3.*missing/)
    expect(md).toMatch(/[Ll]ower [Bb]ound/i)
  })

  it('shows HARD coverage warning when coverage_status is not_reported', () => {
    const r = {
      ...baseReport,
      run_usage: {
        source: 'subagent_aggregate',
        coverage_status: 'not_reported',
        captured_keys: [],
        missing_keys: ['scenario:s-01'],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).toMatch(/⚠️/)
    expect(md).toMatch(/[Ll]ower [Bb]ound/i)
  })

  it('does NOT show coverage warning when coverage_status is complete', () => {
    const r = {
      ...baseReport,
      run_usage: {
        source: 'subagent_aggregate',
        coverage_status: 'complete',
        captured_keys: ['scenario:s-01', 'scenario:s-02'],
        missing_keys: [],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).not.toContain('LOWER BOUND')
    expect(md).not.toMatch(/⚠️.*[Ll]ower [Bb]ound/i)
    // Should render a normal (non-warning) coverage line with an explicit cap/(cap+miss) denominator
    expect(md).toContain('Usage coverage: complete (2/2 keys captured)')
  })

  it('does NOT show coverage warning when run_usage is absent', () => {
    const r = { ...baseReport, run_usage: null }
    const md = renderReportMarkdown(r)
    expect(md).not.toMatch(/⚠️.*[Ll]ower [Bb]ound/i)
  })

  it('does NOT show coverage warning or complete line when run_usage lacks coverage fields (legacy shape)', () => {
    const r = {
      ...baseReport,
      run_usage: {
        source: 'legacy_top_level',
        tokens: { input: 100, output: 50 },
        // no coverage_status, no captured_keys, no missing_keys
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).not.toMatch(/⚠️.*[Ll]ower [Bb]ound/i)
    // No key-level coverage on a legacy shape → no "Usage coverage: complete (0/0 ...)" noise
    expect(md).not.toContain('Usage coverage: complete')
  })

  // Regression: in the REAL pipeline (`aggregate --run-usage run_usage.json`, as
  // finalizeRun invokes), collectRunUsage strips run_usage to {source,tokens}/null and
  // the canonical coverage lands on report.run_usage_capture. The warning must read it
  // there, not only on report.run_usage (which never carries coverage in production).
  it('shows HARD coverage warning when coverage is on run_usage_capture and run_usage is null (real --run-usage shape)', () => {
    const r = {
      ...baseReport,
      run_usage: null,
      run_usage_capture: {
        requested: true,
        source: 'subagent_aggregate',
        coverage_status: 'partial',
        captured_keys: ['object:OBJ_A', 'scenario:scenario-001'],
        missing_keys: ['scenario:s-03', 'scenario:s-04', 'scenario:s-05'],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).toMatch(/⚠️.*[Uu]sage coverage.*2\s*\/\s*5.*captured/)
    expect(md).toMatch(/3.*missing/)
    expect(md).toMatch(/[Ll]ower [Bb]ound/i)
  })

  it('shows HARD coverage warning from run_usage_capture even when run_usage is {source,tokens}', () => {
    const r = {
      ...baseReport,
      run_usage: { source: 'subagent_aggregate', tokens: { input: 10, output: 5 } },
      run_usage_capture: {
        coverage_status: 'partial',
        captured_keys: ['scenario:s-01'],
        missing_keys: ['scenario:s-02', 'scenario:s-03'],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).toMatch(/⚠️.*1\s*\/\s*3.*captured/)
    expect(md).toMatch(/[Ll]ower [Bb]ound/i)
  })

  it('renders the complete coverage line when run_usage_capture coverage is complete', () => {
    const r = {
      ...baseReport,
      run_usage: null,
      run_usage_capture: {
        coverage_status: 'complete',
        captured_keys: ['scenario:s-01', 'scenario:s-02'],
        missing_keys: [],
      },
    }
    const md = renderReportMarkdown(r)
    expect(md).not.toContain('LOWER BOUND')
    expect(md).toContain('Usage coverage: complete (2/2 keys captured)')
  })
})
