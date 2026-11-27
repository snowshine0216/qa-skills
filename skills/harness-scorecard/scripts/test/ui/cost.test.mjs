// Stage 2 page: cost formatting, ratio results and the per-skill cost cells (spec §5, §7.8).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { compactCount, usd } from '../../../ui/js/format.js'
import { resultCell } from '../../../ui/js/render/result.js'
import { costRow, cellHtml, sharedSessions, renderSharedSessions, COST_SKILL_KEYS, SUCCESS_METRIC, skillLabel } from '../../../ui/js/render/cost.js'
import { renderScorecard } from '../../../ui/js/render/scorecard.js'
import { COST_SKILLS } from '../../lib/metrics/costSkills.mjs'

const notes = (patch = {}) => ({ receiptsSince: '2026-11-16', beforeReceipts: 0, pendingRuns: 0, sharedCrossSkill: { sessions: 0, costUsd: 0, sessionIds: [] }, sessionsLeftOut: { pending: 0, beforeReceipts: 0, otherSkill: 0, incomplete: 0, notReported: 0 }, ...patch })
const ratio = (metricId, patch = {}) => ({
  metricId, kind: 'ratio', state: 'ok', reason: null, reasons: [], value: 4.5, k: null, n: null, pending: null, ci: null,
  spendUsd: 9, successes: 2, runs: 3, sessions: 2, settled: 6, coverage: 0.5, notes: notes(), ...patch,
})
const rate = (metricId, patch = {}) => ({ metricId, kind: 'rate', state: 'ok', reason: null, reasons: [], value: 0.5, k: 3, n: 6, pending: 1, corrected: 0, ci: { lower: 0.19, upper: 0.81 }, notes: notes(), ...patch })
const byIdOf = (list) => new Map(list.map((r) => [r.metricId, r]))
const unavailable = (metricId, reason, patch = {}) => ratio(metricId, { state: 'unavailable', reason, value: null, spendUsd: 0, tokens: 0, successes: 0, runs: 0, sessions: 0, ...patch })

describe('cost formatting', () => {
  it('USD has two decimals and a thousands separator', () => {
    expect(usd(4.5)).toBe('$4.50')
    expect(usd(1234.5)).toBe('$1,234.50')
  })
  it('token counts are compact', () => {
    expect(compactCount(6000)).toBe('6.0k')
    expect(compactCount(950)).toBe('950')
    expect(compactCount(2_400_000)).toBe('2.4M')
  })
})

describe('resultCell renders ratio results without CI or k/n', () => {
  // T43B: records have no sessions, so the facts no longer end in "· N sessions".
  it('a USD ratio shows dollars and its spend, successes and runs, no sessions', () => {
    const html = resultCell(ratio('cost.per-success:fixdirect', { state: 'partial', reasons: ['COST_COVERAGE:3/6'] }))
    expect(html).toContain('$4.50')
    expect(html).toContain('$9.00 spent · 2 successes · 3 runs</span>')
    expect(html).not.toContain('session')
    expect(html).toContain('Cost reported for 3 of 6 records')
    expect(html).not.toContain('95% CI')
    expect(html).not.toContain('class="ci"')
    expect(html).not.toMatch(/\d+ \/ \d+/)
  })
  // Review finding 3: a per-run ratio has no success count (successes null), so it never reads "· 0 successes".
  it('a per-run ratio (successes null) shows its spend and runs and no success count', () => {
    const html = resultCell(ratio('cost.per-run:plan', { successes: null }))
    expect(html).toContain('$9.00 spent · 3 runs</span>')
    expect(html).not.toContain('success')
  })
  it('a cost and a token tooltip with no success count leave it out', () => {
    const row = costRow(byIdOf([ratio('cost.per-success:plan', { successes: null }), ratio('tokens.per-success:plan', { value: 3000, tokens: 6000, successes: null })]), 'plan')
    expect(row.cost.title).toBe('$9.00 spent · 3 runs')
    expect(row.tokens.title).toBe('6,000 tokens · 3 runs')
  })
  it('a token ratio shows compact tokens', () => {
    const html = resultCell(ratio('tokens.per-success:fixdirect', { value: 3000, tokens: 6000, spendUsd: undefined }))
    expect(html).toContain('3.0k')
    expect(html).toContain('6,000 tokens')
  })
  it.each([
    ['COST_NOT_REPORTED', 'no record reports its cost'],
    ['NO_COVERED_SUCCESS', 'no success among covered runs'],
  ])('unavailable %s is explained in plain English, never 0', (reason, text) => {
    const html = resultCell(unavailable('cost.per-success:plan', reason))
    expect(html).toContain(text)
    expect(html).not.toContain('$0')
  })
  it('cost.coverage keeps rate rendering (k/n and CI)', () => {
    const html = resultCell(rate('cost.coverage:fixdirect'))
    expect(html).toContain('50%')
    expect(html).toContain('3 / 6')
    expect(html).toContain('95% CI')
  })
  it('a missing usage source is named "Agent session usage"', () => {
    expect(resultCell({ metricId: 'cost.per-success:fix', kind: 'ratio', state: 'error', reason: 'SOURCE_NOT_COLLECTED:usage', value: null })).toContain('Not collected yet: Agent session usage')
  })
})

describe('costRow: the three cost cells of one skill', () => {
  const full = [
    ratio('cost.per-success:fixdirect', { state: 'partial', reasons: ['COST_COVERAGE:3/6'] }),
    ratio('cost.per-run:fixdirect', { state: 'partial', value: 3, reasons: ['COST_COVERAGE:3/6'] }),
    ratio('tokens.per-success:fixdirect', { state: 'partial', value: 4000, tokens: 8000, spendUsd: undefined, reasons: ['COST_COVERAGE:3/6'] }),
    rate('cost.coverage:fixdirect'),
  ]
  it('a partial skill shows cost, coverage with k/n, tokens and a partial badge with the coverage', () => {
    const row = costRow(byIdOf(full), 'fixdirect')
    expect(row.cost).toMatchObject({ kind: 'value', text: '$4.50', partial: expect.stringContaining('Cost reported for 3 of 6 records') })
    expect(row.cost.title).toBe('$9.00 spent · 2 successes · 3 runs · $3.00 per run')
    expect(row.cost.title).toContain('$3.00 per run')
    expect(row.coverage).toMatchObject({ kind: 'value', text: '50%', note: '3 / 6' })
    expect(row.tokens).toMatchObject({ kind: 'value', text: '4.0k' })
    expect(row.tokens.title).toContain('8,000 tokens')
    expect(cellHtml(row.cost)).toContain('>partial<')
  })
  it('unavailable cells are a dash with the reason', () => {
    const row = costRow(byIdOf([unavailable('cost.per-success:plan', 'NO_COVERED_SUCCESS'), unavailable('tokens.per-success:plan', 'NO_COVERED_SUCCESS'), rate('cost.coverage:plan', { value: 1, k: 2, n: 2, pending: 0 })]), 'plan')
    expect(row.cost).toMatchObject({ kind: 'empty', text: '—', note: 'no success among covered runs' })
    expect(cellHtml(row.cost)).not.toMatch(/\$|0%/)
  })
  it('a skill whose units are all before receipts says so in every cell', () => {
    const before = { notes: notes({ beforeReceipts: 12 }), settled: 0 }
    const row = costRow(byIdOf([
      unavailable('cost.per-success:author', 'COST_NOT_REPORTED', before), unavailable('tokens.per-success:author', 'COST_NOT_REPORTED', before),
      rate('cost.coverage:author', { state: 'unavailable', value: null, k: 0, n: 0, pending: 0, ci: null, notes: notes({ beforeReceipts: 12 }) }),
    ]), 'author')
    ;['cost', 'coverage', 'tokens'].forEach((c) => expect(row[c]).toMatchObject({ kind: 'empty', note: 'before receipts (since 2026-11-16)' }))
  })
  it('Codex-only spend shows tokens and cost "not reported"', () => {
    const row = costRow(byIdOf([
      unavailable('cost.per-success:run', 'COST_NOT_REPORTED', { notes: notes({ sessionsLeftOut: { pending: 0, beforeReceipts: 0, otherSkill: 0, incomplete: 0, notReported: 2 } }) }),
      ratio('tokens.per-success:run', { value: 1500, tokens: 3000, spendUsd: undefined }), rate('cost.coverage:run', { value: 0, k: 0, n: 2, pending: 0 }),
    ]), 'run')
    expect(row.cost).toMatchObject({ kind: 'empty', note: 'not reported' })
    expect(row.cost.title).toBe('Records carry tokens but no USD (Codex does not report cost). See Tokens / success.')
    expect(row.tokens).toMatchObject({ kind: 'value', text: '1.5k' })
  })
  it('a skill with only pending runs since receipts says how many are pending', () => {
    const pend = { notes: notes({ pendingRuns: 3 }), settled: 0 }
    const row = costRow(byIdOf([unavailable('cost.per-success:fix', 'COST_NOT_REPORTED', pend)]), 'fix')
    expect(row.cost).toMatchObject({ kind: 'empty', note: '3 runs still pending' })
  })
  it('a missing source is a short chip naming the source in its tooltip', () => {
    const row = costRow(byIdOf([{ metricId: 'cost.per-success:plan', kind: 'ratio', state: 'error', reason: 'SOURCE_NOT_COLLECTED:qa-test-plan', value: null }]), 'plan')
    expect(row.cost).toMatchObject({ kind: 'error', text: 'Not collected yet', title: 'Not collected yet: qa-test-plan runs', tone: 'pending' })
    expect(cellHtml(row.cost)).toBe('<span class="chip chip-pending" title="Not collected yet: qa-test-plan runs">Not collected yet</span>')
  })
  it('no result at all is a dash', () => {
    expect(costRow(new Map(), 'hand').cost).toMatchObject({ kind: 'empty', text: '—' })
  })
})

describe('scorecard cost columns', () => {
  it('adds Cost / success, Coverage and Tokens / success, plus a phone-width secondary line and a By model link', () => {
    const html = renderScorecard([ratio('cost.per-success:fixdirect'), rate('cost.coverage:fixdirect'), ratio('tokens.per-success:fixdirect', { value: 3000, tokens: 6000 })])
    expect(html).toMatch(/<th scope="col" class="cost-col">Cost \/ success<\/th>/)
    expect(html).toMatch(/<th scope="col" class="cost-col">Coverage<\/th>/)
    expect(html).toMatch(/<th scope="col" class="cost-col">Tokens \/ success<\/th>/)
    expect(html).toContain('class="cost-inline"')
    expect(html).toContain('data-by-model="fixdirect"')
    expect(html).not.toContain('data-by-model="verify"')
  })
})

describe('shared cross-skill sessions (Data coverage)', () => {
  const shared = { sessions: 1, costUsd: 1.25, sessionIds: ['session-usage:claude:s4'] }
  const results = [rate('cost.coverage:fixdirect', { notes: notes({ sharedCrossSkill: shared }) }), rate('cost.coverage:author', { notes: notes({ sharedCrossSkill: shared }) }), rate('cost.coverage:plan')]
  it('lists each skill that touched a cross-skill session, with the distinct total', () => {
    const list = sharedSessions(results)
    expect(list.skills.map((s) => [s.key, s.sessions, s.costUsd])).toEqual([['fixdirect', 1, 1.25], ['author', 1, 1.25]])
    expect(list.distinct).toBe(1)
    const html = renderSharedSessions(list)
    expect(html).toContain('1 session shared across skills, not counted for any skill')
    expect(html).toContain('qa-wdio-fix-jobs: 1 session, $1.25, not counted')
  })
  it('renders nothing when no session is shared across skills', () => {
    expect(renderSharedSessions(sharedSessions([rate('cost.coverage:plan')]))).toBe('')
  })
})

describe('page wiring', () => {
  const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')
  it('at phone width the cost columns collapse into the secondary line', () => {
    const css = read('../../../ui/styles/cost.css')
    expect(css).toMatch(/@media \(max-width: 560px\) \{[^@]*\.scorecard \.cost-col \{ display: none; \}[^@]*\.cost-inline \{ display: grid;/)
  })
  // T43B: the footer names the task-metric records, not the session receipts of Stage 2.
  it('the page footer says cost, time and model come from the task-metric records', () => {
    const footer = read('../../../ui/index.html').match(/<footer class="page-footer">([\s\S]*?)<\/footer>/)[1].replace(/\s+/g, ' ')
    expect(footer).toContain('Cost, time and model come from the task-metric records')
    expect(footer).not.toMatch(/session|receipt/i)
  })
  it('the page loads the cost styles and has a By model section with a skill picker', () => {
    const html = read('../../../ui/index.html')
    expect(html).toContain('<link rel="stylesheet" href="styles/cost.css">')
    expect(html).toMatch(/<select id="bm-skill">/)
    expect(html).toContain('id="by-model"')
  })
})

describe('UI skill table matches the metric catalog', () => {
  it('has the same cost skills and success metrics as costSkills.mjs', () => {
    expect(COST_SKILL_KEYS).toEqual(expect.arrayContaining(COST_SKILLS.map((s) => s.key)))
    expect(COST_SKILL_KEYS).toHaveLength(COST_SKILLS.length)
    COST_SKILLS.forEach((s) => expect(SUCCESS_METRIC[s.key]).toBe(s.success))
  })
  // T25: RTT verify was renamed; the verify skill reads Defect verify in the client as on the server.
  it('labels the verify skill Defect verify, as costSkills.mjs does', () => {
    expect(skillLabel('verify')).toBe(COST_SKILLS.find((s) => s.key === 'verify').label)
    expect(skillLabel('verify')).toBe('Defect verify (strategy-test)')
  })
})
