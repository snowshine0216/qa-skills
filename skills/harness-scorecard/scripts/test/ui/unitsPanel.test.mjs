// "Show the N behind this" (SPEC-data-accuracy §4.5): the units dialog. Pure HTML from /api/rows.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { metricText, nextUnitsTables, unitsDialog, unitsStatus } from '../../../ui/js/render/unitsPanel.js'

const defect = (key, patch = {}) => ({
  rowId: `defect:${key}`, key, title: `Title of ${key}`, feature: 'BCIN-9416', run: null, date: '2026-10-22',
  reason: { code: 'ai-found-real', text: 'ai-discovered label · real (Done)' }, corrected: false, answers: [],
  evidenceId: `defect:${key}`, counted: true, resolution: 'Done', ...patch,
})
const finding = (issue, patch = {}) => ({
  rowId: `run-finding:BCIN-1:20261107-1002:${issue}`, key: issue, title: 'A finding', feature: 'BCIN-1', run: 'BCIN-1 · 20261107-1002',
  date: '2026-11-07', reason: { code: 'pending-no-key', text: 'no Jira key and no answer' }, corrected: false, answers: [],
  evidenceId: `run-finding:BCIN-1:20261107-1002:${issue}`, ...patch,
})
const scenario = (caseId) => ({
  rowId: `plan-scenario:${caseId}`, key: caseId, title: 'A scenario', feature: 'BCIN-2', run: null, date: '2026-11-01',
  reason: { code: 'plan-generated', text: 'drafted by the AI' }, corrected: false, answers: [], evidenceId: `plan-scenario:${caseId}`,
})
const META = { title: 'Defects the AI found before people did', formula: 'found by AI ÷ (found by AI + confirmed escapes)' }
const rows = (patch = {}) => ({ metric: 'escape.recall', hits: [], misses: [], pending: [], leftOut: [], ...patch })
const EMPTY_TABLES = { filters: {}, sorts: {}, pages: {} }
const dialog = (patch, tables = EMPTY_TABLES) => unitsDialog(META, rows(patch), tables)

describe('unitsDialog: header and groups', () => {
  it('has the eyebrow, the escaped title as #units-title, the formula and a Close button', () => {
    const html = unitsDialog({ title: 'A <b>', formula: 'k ÷ n' }, rows(), EMPTY_TABLES)
    expect(html).toContain('The units behind this number')
    expect(html).toContain('<h2 id="units-title">A &lt;b&gt;</h2>')
    expect(html).toContain('k ÷ n')
    expect(html).toContain('data-units-close')
  })
  it('shows hit, miss and pending groups with a count chip each; Left out only when it has units', () => {
    const html = dialog({ hits: [defect('BCIN-1'), defect('BCIN-2')], misses: [defect('BCIN-3')] })
    expect(html).toMatch(/chip-ok">2<\/span> Counted as a hit/)
    expect(html).toMatch(/chip-fail">1<\/span> Counted as a miss/)
    expect(html).toMatch(/chip-pending">0<\/span> Pending/)
    expect(html).not.toContain('id="units-left-out-h"')
    expect(dialog({ leftOut: [defect('BCIN-4')] })).toMatch(/chip-block">1<\/span> Left out/)
  })
  it('gives each group its own paged table id and a Feature filter', () => {
    const html = dialog({ hits: [defect('BCIN-1')], misses: [defect('BCIN-2')], pending: [finding('I-01')], leftOut: [defect('BCIN-3')] })
    ;['units-hits', 'units-misses', 'units-pending', 'units-left-out'].forEach((id) => expect(html).toContain(`data-sort-table="${id}"`))
    expect(html).toContain('data-table="units-hits" data-column="feature"')
  })
  it('the Evidence column header is plain text, not a sort button', () => {
    const html = dialog({ hits: [defect('BCIN-1')] })
    expect(html).not.toContain('data-sort-column="evidenceId"')
    expect(html).toContain('<th scope="col">Evidence</th>')
  })
  it('an empty group says so instead of an empty table', () => {
    expect(dialog({ hits: [defect('BCIN-1')] })).toMatch(/Pending<\/h3>\s*<p class="empty">None\.<\/p>/)
  })
  it('pages at 10 rows and honours the page in the table state', () => {
    const many = Array.from({ length: 12 }, (_, i) => defect(`BCIN-${i + 1}`, { date: `2026-10-${String(i + 10).padStart(2, '0')}` }))
    const first = dialog({ hits: many })
    expect(first).toContain('Page 1 of 2 · 12 rows')
    expect(first).toContain('data-page-table="units-hits"')
    const second = dialog({ hits: many }, { ...EMPTY_TABLES, pages: { 'units-hits': 2 } })
    expect(second).toContain('Page 2 of 2 · 12 rows')
    expect(second).toContain('>BCIN-1</a>') // newest first: the two oldest land on page 2
    expect(second).not.toContain('>BCIN-12</a>')
  })
})

describe('unitsDialog: a unit row', () => {
  it('a defect: Jira link, title, feature, date, reason and an Evidence button, all escaped', () => {
    const html = dialog({ hits: [defect('BCIN-1', { title: '<script>x</script>', reason: { code: 'x', text: 'real <i>' } })] })
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-1"')
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).toContain('real &lt;i&gt;')
    expect(html).toContain('2026-10-22')
    expect(html).toContain('<button type="button" class="ghost-button small" data-evidence="defect:BCIN-1" aria-label="Evidence for BCIN-1">Evidence</button>')
  })
  it('a run finding: issue id with its run, and an Evidence button', () => {
    const html = dialog({ pending: [finding('I-01')] })
    expect(html).toContain('I-01')
    expect(html).toContain('BCIN-1 · 20261107-1002')
    expect(html).toContain('data-evidence="run-finding:BCIN-1:20261107-1002:I-01"')
  })
  it('a plan scenario has an Evidence button (SPEC-data-accuracy §4.9)', () => {
    const html = dialog({ hits: [scenario('TC-7')] })
    expect(html).toContain('TC-7')
    expect(html).toContain('data-evidence="plan-scenario:TC-7" aria-label="Evidence for TC-7"')
  })
  it('a unit the server gives no evidence id has no Evidence button (SPEC-unit-details §1 N1)', () => {
    expect(dialog({ hits: [{ ...scenario('X'), rowId: 'escape:BCIN-1', evidenceId: null }] })).not.toContain('data-evidence')
    expect(dialog({ hits: [{ ...scenario('X'), rowId: 'plan-scenario:BCIN-1:plan', evidenceId: 'plan-scenario:BCIN-1:plan' }] })).toContain('data-evidence="plan-scenario:BCIN-1:plan"')
  })
  it('"corrected" only when the answer changed the outcome, with the answers in its tooltip', () => {
    const answers = [{ field: 'facts.escapeState', to: 'rejected', reason: 'a "requirement" change', at: '2026-11-17T07:21:21Z' }]
    const corrected = dialog({ hits: [defect('BCIN-1', { corrected: true, answers })] })
    expect(corrected).toContain('>corrected</span>')
    expect(corrected).toContain('title="facts.escapeState → rejected (“a &quot;requirement&quot; change”)"')
    const unchanged = dialog({ hits: [defect('BCIN-1', { answers })] })
    expect(unchanged).not.toContain('>corrected</span>')
    expect(unchanged).toContain('answer on file, changes nothing')
    const none = dialog({ hits: [defect('BCIN-1')] })
    expect(none).not.toContain('corrected</span>')
    expect(none).not.toContain('answer on file')
  })
  it('a Won’t Fix defect that is not counted carries a tag', () => {
    expect(dialog({ leftOut: [defect('BCIN-1', { counted: false, resolution: "Won't Fix" })] })).toContain('Won’t Fix, not counted')
    expect(dialog({ hits: [defect('BCIN-1')] })).not.toContain('not counted')
  })
})

// §4.9: how many hit and miss per feature, and one click to see one feature's units.
describe('unitsDialog: by feature', () => {
  const units = {
    hits: [scenario('TC-1'), scenario('TC-2'), { ...scenario('TC-3'), feature: 'BCIN-9' }],
    misses: [scenario('TC-4')], pending: [], leftOut: [{ ...scenario('TC-5'), feature: 'BCIN-9' }],
  }
  it('one row per feature with hit, miss, pending, left out and the rate', () => {
    const html = dialog(units)
    expect(html).toContain('<h3 id="units-by-feature-h">By feature</h3>')
    expect(html).toMatch(/data-units-feature="BCIN-2"[^>]*>BCIN-2<\/button><\/th><td>2<\/td><td>1<\/td><td>0<\/td><td>0<\/td><td>67%<\/td>/)
    expect(html).toMatch(/data-units-feature="BCIN-9"[^>]*>BCIN-9<\/button><\/th><td>1<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>100%<\/td>/)
  })
  it('a feature with no hit or miss shows a dash for the rate; units with no feature are a plain — row', () => {
    const html = dialog({ pending: [finding('I-01', { feature: null })] })
    expect(html).not.toContain('data-units-feature=""')
    expect(html).toMatch(/<th scope="row"><span class="muted">no feature<\/span><\/th><td>0<\/td><td>0<\/td><td>1<\/td><td>0<\/td><td>—<\/td>/)
  })
  it('the chosen feature is marked, with a button to show every feature', () => {
    const tables = { ...EMPTY_TABLES, filters: Object.fromEntries(['units-hits', 'units-misses', 'units-pending', 'units-left-out'].map((t) => [t, { feature: 'BCIN-9' }])) }
    const html = dialog(units, tables)
    expect(html).toContain('data-units-feature="BCIN-9" aria-pressed="true"')
    expect(html).toContain('data-units-feature="BCIN-2" aria-pressed="false"')
    expect(html).toContain('data-units-feature-all')
  })
  it('no units, no table', () => {
    expect(dialog({})).not.toContain('By feature')
  })
})

describe('unitsStatus', () => {
  it('shows the title and an escaped status line in the same frame', () => {
    const html = unitsStatus(META, 'Could not load: <b>')
    expect(html).toContain('id="units-title"')
    expect(html).toContain('Could not load: &lt;b&gt;')
    expect(html).toContain('data-units-close')
  })
})

describe('metricText', () => {
  it('words the five New feature test rates', () => {
    ;['plan.coverage.precision', 'plan.coverage.recall', 'run.detection.precision', 'run.detection.recall-observed', 'escape.recall']
      .forEach((id) => expect(metricText(id).formula).not.toBe(''))
    expect(metricText('escape.recall').title).toBe('Defects the AI found before people did')
  })
  it('falls back to the metric id and no formula', () => {
    expect(metricText('nope.metric')).toEqual({ title: 'nope.metric', formula: '' })
  })
})

describe('nextUnitsTables (pure)', () => {
  it('pages one table without touching the others', () => {
    const next = nextUnitsTables(EMPTY_TABLES, { type: 'page', table: 'units-hits', page: 2 })
    expect(next.pages).toEqual({ 'units-hits': 2 })
    expect(EMPTY_TABLES.pages).toEqual({})
  })
  it('a sort, filter or clear returns that table to page 1', () => {
    const paged = { ...EMPTY_TABLES, pages: { 'units-hits': 3, 'units-misses': 2 } }
    const sorted = nextUnitsTables(paged, { type: 'sort', table: 'units-hits', column: 'date' })
    expect(sorted.sorts['units-hits']).toEqual({ column: 'date', dir: 'asc' })
    expect(sorted.pages).toEqual({ 'units-hits': 1, 'units-misses': 2 })
    const filtered = nextUnitsTables(paged, { type: 'filter', table: 'units-hits', column: 'feature', value: 'BCIN-1' })
    expect(filtered.filters['units-hits']).toEqual({ feature: 'BCIN-1' })
    expect(filtered.pages['units-hits']).toBe(1)
    const cleared = nextUnitsTables(filtered, { type: 'clear', table: 'units-hits' })
    expect(cleared.filters['units-hits']).toEqual({})
  })
  it('a feature choice filters every group to it and returns each to page 1; an empty value clears it', () => {
    const paged = { ...EMPTY_TABLES, pages: { 'units-hits': 3 }, filters: { 'units-hits': { feature: 'X' } } }
    const next = nextUnitsTables(paged, { type: 'feature', value: 'BCIN-9' })
    ;['units-hits', 'units-misses', 'units-pending', 'units-left-out'].forEach((t) => {
      expect(next.filters[t]).toEqual({ feature: 'BCIN-9' })
      expect(next.pages[t]).toBe(1)
    })
    const cleared = nextUnitsTables(next, { type: 'feature', value: '' })
    expect(cleared.filters['units-hits']).toEqual({})
  })
  it('an unknown action changes nothing', () => {
    expect(nextUnitsTables(EMPTY_TABLES, { type: 'nope' })).toBe(EMPTY_TABLES)
  })
})

describe('page wiring', () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
  it('index.html has the units dialog and links units.css', () => {
    const html = read('../../../ui/index.html')
    expect(html).toContain('<dialog id="units-dialog" class="units-dialog" aria-labelledby="units-title"></dialog>')
    expect(html).toContain('<link rel="stylesheet" href="styles/units.css">')
  })
  it('the link is placed by the function tile, so the stylesheet never hides it', () => {
    const css = read('../../../ui/styles/units.css')
    expect(css).not.toMatch(/units-link \{ display: none;/)
  })
})

// A hits-only rate (SPEC-unit-details §2.2): one group with the server's label, then a line for
// the units not listed; no miss, pending or left-out groups.
describe('unitsDialog: customer escapes with the population as a Jira filter (SPEC-unit-details §2.2)', () => {
  const jql = 'issuetype = Defect AND created >= "2026-10-01" AND (parent in (BCIN-1) OR issue in linkedIssues("BCIN-1")) ORDER BY created DESC'
  const display = { hitsLabel: 'Customer escapes', notListed: { count: 82, text: 'defects with no customer escape, not listed' }, population: { jql, note: 'Jira’s count may differ.' } }
  it('the JQL as text with a copy button and an encoded Jira search link, and the note', () => {
    const html = dialog({ hits: [], display })
    expect(html).toContain('Customer escapes')
    expect(html).toContain('issuetype = Defect AND created &gt;= &quot;2026-10-01&quot;')
    expect(html).toContain(`data-copy="${jql.replace(/"/g, '&quot;').replace(/>/g, '&gt;')}"`)
    expect(html).toContain(`href="https://strategyagile.atlassian.net/issues/?jql=${encodeURIComponent(jql)}"`)
    expect(html).toContain('Jira’s count may differ.')
  })
  it('no population block without a JQL', () => {
    expect(dialog({ hits: [], display: { ...display, population: null } })).not.toContain('jql=')
  })
})

// The owner's note per unit (SPEC-unit-details §2.1): shown under the Why, a Note button on every row.
describe('unitsDialog: notes', () => {
  it('every unit has a Note button for its row; a saved note shows escaped under the Why with its day', () => {
    const html = dialog({ hits: [defect('BCIN-1', { notes: [{ id: 'n-1', note: 'VPN <down>\nretry', at: '2026-11-18T10:00:00.000Z' }] })] })
    expect(html).toContain('data-note-row="defect:BCIN-1"')
    expect(html).toContain('aria-label="Add a note on BCIN-1"')
    expect(html).toContain('<p class="units-note"><span class="note">Your note, 2026-11-18:</span> VPN &lt;down&gt;<br>retry</p>')
  })
  it('a contract TC unit’s Note button names its TC', () => {
    expect(dialog({ hits: [defect('BCIN-1', { noteDetail: 'BCIN-1_03' })] })).toContain('data-note-detail="BCIN-1_03"')
  })
  it('a unit with no note shows only the button', () => {
    expect(dialog({ hits: [defect('BCIN-2')] })).not.toContain('units-note"')
  })
})

describe('unitsDialog: hits only', () => {
  const display = { hitsLabel: 'Handed to a person (block)', notListed: { count: 43, text: 'decided by the AI (pass or fail), not listed' } }
  it('shows the hit group under its own label and the count line', () => {
    const html = dialog({ hits: [], display })
    expect(html).toMatch(/chip-ok">0<\/span> Handed to a person \(block\)/)
    expect(html).toContain('<p class="note units-not-listed">43 decided by the AI (pass or fail), not listed</p>')
    expect(html).not.toContain('Counted as a miss')
    expect(html).not.toContain('id="units-pending-h"')
  })
})
