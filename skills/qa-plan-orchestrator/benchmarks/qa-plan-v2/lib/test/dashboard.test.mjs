import { describe, it, expect } from 'vitest'
import { renderDashboard } from '../../dashboard.mjs'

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
