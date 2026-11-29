// Function-tab HTML builders over real API bodies (SPEC-by-function §1-6). Pure.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel, overviewCards, renderTabs, tabFromHash } from '../../../ui/js/render/fnPanel.js'
import { resultCell } from '../../../ui/js/render/result.js'
import { DIM_LABELS } from '../../../ui/js/render/breakdown.js'
import { attempt, step, tm } from '../metrics/taskMetricFixtures.mjs'
import { DIM_FILTERS, searchFromState, stateFromSearch, urlFor } from '../../../ui/js/state.js'
import { TAB_ALIASES } from '../../../ui/js/render/fnConfig.js'
import { FUNCTION_ALIASES } from '../../lib/metrics/functions.mjs'

const source = (ref = 't') => ({ kind: 't', ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage', 'taskmetrics']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const rows = [
  row('pipeline-tc', '2026-11-10:RE_A:BCIN-9416_12', '2026-11-10', { origin: 'areview', tc: 'BCIN-9416_12', triage: 'possible-prod', hand: 'product', handAt: '2026-11-11', inSummary: true, jiraKeys: [] }, { job: 'RE_A', view: 'ReportEditor', source: source('20261110-reporteditor/s.json') }),
  row('defect', 'BCIN-10818', '2026-11-15', { labels: ['ai-filed'], workflow: 'other', tcIds: [], resolution: null, mergedPrs: 0, featureKeys: [], status: 'To Do', created: '2026-11-15T01:00:00.000-0400' }),
  row('defect', 'BCIN-20', '2026-11-14', { labels: ['ai-discovered'], regression: 'yes', workflow: 'pipeline', workflowBasis: 'regression-field', tcIds: [], resolution: null, featureKeys: [], status: 'To Do', created: '2026-11-14T01:00:00.000-0400' }),
  row('defect', 'BCIN-21', '2026-11-13', { labels: ['ai-discovered'], regression: 'new-feature', workflow: 'qa-test-run', workflowBasis: 'regression-field', tcIds: [], resolution: null, featureKeys: ['BCIN-1140'], status: 'To Do', created: '2026-11-13T01:00:00.000-0400' }),
  row('verify', 'BCIN-1', '2026-10-28', { label: 'pass', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: [] }),
  row('author-pr', 'repo#1', '2026-11-01', { key: 'BCIN-1140', merged: true, mergedAt: '2026-11-03', firstCiGreen: true, contract: [{ covered: true }] }),
  // Automation review reads task metrics (SPEC D6): a review_run record gives its cost, its AI time (step ai_seconds, T43B) and elapsed time.
  tm('run-1', { date: '2026-11-16', type: 'review_run', agentVerdict: null, view: 'ReportEditor', pipeline: 'reporteditor', attempts: [attempt(1, 'orchestrate', 38.46, 14881.3)], steps: [step('orchestrate', { ai: 14881.3, usd: 38.46 })] }),
]
const get = (path) => apiResponse(path, new URLSearchParams(), { rows, receipts }, '2026-11-30').body
const functions = get('/api/functions').functions
const fn = (id) => functions.find((f) => f.id === id)

describe('tabs', () => {
  it('seven tabs (Formal verification, then Feature delivery last), one selected; an unknown hash opens Overview', () => {
    expect(renderTabs('defect-verify').match(/role="tab"/g)).toHaveLength(7)
    expect(renderTabs('defect-verify')).toContain('id="tab-defect-verify" aria-selected="true"')
    expect(tabFromHash('#nope')).toBe('overview')
    expect(tabFromHash('#new-feature-test')).toBe('new-feature-test')
  })

  // T25: RTT verify was renamed Defect verify; a saved link to the old tab still opens it.
  it('the verify tab is Defect verify, and the old #rtt-verify hash opens it', () => {
    expect(renderTabs('defect-verify')).toContain('href="#defect-verify" id="tab-defect-verify" aria-selected="true" aria-controls="fn-panel" class="tab">Defect verify</a>')
    expect(tabFromHash('#defect-verify')).toBe('defect-verify')
    expect(tabFromHash('#rtt-verify')).toBe('defect-verify')
    expect(renderTabs(tabFromHash('#rtt-verify'))).toContain('id="tab-defect-verify" aria-selected="true"')
  })

  it('the client tab aliases mirror the server function aliases', () => {
    expect(TAB_ALIASES).toEqual(FUNCTION_ALIASES)
  })
})

describe('function panels', () => {
  it('Automation review: its sections, cost · time · model, the defect to-do and the pipeline drill', () => {
    const html = functionPanel(fn('automation-review'), { drills: get('/api/areview-drills'), untagged: get('/api/untagged') })
    ;['Product issue classification', 'Product issue confirmation', 'Defect filing', 'Cost · time · model', 'By pipeline'].forEach((h) => expect(html).toContain(h))
    // Review metrics only (SPEC-verify-areview-cost D3): no fix section, no Grok bot.
    expect(html).not.toContain('Automation script fixing')
    expect(html).not.toMatch(/Grok/)
    expect(html).toContain('Pipeline-filed defects confirmed real')
    expect(html).toContain('AI defects with no TC in the ticket <span class="muted">(2)</span>')
    expect(html).toContain('BCIN-10818')
    expect(html).toContain('reporteditor') // the pipeline id (SPEC D6), no longer the ReportEditor-or-Afternoon family
    expect(html).toContain('$38.46')
    expect(html).toContain('4.1 h')
  })

  // T22: the automation-review skills sit in the cost table, and the run wall time in the turnaround list.
  it('Automation review lists the automation-review skills and their run wall time', () => {
    const html = functionPanel(fn('automation-review'), { drills: get('/api/areview-drills'), untagged: get('/api/untagged') })
    expect(html).toContain('automation-review hand check')
    expect(html).toContain('<span>Wall time per run</span>')
    expect(html).not.toContain('<span>duration.per-run:areview</span>')
  })

  // T22: the areview tiles are the page's way to the units behind them (and each unit's Evidence).
  it('Automation review has the automation-review triage and hand check sections with labelled tiles', () => {
    const html = functionPanel(fn('automation-review'), { drills: get('/api/areview-drills'), untagged: get('/api/untagged') })
    ;['Product issue classification', 'Product issue confirmation'].forEach((h) => expect(html).toContain(`>${h}</h2>`))
    ;['areview.coverage', 'areview.prod-precision', 'areview.script-precision', 'areview.image-precision', 'areview.rule-share', 'areviewhand.conclusive', 'areviewhand.blocked-by-scope']
      .forEach((id) => expect(html).toContain(`<span>${id}</span>`))
    expect(html).toContain('Possible-prod calls that were product')
    expect(html).not.toContain('(automation-review')
    expect(html).not.toMatch(/<h3>areview/)
  })

  it('Defect verify lists the AI-verified defects; New feature test has the by-feature table with a filter button', () => {
    expect(functionPanel(fn('defect-verify'), { verified: get('/api/verified') })).toContain('Held 30 days')
    const nf = functionPanel(fn('new-feature-test'), { features: get('/api/features') })
    expect(nf).toContain('data-filter-dim="feature" data-filter-value="BCIN-1140"')
    expect(nf).toContain('Approved contract TCs automated in the merged PR')
  })

  it('before the tab lists load, the panel still renders its sections', () => {
    expect(functionPanel(fn('defect-verify'))).toContain('Cost · time · model')
  })

  // SPEC-verify-areview-cost §4.1: Cost by step on the Defect verify tab only.
  it('Defect verify shows Cost by step after the cost block; a tab with no costSteps does not', () => {
    const html = functionPanel(fn('defect-verify'))
    expect(html).toContain('id="h-defect-verify-cost-steps">Cost by step')
    expect(html.indexOf('Cost by step')).toBeGreaterThan(html.indexOf('Cost · time · model'))
    expect(functionPanel({ ...fn('new-feature-test'), costSteps: undefined })).not.toContain('Cost by step')
  })

  it('Overview: one card per function with spend, active time and a turnaround (Feature delivery: none, it has no skills)', () => {
    const html = overviewCards(functions)
    expect(html.match(/class="fn-card"/g)).toHaveLength(6)
    expect(html).toContain('href="#defect-verify"')
  })
})

const JIRA = 'https://strategyagile.atlassian.net/browse/'

describe('headline counts and defect lists (owner 2026-11-17)', () => {
  it('each Overview card leads with its counts', () => {
    const html = overviewCards(functions)
    expect(html).not.toContain('Automation PRs submitted') // moves to the Automation fix tab (later task)
    ;['Defects AI discovered', 'Jobs reviewed', 'Hand repros done (by TC)',
      'Defects verified: pass', 'Defects verified: failed', 'Defects verified: blocked', 'Features with an approved plan', 'Features tested with qa-test-run', 'New-feature defects found by AI']
      .forEach((label) => expect(html).toContain(label))
    expect(html.match(/class="fn-counts"/g)).toHaveLength(5)
    // owner 2026-11-17: a failed verify is not fixed, an environment not up to date, or a PR not merged
    expect(html).toContain('ai-verify-failed · not fixed, environment behind or PR not merged')
  })

  it('the verified list shows a failed verify as still reproducing and a block as blocked (SPEC-verify-labels)', () => {
    const defect = (key, result, outcome) => ({ key, resolved: null, verified: '2026-11-20', result, labelName: null, outcome, featureKeys: [] })
    const html = functionPanel(fn('defect-verify'), { verified: { defects: [defect('BCIN-3', 'fail', 'still-reproduces'), defect('BCIN-2', 'block', 'fell-back')] } })
    expect(html).toContain('AI verify failed')
    expect(html).toContain('Still reproduces')
    expect(html).toContain('AI verify blocked')
    expect(html).toContain('Fell back to a person')
  })

  it('each tab shows the same counts at the top, before its sections', () => {
    const html = functionPanel(fn('defect-verify'))
    expect(html.indexOf('class="fn-counts"')).toBeGreaterThan(-1)
    expect(html.indexOf('class="fn-counts"')).toBeLessThan(html.indexOf('h-defect-verify-0'))
  })

  it('defect keys are Jira links that open in a new tab', () => {
    const verified = functionPanel(fn('defect-verify'), { verified: get('/api/verified') })
    expect(verified).toContain(`<a class="mono jira-link" href="${JIRA}BCIN-1" target="_blank" rel="noopener noreferrer">BCIN-1</a>`)
    const automation = functionPanel(fn('automation-review'), { drills: get('/api/areview-drills'), untagged: get('/api/untagged'), aiDefects: get('/api/ai-defects') })
    expect(automation).toContain(`href="${JIRA}BCIN-10818"`)
  })

  it('Automation review lists the AI regression defects (ai-discovered, Regression = Yes) and the Regression split', () => {
    const html = functionPanel(fn('automation-review'), { drills: get('/api/areview-drills'), untagged: get('/api/untagged'), aiDefects: get('/api/ai-defects') })
    expect(html).toContain('Regression defects found by AI <span class="muted">(1)</span>')
    expect(html).toContain(`href="${JIRA}BCIN-20"`)
    expect(html).toContain('Regression field only')
    expect(html).toMatch(/By the Jira Regression field: Yes 1 · Found by new feature testing 1 · No 0 · Not set 1/)
  })

  it('New feature test lists the AI defects found by new feature testing', () => {
    const html = functionPanel(fn('new-feature-test'), { features: get('/api/features'), aiDefects: get('/api/ai-defects') })
    expect(html).toContain('New-feature defects found by AI <span class="muted">(1)</span>')
    expect(html).toContain(`href="${JIRA}BCIN-21"`)
  })
})

describe('New feature test → By feature cost columns (SPEC-unit-details §2.8)', () => {
  const cost = (usd, k, n, shared = 0) => ({ usd, k, n, shared })
  const body = {
    features: get('/api/features').features.map((f, i) => ({ ...f, cost: { skills: { 'qa-test-plan': cost(8.45, 1, 1), 'qa-test-run': cost(10, 1, 2, i === 0 ? 1 : 0), 'qa-wdio-author': cost(null, 0, 0) }, total: cost(18.45, 2, 3, i === 0 ? 1 : 0) } })),
    all: { cost: { skills: { 'qa-test-plan': cost(8.45, 1, 1), 'qa-test-run': cost(20, 2, 2), 'qa-wdio-author': cost(null, 0, 0) }, total: cost(28.45, 3, 3) } },
  }
  const html = functionPanel(fn('new-feature-test'), { features: body, aiDefects: get('/api/ai-defects') }).split('id="h-by-feature"')[1]
  // T43B: the cells count task-metric records (featureCost.mjs, T39), so the coverage says records, not sessions.
  it('three skill cost columns and a total, with coverage in records, a shared marker and — for no record', () => {
    ;['Plan cost', 'Run cost', 'Author cost', 'Total cost'].forEach((h) => expect(html).toContain(h))
    expect(html).toContain('$8.45')
    expect(html).toContain('1 / 2 records')
    expect(html).not.toContain('sessions')
    expect(html).toMatch(/class="stage-tag"[^>]*title="[^"]*another feature[^"]*">shared/)
  })
  it('an All features row whose total is the function Spend, under the Total cost header', () => {
    expect(html).toContain('All features')
    const headers = [...html.split('<thead>')[1].split('</thead>')[0].matchAll(/<th[\s>][\s\S]*?<\/th>/g)].map((m) => m[0])
    const cells = [...html.split('<tfoot>')[1].split('</tfoot>')[0].matchAll(/<t[hd][\s>][\s\S]*?<\/t[hd]>/g)].map((m) => m[0])
    expect(cells).toHaveLength(headers.length)
    expect(cells[headers.findIndex((h) => h.includes('Total cost'))]).toContain('$28.45')
    expect(cells[headers.findIndex((h) => h.includes('Plan cost'))]).toContain('$8.45')
  })
})

describe('New feature test → Escapes (SPEC-stage-3 §6)', () => {
  const html = functionPanel(fn('new-feature-test'))
  it('the escape.recall tile is labelled "against escapes"', () => {
    expect(html).toMatch(/<span>escape\.recall<\/span>[\s\S]*?<p class="tile-sub">against escapes<\/p>/)
  })
  it('rate tiles with something to measure carry the units link; empty tiles and by-feature cells do not (SPEC-data-accuracy §4.5)', () => {
    const full = functionPanel(fn('new-feature-test'), { features: get('/api/features'), aiDefects: get('/api/ai-defects') })
    const [tiles, featureSection = ''] = full.split('id="h-by-feature"')
    const tileArticles = tiles.split('<article class="tile">').slice(1)
    // defect.precision is workflow-scoped on the tab and /api/rows cannot split it that way: no link.
    const workflowScoped = (t) => t.includes('<span>defect.precision</span>')
    tileArticles.filter(workflowScoped).forEach((t) => expect(t).not.toContain('data-units='))
    const withData = tileArticles.filter((t) => /\d+ \/ \d+/.test(t) && !workflowScoped(t))
    expect(withData.length).toBeGreaterThan(0)
    withData.forEach((t) => expect(t).toMatch(/data-units="[^"]+">Show the [\d,]+ behind this<\/button>/))
    tileArticles.filter((t) => t.includes('nothing to measure')).forEach((t) => expect(t).not.toContain('data-units='))
    expect(featureSection).not.toContain('data-units=')
  })
  it('the Escapes section carries the counts, the codebook line, the weekly table and the confirmed list', () => {
    ;['Escape candidates waiting', 'Codebook: not yet (0 of about 10 confirmed escapes)', 'Escapes by week', 'Confirmed escapes', 'No confirmed escapes yet.']
      .forEach((text) => expect(html).toContain(text))
  })
})

// X7b: the qa-test-explore outcomes from its explore_run task-metric records.
describe('New feature test → Exploration', () => {
  const explore = tm('explore_run:R1', {
    date: '2026-11-27', skill: 'qa-test-explore', type: 'explore_run', runId: 'R1', roundId: 'BCIN-1140@explore-R1', pipeline: 'unknown', agentVerdict: 'ok',
    context: { jira_key: 'BCIN-1140', replays: 2, candidates: 1, bombadil_only: 1, triaged: 3, live_minutes: 55.4 },
  })
  const nft = apiResponse('/api/functions', new URLSearchParams(), { rows: [...rows, explore], receipts }, '2026-11-30').body.functions.find((f) => f.id === 'new-feature-test')
  const html = functionPanel(nft)
  const tileOf = (id) => html.split('<article class="tile">').find((t) => t.includes(`<span>${id}</span>`)) ?? ''

  it('has an Exploration section with the four explore tiles, labelled', () => {
    expect(html).toContain('>Exploration</h2>')
    ;['Confirmed explore candidates', 'Bombadil-only findings triaged real', 'Explore replays confirmed', 'Explore invocation live minutes'].forEach((label) => expect(html).toContain(label))
  })

  it('the counts read as counts and minutes, never as USD; the replay rate as a rate', () => {
    expect(tileOf('explore.candidates')).toContain('<b>1</b>')
    expect(tileOf('explore.bombadil-only')).toMatch(/<b>1 finding<\/b>[\s\S]*1 of 1 run triaged/)
    expect(tileOf('explore.live-minutes')).toContain('<b>55 min</b>')
    expect(tileOf('explore.replay-rate')).toContain('50%')
    ;['explore.candidates', 'explore.bombadil-only', 'explore.live-minutes'].forEach((id) => expect(tileOf(id)).not.toContain('$'))
    expect(tileOf('explore.live-minutes')).toContain('↓ lower is better')
  })

  it('an untriaged span says so instead of 0', () => {
    expect(resultCell({ metricId: 'explore.bombadil-only', kind: 'total', state: 'unavailable', reason: 'NOT_TRIAGED' })).toContain('no explore run triaged yet')
  })
})

describe('result cells for the new kinds', () => {
  it('total, duration and time ratios read as USD, days and hours; empty ones say why', () => {
    expect(resultCell(fn('automation-review').totals.cost)).toContain('$38.46')
    expect(resultCell(fn('automation-review').totals.time)).toContain('4.1 h')
    expect(resultCell(fn('new-feature-test').turnaround[0])).toContain('2 d')
    expect(resultCell(fn('formal-verification').totals.cost)).toContain('no skill of its own, so no records to sum')
    // Defect verify reads task metrics (SPEC D6); the reason NO_TASK_METRICS has no wording in ui/ yet (T14).
    expect(fn('defect-verify').totals.cost).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
  })
})

describe('feature filter state', () => {
  it('feature is a dimension filter kept in the URL query, with a chip label', () => {
    expect(DIM_FILTERS).toContain('feature')
    expect(searchFromState(stateFromSearch('?feature=BCIN-1140'))).toBe('?feature=BCIN-1140')
    expect(DIM_LABELS.feature).toBe('Feature (Jira key)')
  })

  it('a filter change keeps the custom span, the feature and the open tab in the URL', () => {
    const state = stateFromSearch('?range=custom&from=2026-11-01&to=2026-11-10&feature=BCIN-1140')
    expect(urlFor('/', state, '#defect-verify')).toBe('/?range=custom&from=2026-11-01&to=2026-11-10&feature=BCIN-1140#defect-verify')
  })
})
