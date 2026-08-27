// The page's render functions, CALLED — not grepped for.
//
// WHY THIS FILE EXISTS. The module-boundary suite verifies the shell and import
// graph, but it cannot catch what the rendered provenance banner says. Its
// first version rendered the
// differences into `dl.kv`, whose first column is 136px, and the field names are
// longer than that, so the values landed on top of the labels. A screenshot
// found it. Nothing else could have.
//
// WHAT THIS FILE CAN AND CANNOT DO, stated up front so nobody mistakes it for
// more. It asserts on `textContent` and on STRUCTURE. It does not measure pixels
// and it must not start: this repo has a whole skill for image comparison and
// its own history of false alarms from it, and a viewer with three states per row
// does not need a pixel baseline — it needs somebody to be able to call
// `provenanceBanner()` in a test. So the 136px bug is pinned here by the
// structural decision its fix rests on (the differences are not in a `dl`), which
// is the strongest honest proxy available without rendering.
//
// The shared harness composes the real browser-native modules against jsdom and
// publishes the same public actions the browser entry point publishes.
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { digestRow } from '../static/views/annotations-digest.mjs'
import { createDashboardWindow } from './dashboardHarness.mjs'

let win

beforeAll(() => {
  win = createDashboardWindow().window
})

// The three states the field set supports, as view models rather than as
// hand-built DOM. `reportProvenance` is the producer and its own tests pin the
// verdicts; these are the shapes it emits.
const AGREES = { stamped: true, comparable: true, reason: null, agrees: true, differences: [] }
const UNSTAMPED = { ...AGREES, stamped: false }
const DISAGREES = {
  stamped: true,
  comparable: true,
  reason: null,
  agrees: false,
  differences: [
    { field: 'completeness.violations', committed: 2, recomputed: 1 },
    {
      field: 'completeness.violation_types',
      committed: ['missing_declared_artifact@phase5a::1', 'missing_declared_artifact@phase5a::1'],
      recomputed: ['missing_declared_artifact@phase5a::1'],
    },
  ],
}
const DECLINED = {
  stamped: true,
  comparable: false,
  reason: "the run's status changed since the report was written (in_progress -> abandoned)",
  agrees: null,
  differences: [],
}

describe('the page script is reachable as functions, not only as source', () => {
  it('exposes the render functions this file calls', () => {
    for (const name of ['provenanceBanner', 'headlineCallout', 'executionContractBanner', 'runtimeEvidenceCard', 'el']) {
      expect(typeof win[name], `${name} must be callable from a test`).toBe('function')
    }
  })

  it('dismisses the static asset-load guard after the module graph composes', () => {
    const guard = win.document.querySelector('#asset-load-guard')

    expect(guard).not.toBeNull()
    expect(guard.hidden).toBe(true)
  })
})

describe('annotation digest navigation', () => {
  it('opens a run directly when its feature route is unavailable', async () => {
    const browser = new JSDOM('<!doctype html><body><div id="failure"></div></body>', { url: 'http://localhost/' }).window
    const unavailableFeatureRoute = vi.fn(() => ({ ok: false, status: 503 }))
    const openRun = vi.fn()
    const row = digestRow({ document: browser.document }, {
      severity: 'note', skill: 'qa-browser-test', feature: 'BCIN-8194', run_id: 'run-1',
      target: { kind: 'run' }, body: 'inspect this run', created_at: '2026-08-03T00:00:00Z',
    }, openRun)
    const link = row.querySelector('a')
    const click = new browser.MouseEvent('click', { bubbles: true, cancelable: true })

    if (link.dispatchEvent(click)) unavailableFeatureRoute()
    await Promise.resolve()

    expect(click.defaultPrevented).toBe(true)
    expect(unavailableFeatureRoute).not.toHaveBeenCalled()
    expect(openRun).toHaveBeenCalledWith('qa-browser-test', 'BCIN-8194', 'run-1')
  })
})

describe('runtimeEvidenceCard', () => {
  it('distinguishes configured and actually-used proxy and manifests inventory lanes', () => {
    const card = win.runtimeEvidenceCard({
      browser_connectivity: {
        status: 'ready', mode: 'proxy', requested_origin: 'https://tec', reached_origin: 'https://tec',
        configured_proxy: 'http://proxy:8888', used_proxy: 'http://proxy:8888',
        direct_probe: { ok: false, http_code: '000' }, proxy_probe: { ok: true, http_code: '200' },
        config_path: '/run/context/playwright.config.json',
      },
      inventory_reuse: { status: 'valid', store_path: '/repo/environments/tec/inventory', metadata_sha256: 'abc', selected: [{ name: 'Existing Dashboard' }] },
      lane_accounts: { mode: 'parallel', effective_lane_count: 2, store_path: '/repo/environments/tec/inventory', assignments: [
        { lane: 1, username: 'admin-1', unit_id: 'u1' }, { lane: 2, username: 'admin-2', unit_id: 'u2' },
      ] },
    })
    expect(card.textContent).toContain('proxy actually usedhttp://proxy:8888')
    expect(card.textContent).toContain('Existing Dashboard')
    expect(card.textContent).toContain('lane 1: admin-1')
    expect(card.textContent).toContain('/repo/environments/tec/inventory')
  })
})

describe('executionContractBanner', () => {
  it('makes v3 explicit and says it dictates artifact applicability', () => {
    const banner = win.executionContractBanner({
      version: 3,
      label: 'v3',
      status: 'valid',
      source: '/run/coverage_execution_manifest.json',
      contradictions: [],
    })
    expect(banner.textContent).toContain('Execution contract: v3')
    expect(banner.textContent).toContain('dictates')
    expect(banner.textContent).toContain('/run/coverage_execution_manifest.json')
  })

  it('renders mixed evidence as an invalid red contract instead of guessing', () => {
    const banner = win.executionContractBanner({
      version: 3,
      label: 'v3',
      status: 'invalid_mixed',
      source: '/run/coverage_execution_manifest.json',
      contradictions: ['test_progress.md is a v2 artifact but the manifest declares v3'],
    })
    expect(banner.className).toContain('red')
    expect(banner.textContent).toContain('INVALID/MIXED CONTRACT')
    expect(banner.textContent).toContain('test_progress.md')
  })
})

describe('provenanceBanner', () => {
  it('renders nothing at all for a stamped report that agrees', () => {
    // A banner on every healthy run is one readers learn to scroll past, which
    // is how the one that matters gets missed.
    expect(win.provenanceBanner(AGREES)).toBeNull()
    expect(win.provenanceBanner(null)).toBeNull()
  })

  it('says origin unproven for an unstamped report, and does not call it hand-edited', () => {
    const banner = win.provenanceBanner(UNSTAMPED)

    expect(banner.className).toContain('amber')
    expect(banner.textContent).toContain('Origin unproven')
    expect(banner.textContent).toContain('no generated_at stamp')
    // The distinction 0.15.74.0 shipped and 0.15.75.0 narrowed: an unstamped file
    // is one whose origin cannot be established, which an OLD file and a
    // fabricated one both satisfy. So assert the CORRECTIVE reading is present
    // rather than that a word is absent — an earlier version of this test grepped
    // for "hand-edited" with a negative lookahead for the page's own curly quote,
    // which could only ever fail on a change of quote style.
    expect(banner.textContent).toMatch(/cannot be established/)
    expect(banner.textContent).toMatch(/not retro-filled/)
    expect(banner.className).not.toContain('red')
  })

  it('shows BOTH sets of numbers, per field, when the report disagrees with its trace', () => {
    const banner = win.provenanceBanner(DISAGREES)

    expect(banner.className).toContain('red')
    expect(banner.textContent).toContain('disagrees with its own trace')
    for (const row of DISAGREES.differences) {
      expect(banner.textContent).toContain(row.field)
    }
    // BOTH values, each read off ITS OWN node rather than probed for as a digit
    // anywhere in the banner. `toContain('1')` used to satisfy this test from the
    // fixture's `…@phase5a::1` text whether the recomputed value rendered or not —
    // a genuinely vacuous assertion, caught in review.
    const violationsRow = [...banner.querySelectorAll('div')]
      .find((node) => node.firstChild?.textContent === 'completeness.violations')
    const [committedLine, recomputedLine] = [...violationsRow.children].slice(1)

    expect(committedLine.textContent).toMatch(/^committed\s*2$/)
    expect(recomputedLine.textContent).toMatch(/^recomputed\s*1$/)
  })

  // THE LAYOUT REGRESSION, pinned structurally. `dl.kv`'s first column is 136px
  // and these field names are longer, so the value column rendered on top of the
  // label. This asserts the decision the fix rests on rather than the geometry it
  // produced: the differences are their own stacked rows, not definition-list
  // pairs. If somebody moves them back into a `dl`, this fails.
  it('does not render the differences into a definition list', () => {
    const banner = win.provenanceBanner(DISAGREES)

    expect(banner.querySelectorAll('dl')).toHaveLength(0)
    expect(banner.querySelectorAll('dt')).toHaveLength(0)
  })

  // The other half of the same bug: the label and its two values have to be
  // separate block children, so a long violation set wraps under its own field
  // name instead of beside it. One node per difference, three lines inside it.
  it('gives every difference its own row carrying the field name and both values', () => {
    const banner = win.provenanceBanner(DISAGREES)
    const fieldLabels = [...banner.querySelectorAll('.muted')].map((node) => node.textContent)

    expect(fieldLabels).toEqual(DISAGREES.differences.map((row) => row.field))
    for (const label of fieldLabels) {
      const row = [...banner.querySelectorAll('div')].find((node) => node.firstChild?.textContent === label)
      expect(row.children, `${label} must render its label and both values as separate lines`).toHaveLength(3)
    }
  })

  // THE CORNER THAT MADE THE DEFAULT STAMP DANGEROUS, and the reason `comparable`
  // is in the silence guard. `checkCompleteness` stands down for an `in_progress`
  // run and records `not_yet_evaluated` with zero violations. Before the default
  // stamp such a report was unstamped, so it classified as `abandoned`, carried the
  // real violations, and got the unstamped banner anyway. Now it is stamped and
  // honestly records the stood-down verdict — and once the run dies, a fresh
  // reduction disagrees on STATUS, which declines the comparison. Silence there
  // showed a crashed run as a clean gate behind a "committed report" badge.
  // Reproduced against real reducers: committed `not_yet_evaluated / 0` versus a
  // recomputed `fail / 1 missing_declared_artifact`, banner `null`.
  it('does NOT stay silent for a stamped report whose comparison was declined', () => {
    const banner = win.provenanceBanner(DECLINED)

    expect(banner, 'a declined comparison on a stamped report must still be surfaced').not.toBeNull()
    expect(banner.textContent).toContain('Not checked against its trace')
    // Declined is not disagreement. The numbers are not presented as wrong, so it
    // stays amber — collapsing "cannot compare" into "disagrees" is what the
    // reducer's three-answers discipline exists to prevent.
    expect(banner.className).toContain('amber')
    expect(banner.className).not.toContain('red')
    expect(banner.textContent).toContain("the run's status changed")
    // It has to name the gate specifically: the stood-down verdict is the field a
    // reader would otherwise take at face value.
    expect(banner.textContent).toMatch(/completeness gate/i)
  })

  it('renders the decline reason for an unstamped report too, rather than a blank', () => {
    const banner = win.provenanceBanner({ ...DECLINED, stamped: false })

    expect(banner.className).toContain('amber')
    expect(banner.textContent).toContain('Origin unproven')
    expect(banner.textContent).toContain("the run's status changed")
  })

  // The silence that IS correct, kept explicit so the guard above cannot be
  // widened into "always render" without failing something.
  it('stays silent only when the report is stamped and the comparison actually ran and agreed', () => {
    expect(win.provenanceBanner(AGREES)).toBeNull()
    expect(win.provenanceBanner({ ...AGREES, comparable: false, agrees: null })).not.toBeNull()
    expect(win.provenanceBanner({ ...AGREES, agrees: false })).not.toBeNull()
    expect(win.provenanceBanner(UNSTAMPED)).not.toBeNull()
  })

  it('says agreement is not evidence of origin when an unstamped report agrees', () => {
    // The trap this sentence exists to close: a copy of another run's report can
    // agree field for field with a directory it was never reduced from.
    expect(win.provenanceBanner(UNSTAMPED).textContent).toContain('not evidence of origin')
  })
})

describe('headlineCallout', () => {
  const HEADLINE = Object.freeze({
    phases_total: 14,
    phases_closed: 9,
    phases_not_run: 4,
    phases_failed: 1,
    phases_recovered: 2,
    errors_recorded: 3,
    gate_failures: 2,
    gate_verdict: 'fail',
    outstanding: 1,
    wall_clock_ms: 5_400_000,
    llm_tokens_total: 30,
    llm_tokens_source: 'mixed',
    llm_tokens_unmeasured_calls: 2,
    llm_cost_usd: null,
    llm_cost_status: 'unavailable',
  })

  it('states each tally separately and never sums them', () => {
    const text = win.headlineCallout(HEADLINE).textContent

    for (const value of [14, 9, 4, 1, 3, 2]) expect(text).toContain(String(value))
    expect(text).toContain('never added together')
    // 3 errors + 2 gate failures + 1 outstanding is not 6 of anything, and a
    // reader shown a 6 would triage a run that does not exist.
    expect(text).not.toMatch(/\b6\b/)
  })

  it('singularises the outstanding violation count', () => {
    expect(win.headlineCallout(HEADLINE).textContent).toContain('1 violation.')
    expect(win.headlineCallout({ ...HEADLINE, outstanding: 2 }).textContent).toContain('2 violations.')
  })

  it('goes red on a failed phase and amber on an outstanding violation alone', () => {
    expect(win.headlineCallout(HEADLINE).className).toContain('red')
    expect(win.headlineCallout({ ...HEADLINE, phases_failed: 0 }).className).toContain('amber')
    expect(win.headlineCallout({ ...HEADLINE, phases_failed: 0, outstanding: 0 }).className.trim()).toBe('callout')
  })

  it('mentions a recovered phase only when one recovered', () => {
    expect(win.headlineCallout(HEADLINE).textContent).toContain('2 recovered')
    expect(win.headlineCallout({ ...HEADLINE, phases_recovered: 0 }).textContent).not.toContain('recovered')
  })

  it('renders finalized wall clock and qualified aggregate tokens as headline chips', () => {
    const node = win.headlineCallout(HEADLINE)
    const chips = [...node.querySelectorAll('.tag')].map((row) => row.textContent)
    expect(chips).toContain('wall clock 1h 30m')
    expect(chips).toContain('30 tokens · mixed · 2 calls unmeasured')
    expect(chips).toContain('USD unavailable')
    expect(node.textContent).not.toContain('$0.00')
    expect(node.textContent).not.toMatch(/\$\d/)
  })

  it('renders labeled USD chips for exact, estimated, and partial totals', () => {
    const chipsOf = (over) => [...win.headlineCallout({ ...HEADLINE, llm_cost_usd: 0.03, ...over })
      .querySelectorAll('.tag')].map((row) => row.textContent)
    expect(chipsOf({ llm_cost_status: 'exact' })).toContain('$0.03 · exact')
    expect(chipsOf({ llm_cost_status: 'estimated' })).toContain('$0.03 · estimated')
    expect(chipsOf({ llm_cost_status: 'partial' })).toContain('$0.03 · partial')
  })

  it('labels a zero-call none total so $0.00 is not read as a billed guess', () => {
    const chips = [...win.headlineCallout({ ...HEADLINE, llm_cost_usd: 0, llm_cost_status: 'none' })
      .querySelectorAll('.tag')].map((row) => row.textContent)
    expect(chips).toContain('$0.00 · none')
  })
})
