import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { filterFromState, searchFromState, stateFromSearch, DEFAULT_STATE } from '../../../ui/js/state.js'
import { resultCell } from '../../../ui/js/render/result.js'
import { renderScorecard } from '../../../ui/js/render/scorecard.js'
import { renderPipeline } from '../../../ui/js/render/pipeline.js'
import { renderQueue } from '../../../ui/js/render/queue.js'
import { renderFix } from '../../../ui/js/render/fix.js'
import { renderCoverage } from '../../../ui/js/render/drilldown.js'

const base = (patch) => ({ ...DEFAULT_STATE, ...patch })

describe('UI state (pure)', () => {
  it('presets resolve relative to today; "all" sends no date filter', () => {
    expect(filterFromState(base({ range: '7d' }), '2026-11-14').filter).toEqual({ from: '2026-11-08', to: '2026-11-14' })
    expect(filterFromState(base({ range: 'all', project: 'BCIN' }), '2026-11-14').filter).toEqual({ project: 'BCIN' })
  })
  it('a backwards custom range is an error and sends no dates', () => {
    expect(filterFromState(base({ range: 'custom', from: '2026-11-10', to: '2026-11-01' }), '2026-11-14')).toEqual({ filter: {}, error: '“From” is after “To”.' })
  })
  it('URL state round-trips and the search box stays out of the URL', () => {
    const state = base({ range: '30d', view: 'LibraryHome', bdMetric: 'fallback', ddQuery: 'TC1' })
    expect(searchFromState(state)).toBe('?range=30d&view=LibraryHome&bdMetric=fallback')
    expect(stateFromSearch(searchFromState(state))).toEqual({ ...state, ddQuery: '' })
  })
})

describe('resultCell never shows a number for missing data', () => {
  it.each([
    [{ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira', value: null }, 'Not collected yet: Jira'],
    [{ state: 'error', reason: 'INVARIANT:rate-consistency', value: null }, 'Couldn’t calculate: INVARIANT:rate-consistency'],
    [{ state: 'unavailable', value: null, k: 0, n: 0 }, 'nothing to measure'],
    [{ state: 'later-stage', reason: 'STAGE_3', value: null }, 'Stage 3'],
  ])('%j', (result, text) => {
    const html = resultCell(result)
    expect(html).toContain(text)
    expect(html).not.toMatch(/\d+%/)
  })

  it('a partial rate shows its value, k/n, pending and a partial badge with the reasons', () => {
    const html = resultCell({ state: 'partial', kind: 'rate', value: 0.25, k: 1, n: 4, pending: 2, corrected: 0, ci: { lower: 0.05, upper: 0.7 }, reasons: ['SOURCE_PARTIAL:qa-wdio-fix-jobs'] })
    expect(html).toContain('25%')
    expect(html).toContain('1 / 4 · 2 pending')
    expect(html).toContain('title="Some qa-wdio-fix-jobs runs could not be fully read\nSee Data coverage for the files."')
    expect(html).not.toContain('SOURCE_PARTIAL')
  })
})

describe('renderScorecard', () => {
  it('renders one row per skill with three cells, missing results as a dash', () => {
    const html = renderScorecard([{ metricId: 'areview.coverage', state: 'ok', kind: 'rate', value: 0.97, k: 308, n: 318, pending: 0, corrected: 0, ci: { lower: 0.94, upper: 0.98 } }])
    expect((html.match(/<tr>/g) ?? []).length).toBe(10)
    expect(html).toContain('97%')
    expect(html).toContain('filing is the claim')
  })
  it('defect filing recall is a fixed note: the two function recalls cover it (SPEC-stage-3 §2)', () => {
    const html = renderScorecard([{ metricId: 'defect.discovery-coverage', state: 'ok', kind: 'rate', value: 0.25, k: 1, n: 4, pending: 0, corrected: 0, ci: { lower: 0.05, upper: 0.7 } }])
    expect(html).toContain('— covered by New feature test and Automation review recall')
    expect(html).not.toContain('25%')
    expect(html).not.toContain('discovered on your features')
  })
})

describe('renderFix funnel with GitHub outcomes', () => {
  const withFix = (tc, fix) => ({ id: tc, date: '2026-10-30', tc, triage: 'script', hand: null, fix: { tc, bounced: false, ...fix } })
  it('counts merged and stayed-green steps from the settled fix facts', () => {
    const html = renderFix([
      withFix('A', { step: 'merged', outcome: 'green' }), withFix('B', { step: 'merged', outcome: 'refailed' }),
      withFix('C', { step: 'pr', outcome: 'open' }), withFix('D', { step: 'plan', outcome: 'open' }),
    ])
    expect(html).toMatch(/Merged<\/[^>]+>[\s\S]*?>2</)
    expect(html).toMatch(/Stayed green 14 days<\/[^>]+>[\s\S]*?>1</)
    expect(html).not.toContain('Milestone 2')
  })
})

describe('renderQueue (Needs your input)', () => {
  const item = { id: 'defect-verdict:defect:BCIN-1', kind: 'defect-verdict', rowId: 'defect:BCIN-1', title: 'BCIN-1', question: 'Is this AI-claimed defect real?', detail: 'Resolution Done <b>', answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }] }
  it('renders each question with a required reason and one button per answer, escaped', () => {
    const html = renderQueue([item])
    expect(html).toContain('Is this AI-claimed defect real?')
    expect(html).toContain('Resolution Done &lt;b&gt;')
    expect(html).toMatch(/<textarea[^>]*data-reason-for="defect-verdict:defect:BCIN-1"[^>]*required/)
    expect(html).toMatch(/<button[^>]*data-item="defect-verdict:defect:BCIN-1"[^>]*data-answer="not-real"[^>]*>Not real<\/button>/)
  })
  it('says so when nothing needs input', () => {
    expect(renderQueue([])).toContain('Nothing needs your input right now.')
  })

  const prod = (tc, group) => ({ id: `prod-call:pipeline-tc:${group}:JOB:${tc}`, kind: 'prod-call', rowId: `pipeline-tc:${group}:JOB:${tc}`, group, title: tc,
    question: 'Was this possible-prod failure a product issue?', detail: `Called possible prod on ${group}`, answers: [{ id: 'product', label: 'Product issue' }, { id: 'not-product', label: 'Not product' }] })

  it('groups possible-prod questions by their latest call day, newest open, with one bulk answer per day', () => {
    const html = renderQueue([item, prod('TC2', '2026-11-01'), prod('TC1', '2026-10-15'), prod('TC9', '2026-10-15')])
    expect(html.indexOf('BCIN-1')).toBeLessThan(html.indexOf('data-group="2026-11-01"'))
    expect(html).toMatch(/<details[^>]*data-group="2026-11-01"[^>]*open/)
    expect(html).not.toMatch(/<details[^>]*data-group="2026-10-15"[^>]*open/)
    expect(html).toContain('Possible-prod calls last seen 2026-10-15 (2 TCs)')
    expect(html).toMatch(/data-reason-for="group:2026-10-15"/)
    expect(html).toMatch(/<button[^>]*data-bulk-group="2026-10-15"[^>]*data-bulk-answer="not-product"[^>]*>Not product: all 2<\/button>/)
    expect(html).toMatch(/<li class="queue-item" data-item-id="prod-call:pipeline-tc:2026-10-15:JOB:TC1"/)
  })
})

describe('mobile layout', () => {
  it('table scrollers are positioned, so visually-hidden labels inside cannot widen the page', () => {
    const css = readFileSync(fileURLToPath(new URL('../../../ui/styles/components.css', import.meta.url)), 'utf8')
    expect(css).toMatch(/\.table-scroll \{[^}]*position: relative/)
  })
  // T22 live check at 390 px: a "Not collected yet: GitHub" chip in an overview card's narrow fact
  // column widened the page by 8 px; chips there wrap inside their column.
  it('chips in an overview card fact wrap, so a long source name cannot widen the page', () => {
    const css = readFileSync(fileURLToPath(new URL('../../../ui/styles/function.css', import.meta.url)), 'utf8')
    expect(css).toMatch(/\.fn-facts dd \.chip \{[^}]*white-space: normal/)
  })
})

describe('guardrail tiles', () => {
  it('include the unchecked possible-prod calls tile', async () => {
    const { GUARDRAILS } = await import('../../../ui/js/render/scorecard.js')
    const { renderTiles } = await import('../../../ui/js/render/tiles.js')
    expect(GUARDRAILS).toContain('areview.unchecked-prod')
    const r = { metricId: 'areview.unchecked-prod', state: 'ok', kind: 'rate', value: 0.5, k: 1, n: 2, pending: 0, corrected: 0, ci: null, reasons: [] }
    expect(renderTiles(['areview.unchecked-prod'], [r])).toContain('Prod calls left unchecked')
  })
})

describe('renderPipeline shows review-page revisions of the first call', () => {
  const tc = (tc, triage, finalTriage) => ({ id: tc, date: '2026-10-30', tc, triage, finalTriage, hand: null, fallbackReason: null })
  it('lists each revised TC with first call → final, and says it counts as a false first call', () => {
    const html = renderPipeline([tc('BCIN-6468_03', 'script', 'possible-prod'), tc('TC85322', 'possible-prod', 'script'), tc('TC1', 'image', 'image')], [], {})
    expect(html).toContain('Revised on the review page (2)')
    expect(html).toContain('BCIN-6468_03')
    expect(html).toMatch(/Script\s*→\s*Possible prod/)
    expect(html).toContain('false first call')
    expect(html).not.toContain('>TC1<')
  })

  it('says a revision from Possible prod to Known issue is a correct call (owner 2026-11-16)', () => {
    const html = renderPipeline([tc('TC2', 'possible-prod', 'known')], [], {})
    expect(html).toMatch(/Possible prod\s*→\s*Known issue/)
    expect(html).toContain('to Known issue = a correct prod call')
  })
  it('health panel counts distinct days per family, not one per view dump', () => {
    const day = (date, view) => ({ date, group: 'Afternoon', view, jobs: 10, passed: 8 })
    const html = renderPipeline([tc('TC1', 'image', 'image')], [day('2026-10-20', 'LibraryHome'), day('2026-10-20', 'CustomAppWebTest'), day('2026-10-21', null)], {})
    expect(html).toContain('30 job runs · 2 days')
    expect(html).not.toContain('>LibraryHome<')
  })
  it('says so when nothing was revised', () => {
    expect(renderPipeline([tc('TC1', 'image', 'image')], [], {})).toContain('No first calls were revised on a review page in this range.')
  })
})

describe('English-only page (owner 2026-11-15)', () => {
  const html = readFileSync(fileURLToPath(new URL('../../../ui/index.html', import.meta.url)), 'utf8')
  it('asks browsers not to translate and uses no locale-drawn date pickers', () => {
    expect(html).toMatch(/<html lang="en" translate="no"/)
    expect(html).toContain('<meta name="google" content="notranslate">')
    expect(html).not.toMatch(/type="date"/)
    expect(html).toMatch(/id="range-from"[^>]*placeholder="YYYY-MM-DD"/)
  })
  it('a typed date that is not YYYY-MM-DD is an English error', () => {
    expect(filterFromState(base({ range: 'custom', from: '2026/11/01' }), '2026-11-14').error).toBe('“From” is not a date.')
  })
})

describe('Data coverage: stuck units (SPEC-no-silent-pending §3)', () => {
  const sources = [{ sourceId: 'jira', status: 'ok', itemsRead: 3, quarantined: [], warnings: [] }]
  it('lists each stuck unit with its metric, row and why', () => {
    const html = renderCoverage({ sources, stuckUnits: [{ metricId: 'run.detection.precision', rowId: 'run-finding:B:r1:I-01', code: 'pending-no-key', why: 'card-missing', due: '2026-11-17', text: 'no key <b>' }] })
    expect(html).toContain('1 pending unit is stuck')
    expect(html).toContain('run-finding:B:r1:I-01')
    expect(html).toContain('card due 2026-11-17 is missing from Needs your input')
    expect(html).toContain('no key &lt;b&gt;')
  })
  it('shows nothing when no unit is stuck', () => {
    expect(renderCoverage({ sources, stuckUnits: [] })).not.toContain('stuck')
    expect(renderCoverage({ sources })).not.toContain('stuck')
  })
})

describe('Data coverage: label conflicts (SPEC-stage-3 §1)', () => {
  const sources = [{ sourceId: 'jira', status: 'ok', itemsRead: 3, quarantined: [], warnings: [] }]
  it('lists each conflicting key as a Jira link under "Label conflicts"', () => {
    const html = renderCoverage({ sources, labelConflicts: ['BCIN-61', 'BCIN-62'] })
    expect(html).toContain('Label conflicts (AI claim and ai-missed)')
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-61"')
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-62"')
  })
  it('shows nothing about conflicts when there are none or the field is absent', () => {
    expect(renderCoverage({ sources, labelConflicts: [] })).not.toContain('Label conflicts')
    expect(renderCoverage({ sources })).not.toContain('Label conflicts')
  })
})

// T25: RTT verify was renamed Defect verify; no page string, label or comment in ui/ keeps the old name.
describe('the Defect verify rename', () => {
  const UI = fileURLToPath(new URL('../../../ui/', import.meta.url))
  const files = readdirSync(UI, { recursive: true }).filter((f) => /\.(html|js|css)$/.test(f))
  it.each(files)('%s does not say RTT verify', (file) => {
    expect(readFileSync(`${UI}${file}`, 'utf8')).not.toMatch(/RTT verify|Verify \(RTT\)/)
  })
})
