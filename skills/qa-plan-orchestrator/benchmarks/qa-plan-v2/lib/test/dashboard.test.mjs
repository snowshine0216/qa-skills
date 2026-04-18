import { describe, it, expect } from 'vitest'
import { renderDashboard, retryCellColor, retryCellTooltip } from '../../dashboard.mjs'

const SAMPLE_BENCHMARK = {
  metadata: {
    skill_name: 'qa-plan-orchestrator',
    timestamp: '2026-04-17T00:00:00Z',
    evals_run: ['BCIN-7289', 'X-2'],
    runs_per_configuration: 1,
  },
  runs: [],
  run_summary: {
    with_skill: { pass_rate: { mean: 0.86, stddev: 0.05 }, time_seconds: { mean: 412, stddev: 30 }, tokens: { mean: 0, stddev: 0 } },
  },
  per_phase: {
    phases: ['phase3', 'phase4a', 'phase6'],
    cases: ['BCIN-7289', 'X-2'],
    matrix: {
      'BCIN-7289': {
        phase3: { pass_rate: 1, duration_ms: 1200, validators: [{ name: 'coverage_ledger_present', ok: true, failures: [] }], missing: false },
        phase4a: { pass_rate: null, duration_ms: null, validators: [], missing: true },
        phase6: { pass_rate: 0.75, duration_ms: 8400, validators: [
          { name: 'xmind_hierarchy', ok: true, failures: [] },
          { name: 'final_layering', ok: false, failures: ['canonical layer missing'] },
        ], missing: false },
      },
      'X-2': {
        phase3: { pass_rate: 0.5, duration_ms: 1500, validators: [], missing: false },
        phase4a: { pass_rate: 1, duration_ms: 6000, validators: [], missing: false },
        phase6: { pass_rate: 1, duration_ms: 9000, validators: [], missing: false },
      },
    },
    artifact_links: {
      'BCIN-7289': { phase3: ['context/coverage_ledger_BCIN-7289.md'], phase6: ['drafts/qa_plan_phase6_r1.md'] },
      'X-2': {},
    },
  },
}

describe('dashboard.renderDashboard', () => {
  it('produces a self-contained HTML document with the heatmap and timing tabs', () => {
    const html = renderDashboard(SAMPLE_BENCHMARK)

    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('Per-phase heatmap')
    expect(html).toContain('Timing')
    expect(html).toContain('phase3')
    expect(html).toContain('phase4a')
    expect(html).toContain('phase6')
    expect(html).toContain('BCIN-7289')
    expect(html).toContain('X-2')
    expect(html).toContain('coverage_ledger_BCIN-7289.md')
    // Detail panel exists for failing validator
    expect(html).toContain('canonical layer missing')
    expect(html).toContain('final_layering')
  })

  it('handles a benchmark with no per_phase data', () => {
    const html = renderDashboard({ metadata: {}, runs: [], run_summary: {}, per_phase: { phases: [], cases: [], matrix: {}, artifact_links: {} } })
    expect(html).toContain('per-phase dashboard')
    expect(html).not.toContain('error')
  })

  it('escapes HTML in artifact paths', () => {
    const benchmark = {
      metadata: { skill_name: 'x', evals_run: ['<script>alert(1)</script>'] },
      runs: [],
      run_summary: {},
      per_phase: {
        phases: ['phase3'],
        cases: ['<script>alert(1)</script>'],
        matrix: { '<script>alert(1)</script>': { phase3: { pass_rate: 1, duration_ms: 100, validators: [], missing: false } } },
        artifact_links: { '<script>alert(1)</script>': { phase3: ['<img src=x>'] } },
      },
    }
    const html = renderDashboard(benchmark)
    // Raw user payload must not appear unescaped (the page's own <script> tag
    // is allowed; only the user-injected alert(1) attack string is forbidden)
    expect(html).not.toContain('alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<img src=x>')
  })

  it('heatmap cells route case/phase via data-* attrs, not inline onclick', () => {
    // A case id containing a single quote would break the old inline onclick
    // (escapeHtml emits &#39;, which the HTML parser decodes back to ' before
    // the JS string literal is parsed). data-* attrs are plain HTML context
    // and round-trip through dataset.* safely.
    const benchmark = {
      metadata: { skill_name: 'x' },
      runs: [],
      run_summary: {},
      per_phase: {
        phases: ['phase3'],
        cases: ["O'Brien"],
        matrix: { "O'Brien": { phase3: { pass_rate: 1, duration_ms: 100, validators: [], missing: false } } },
        artifact_links: {},
      },
    }
    const html = renderDashboard(benchmark)
    // No inline onclick on heatmap cells — clicks are routed through a single
    // delegated listener in the SCRIPT constant.
    expect(html).not.toMatch(/<td class="cell"[^>]*onclick=/)
    // Case id is carried as an HTML attribute, escaped via &#39;
    expect(html).toContain('data-case="O&#39;Brien"')
    expect(html).toContain('data-phase="phase3"')
  })
})

describe('dashboard retry cell rendering', () => {
  it('returns green for round1_ok', () => {
    expect(retryCellColor({ round1_ok: true, rescue: false, exhausted: false })).toBe('green')
  })
  it('returns amber for rescue', () => {
    expect(retryCellColor({ round1_ok: false, rescue: true, exhausted: false })).toBe('amber')
  })
  it('returns red for exhausted', () => {
    expect(retryCellColor({ round1_ok: false, rescue: false, exhausted: true })).toBe('red')
  })
  it('falls back to neutral when no retry metadata is present', () => {
    expect(retryCellColor({})).toBe('neutral')
    expect(retryCellColor(null)).toBe('neutral')
    expect(retryCellColor(undefined)).toBe('neutral')
  })
  it('tooltip shows round/max + rescue or exhausted label', () => {
    expect(retryCellTooltip({ final_round: 2, rescue: true }, 3)).toMatch(/round 2\/3.*rescue/i)
    expect(retryCellTooltip({ final_round: 3, exhausted: true }, 3)).toMatch(/round 3\/3.*exhausted/i)
    expect(retryCellTooltip({ final_round: 1, round1_ok: true }, 3)).toMatch(/round 1\/3/)
  })
  it('tooltip is empty when final_round is missing', () => {
    expect(retryCellTooltip({}, 3)).toBe('')
    expect(retryCellTooltip(null, 3)).toBe('')
    expect(retryCellTooltip(undefined, 3)).toBe('')
  })
})

describe('dashboard heatmap retry integration', () => {
  const RETRY_BENCHMARK = {
    metadata: {
      skill_name: 'qa-plan-orchestrator',
      timestamp: '2026-04-17T00:00:00Z',
      evals_run: ['FEAT-OK', 'FEAT-RESCUE', 'FEAT-EXHAUSTED'],
      max_rounds: 3,
    },
    runs: [],
    run_summary: {},
    per_phase: {
      phases: ['phase4a'],
      cases: ['FEAT-OK', 'FEAT-RESCUE', 'FEAT-EXHAUSTED'],
      matrix: {
        'FEAT-OK': {
          phase4a: {
            pass_rate: 1, duration_ms: 500, validators: [], missing: false,
            round1_ok: true, final_round: 1, rescue: false, exhausted: false,
            run_dir: 'runs/2026-04-17T00-00-00Z/FEAT-OK',
          },
        },
        'FEAT-RESCUE': {
          phase4a: {
            pass_rate: 1, duration_ms: 900, validators: [], missing: false,
            round1_ok: false, final_round: 2, rescue: true, exhausted: false,
            run_dir: 'runs/2026-04-17T00-00-00Z/FEAT-RESCUE',
          },
        },
        'FEAT-EXHAUSTED': {
          phase4a: {
            pass_rate: 0, duration_ms: 1400, validators: [], missing: false,
            round1_ok: false, final_round: 3, rescue: false, exhausted: true,
            run_dir: 'runs/2026-04-17T00-00-00Z/FEAT-EXHAUSTED',
          },
        },
      },
      artifact_links: {},
    },
  }

  it('renders green cell class for round1_ok and amber class for rescue', () => {
    const html = renderDashboard(RETRY_BENCHMARK)
    expect(html).toMatch(/class="cell green"[^>]*data-case="FEAT-OK"/)
    expect(html).toMatch(/class="cell amber"[^>]*data-case="FEAT-RESCUE"/)
  })

  it('renders exhausted cell as an anchor linking to the failure report', () => {
    const html = renderDashboard(RETRY_BENCHMARK)
    expect(html).toMatch(
      /<a [^>]*class="cell red"[^>]*href="runs\/2026-04-17T00-00-00Z\/FEAT-EXHAUSTED\/eval\/failure_report_phase4a\.md"/
    )
  })

  it('sets tooltip title showing round/max and status label', () => {
    const html = renderDashboard(RETRY_BENCHMARK)
    expect(html).toMatch(/title="round 2\/3 — rescue"/)
    expect(html).toMatch(/title="round 3\/3 — exhausted"/)
    expect(html).toMatch(/title="round 1\/3"/)
  })

  it('escapes run_dir and phaseId in the anchor href', () => {
    const malicious = {
      metadata: { skill_name: 'x', max_rounds: 3 },
      runs: [],
      run_summary: {},
      per_phase: {
        phases: ['phase4a'],
        cases: ['FEAT-X'],
        matrix: {
          'FEAT-X': {
            phase4a: {
              pass_rate: 0, duration_ms: 100, validators: [], missing: false,
              round1_ok: false, final_round: 3, rescue: false, exhausted: true,
              run_dir: 'runs/<script>alert(1)</script>/FEAT-X',
            },
          },
        },
        artifact_links: {},
      },
    }
    const html = renderDashboard(malicious)
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('falls back to pass-rate rendering when no retry metadata is present', () => {
    const plain = {
      metadata: { skill_name: 'x' },
      runs: [],
      run_summary: {},
      per_phase: {
        phases: ['phase3'],
        cases: ['FEAT-Y'],
        matrix: { 'FEAT-Y': { phase3: { pass_rate: 0.5, duration_ms: 100, validators: [], missing: false } } },
        artifact_links: {},
      },
    }
    const html = renderDashboard(plain)
    // Existing passRateColor rendering uses inline style, not the retry classes.
    expect(html).toMatch(/<td class="cell"[^>]*style="background:hsl\(60, 60%, 45%\)"/)
  })
})

describe('renderDashboard anchor href — run_dir normalization', () => {
  it('when dashboardDir is provided, exhausted-cell href is a relative path from dashboardDir to run_dir', () => {
    const benchmark = {
      metadata: { skill_name: 'test', timestamp: '', evals_run: ['FEAT1'], max_rounds: 3 },
      runs: [],
      run_summary: { with_skill: {} },
      per_phase: {
        phases: ['phase4a'],
        cases: ['FEAT1'],
        matrix: {
          FEAT1: {
            phase4a: {
              pass_rate: 0, duration_ms: 100, validators: [], llm_grade: null, missing: false,
              round1_ok: false, final_round: 3, rescue: false, exhausted: true,
              run_dir: '/tmp/runs/FEAT1',
            },
          },
        },
        artifact_links: { FEAT1: { phase4a: [] } },
      },
    }
    const html = renderDashboard(benchmark, { dashboardDir: '/tmp/dashboard-out' })
    // Expect href built with relative path: ../runs/FEAT1/eval/failure_report_phase4a.md
    expect(html).toContain('href="../runs/FEAT1/eval/failure_report_phase4a.md"')
    expect(html).not.toContain('href="/tmp/runs/FEAT1/eval/failure_report_phase4a.md"')
  })

  it('when dashboardDir is NOT provided, the exhausted-cell href preserves the run_dir as written (backwards-compat)', () => {
    const benchmark = {
      metadata: { skill_name: 'test', timestamp: '', evals_run: ['FEAT1'], max_rounds: 3 },
      runs: [],
      run_summary: { with_skill: {} },
      per_phase: {
        phases: ['phase4a'],
        cases: ['FEAT1'],
        matrix: {
          FEAT1: {
            phase4a: {
              pass_rate: 0, duration_ms: 100, validators: [], llm_grade: null, missing: false,
              round1_ok: false, final_round: 3, rescue: false, exhausted: true,
              run_dir: 'runs/FEAT1',
            },
          },
        },
        artifact_links: { FEAT1: { phase4a: [] } },
      },
    }
    const html = renderDashboard(benchmark)
    expect(html).toContain('href="runs/FEAT1/eval/failure_report_phase4a.md"')
  })
})
