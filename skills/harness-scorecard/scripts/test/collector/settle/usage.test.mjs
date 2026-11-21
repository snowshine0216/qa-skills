import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { attachUsage } from '../../../lib/collector/settle/usage.mjs'
import { readStamps } from '../../../lib/readers/usage/stamps.mjs'

const READ_AT = '2026-11-16T02:00:00.000Z'
const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(deepFreeze)
  return value
}
const SKILL_OF = { 'qa-wdio-fix-jobs': 'qa-wdio-fix-jobs', 'qa-wdio-author': 'qa-wdio-author', 'qa-test-plan': 'qa-test-plan', 'qa-test-run': 'qa-test-run' }
const sess = (sessionId, runDirs, { status = 'reported', costUsd = 1, primaryModel = 'claude-opus-5-5' } = {}) => ({
  id: `session-usage:claude:${sessionId}`, lane: 'session-usage', date: '2026-11-15', project: null, view: null, job: null, model: primaryModel,
  facts: { runtime: 'claude', sessionId, status, costUsd: status === 'reported' ? costUsd : null, primaryModel, runs: runDirs.map((runDir) => ({ skill: SKILL_OF[runDir.split('/')[0]], runDir })) },
  source: { kind: 'usage-claude', ref: `harness-scorecard/cache/usage/claude-${sessionId}.json`, hash: null, readAt: READ_AT },
})
const row = (id, lane, kind, ref, { model = null, facts = {} } = {}) => ({
  id, lane, date: '2026-11-15', project: null, view: null, job: null, model, facts, source: { kind, ref, hash: null, readAt: READ_AT },
})
const fix = (tc, folder, opts) => row(`fix:direct:${tc}:2026-11-15`, 'fix', 'fixjobs-run', `qa-wdio-fix-jobs/${folder}/events/${tc}-task-end.json`, { ...opts, facts: { fixJobsRefs: [`qa-wdio-fix-jobs/${folder}/events/${tc}-task-end.json`], ...opts?.facts } })
const author = (run) => row(`author-pr:BCIN-1:${run}`, 'author-pr', 'author-run', `qa-wdio-author/BCIN-1/runs/${run}/task.json`)
const plan = (n) => row(`plan-scenario:BCIN-2:${n}`, 'plan-scenario', 'qa-test-plan', 'qa-test-plan/BCIN-2/test-plan.md')
const finding = (n, kind = 'qa-test-run') => row(`run-finding:BCIN-3:${n}`, 'run-finding', kind, 'qa-test-run/BCIN-3/runs/r1/test-results.md')
const settle = (rows) => {
  const out = attachUsage(deepFreeze(rows))
  return { out, byId: Object.fromEntries(out.map((r) => [r.id, r])) }
}

describe('attachUsage: §4.3 attribution classes', () => {
  it('single: one session stamped exactly one run row → per-run cost and the usage model', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A'], { costUsd: 1.5 }), fix('TC1', 'A')])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['fix:direct:TC1:2026-11-15'] })
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({
      model: 'claude-opus-5-5',
      facts: { usage: { sessions: ['session-usage:claude:s1'], covered: true, costUsd: 1.5, tokensOnly: false }, modelSource: 'usage' },
    })
  })

  it('shared-skill: several runs of one skill → covered, but no per-run cost', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A', 'qa-wdio-fix-jobs/B']), fix('TC1', 'A'), fix('TC2', 'B')])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'shared-skill', rowIds: ['fix:direct:TC1:2026-11-15', 'fix:direct:TC2:2026-11-15'] })
    expect(byId['fix:direct:TC2:2026-11-15'].facts.usage).toEqual({ sessions: ['session-usage:claude:s1'], covered: true, costUsd: null, tokensOnly: false })
  })

  it('single: one run folder holding several rows (plan scenarios) is one run → single, but no per-row cost', () => {
    const { byId } = settle([sess('s1', ['qa-test-plan/BCIN-2'], { costUsd: 4 }), plan(1), plan(2)])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['plan-scenario:BCIN-2:1', 'plan-scenario:BCIN-2:2'] })
    expect(byId['plan-scenario:BCIN-2:1'].facts.usage).toEqual({ sessions: ['session-usage:claude:s1'], covered: true, costUsd: null, tokensOnly: false })
  })

  it('shared-cross-skill: runs of more than one skill → not covered, no cost', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A', 'qa-wdio-author/BCIN-1/runs/r1']), fix('TC1', 'A'), author('r1')])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'shared-cross-skill', rowIds: ['author-pr:BCIN-1:r1', 'fix:direct:TC1:2026-11-15'] })
    expect(byId['author-pr:BCIN-1:r1'].facts.usage).toEqual({ sessions: ['session-usage:claude:s1'], covered: false, costUsd: null, tokensOnly: true })
  })

  it('unmatched: no run row under the stamped run dir', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), fix('TC1', 'AB')])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'unmatched', rowIds: [] })
    expect(byId['fix:direct:TC1:2026-11-15'].facts.usage).toBeUndefined()
  })
})

describe('attachUsage: which run rows can match', () => {
  it('a fix row matches through facts.fixJobsRefs even when its source is the Fix Bot', () => {
    const grokFix = row('fix:grok:TC9:2026-11-15', 'fix', 'grok-fix-artifacts', '20261115-afternoon/fix/TC9.json', { facts: { fixJobsRefs: ['qa-wdio-fix-jobs/A/events/TC9.json'] } })
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), grokFix])
    expect(byId['fix:grok:TC9:2026-11-15'].facts.usage.sessions).toEqual(['session-usage:claude:s1'])
  })

  const verify = (key) => row(`verify:${key}`, 'verify', 'jira-issue', `jira:${key}`, { facts: { label: 'pass' } })
  const verifySession = (id, runs) => ({ ...sess(id, []), facts: { ...sess(id, []).facts, runs } })

  it('a defect-verify run pays for the verify row of the defect its folder names (owner 2026-11-17)', () => {
    const run = verifySession('s9', [{ skill: 'defect-verify', runDir: 'defect-verify/BCIN-152/20261117T0200Z-claude' }])
    const { byId } = settle([run, verify('BCIN-152'), verify('BCIN-15')])
    expect(byId['session-usage:claude:s9'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['verify:BCIN-152'] })
  })

  it('a migrated stamp under defect-verify/ that still says skill rtt-verify settles to verify:<KEY>', () => {
    const root = mkdtempSync(join(tmpdir(), 'hs-settle-migrated-'))
    try {
      const uuid = '0f9e2c4a-1b2c-4d5e-8f90-123456789abc'
      const receipts = join(root, 'defect-verify', 'BCIN-1', '20261119T0107Z-claude', 'receipts')
      mkdirSync(receipts, { recursive: true })
      writeFileSync(join(receipts, `session-claude-${uuid}.json`), JSON.stringify({ schema: 1, skill: 'rtt-verify', runtime: 'claude', sessionId: uuid, startedAt: '2026-11-19T01:07:00Z', endedAt: null }))
      const { stamps, quarantine } = readStamps(root)
      expect(quarantine).toEqual([])
      const { byId } = settle([verifySession(uuid, stamps.map(({ skill, runDir }) => ({ skill, runDir }))), verify('BCIN-1'), verify('BCIN-10')])
      expect(byId[`session-usage:claude:${uuid}`].facts.attribution).toMatchObject({ class: 'single', rowIds: ['verify:BCIN-1'] })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('a carried-forward ledger row whose run still says skill rtt-verify settles to verify:<KEY>', () => {
    const run = verifySession('s10', [{ skill: 'rtt-verify', runDir: 'rtt-verify/BCIN-152/20261117T0200Z-claude' }])
    const { byId } = settle([run, verify('BCIN-152'), verify('BCIN-15')])
    expect(byId['session-usage:claude:s10'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['verify:BCIN-152'] })
  })

  it('a session with legacy rtt-verify and defect-verify runs is one skill, not shared-cross-skill', () => {
    const run = verifySession('s11', [
      { skill: 'rtt-verify', runDir: 'rtt-verify/BCIN-1/20261117T0200Z-claude' },
      { skill: 'defect-verify', runDir: 'defect-verify/BCIN-2/20261118T0200Z-claude' },
    ])
    const { byId } = settle([run, verify('BCIN-1'), verify('BCIN-2')])
    expect(byId['session-usage:claude:s11'].facts.attribution).toMatchObject({ class: 'shared-skill', rowIds: ['verify:BCIN-1', 'verify:BCIN-2'] })
  })

  it('a run row (kind run) is never a cost unit: the session pays for the findings only', () => {
    const runRow = row('run-finding:BCIN-3:r1:run', 'run-finding', 'qa-test-run', 'qa-test-run/BCIN-3/runs/r1/test-results.md', { facts: { kind: 'run' } })
    const { byId } = settle([sess('s1', ['qa-test-run/BCIN-3/runs/r1']), finding(1), runRow])
    expect(byId['session-usage:claude:s1'].facts.attribution.rowIds).toEqual(['run-finding:BCIN-3:1'])
  })

  it('run findings match only with source kind qa-test-run; other lanes never match', () => {
    const other = row('defect:BCIN-9', 'defect', 'jira-search', 'qa-test-run/BCIN-3/runs/r1/x.md')
    const { byId } = settle([sess('s1', ['qa-test-run/BCIN-3/runs/r1']), finding(1), finding(2, 'grok-hand-report'), other])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['run-finding:BCIN-3:1'] })
    expect(byId['run-finding:BCIN-3:2'].facts.usage).toBeUndefined()
    expect(byId['defect:BCIN-9'].facts.usage).toBeUndefined()
  })

  it('run rows with no session and no model are returned untouched and inputs are never mutated', () => {
    const lone = fix('TC7', 'Z')
    const { out } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), fix('TC1', 'A'), lone])
    expect(out.find((r) => r.id === lone.id)).toEqual(lone)
  })

  it('a run row with a model hint and no session is marked declared (§4.5); other lanes are not', () => {
    const lone = fix('TC7', 'Z', { model: 'gpt-6.1-sol' })
    const other = row('defect:BCIN-9', 'defect', 'jira-search', 'jira:BCIN-9', { model: 'x' })
    const { byId } = settle([lone, other])
    expect(byId[lone.id]).toMatchObject({ model: 'gpt-6.1-sol', facts: { modelSource: 'declared' } })
    expect(byId[lone.id].facts.usage).toBeUndefined()
    expect(byId['defect:BCIN-9']).toEqual(other)
  })
})

describe('attachUsage: coverage and cost over several sessions', () => {
  it('a row in two single sessions, both reported → cost is their sum', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A'], { costUsd: 1.5 }), sess('s2', ['qa-wdio-fix-jobs/A'], { costUsd: 2 }), fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.usage).toEqual({ sessions: ['session-usage:claude:s1', 'session-usage:claude:s2'], covered: true, costUsd: 3.5, tokensOnly: false })
  })

  it('one tokens-only session → not covered, no cost, tokensOnly', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), sess('s2', ['qa-wdio-fix-jobs/A'], { status: 'tokens-only' }), fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.usage).toMatchObject({ covered: false, costUsd: null, tokensOnly: true })
  })

  it('one not-covered session → not covered and not tokens-only', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), sess('s2', ['qa-wdio-fix-jobs/A'], { status: 'not-covered', primaryModel: null }), fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.usage).toMatchObject({ covered: false, costUsd: null, tokensOnly: false })
  })

  it('a covered row with one shared-skill session gets no per-run cost', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), sess('s2', ['qa-wdio-fix-jobs/A', 'qa-wdio-fix-jobs/B']), fix('TC1', 'A'), fix('TC2', 'B')])
    expect(byId['fix:direct:TC1:2026-11-15'].facts.usage).toMatchObject({ covered: true, costUsd: null })
  })
})

describe('attachUsage: the model field (§4.5)', () => {
  it('sessions on different primary models → mixed, with the sorted list in facts', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A'], { primaryModel: 'claude-sonnet-5' }), sess('s2', ['qa-wdio-fix-jobs/A']), fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'mixed', facts: { models: ['claude-opus-5-5', 'claude-sonnet-5'], modelSource: 'usage' } })
  })

  it('usage beats a declared hint', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'claude-opus-5-5', facts: { modelSource: 'usage' } })
  })

  it('no usage model → keeps the declared model, marked declared', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A'], { status: 'not-covered', primaryModel: null }), fix('TC1', 'A', { model: 'gpt-6.1-sol' })])
    expect(byId['fix:direct:TC1:2026-11-15']).toMatchObject({ model: 'gpt-6.1-sol', facts: { modelSource: 'declared' } })
  })

  it('no usage model and no declared model → model stays null with no model source', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A'], { status: 'not-covered', primaryModel: null }), fix('TC1', 'A')])
    expect(byId['fix:direct:TC1:2026-11-15'].model).toBeNull()
    expect(byId['fix:direct:TC1:2026-11-15'].facts.modelSource).toBeUndefined()
  })
})

// Grok bot sessions come from receipts (§4.4): runs = [{ skill: 'grok-<bot>-bot', runDir: <report folder> }].
// Row shapes follow the ledger: pipeline-tc refs are the summary JSON or a review page (often in an
// aggregator folder such as review-html/), dated by the review day; Grok fix refs are the episode's
// last Fix Bot artifact.
const grokSess = (sessionId, bot, runDir, reportDay, { costUsd = 2, status = 'reported' } = {}) => ({
  id: `session-usage:grok:${sessionId}`, lane: 'session-usage', date: reportDay ?? '2026-11-17', project: null, view: null, job: null, model: 'grok-4.5',
  facts: { runtime: 'grok', sessionId, status, costUsd: status === 'reported' ? costUsd : null, primaryModel: 'grok-4.5', reportDay, runs: [{ skill: `grok-${bot}-bot`, runDir }] },
  source: { kind: 'usage-grok', ref: `harness-scorecard/cache/usage/grok-${sessionId}.json`, hash: null, readAt: READ_AT },
})
const ptc = (key, date, ref, facts = {}) => ({
  id: `pipeline-tc:${date}:${key}`, lane: 'pipeline-tc', date, project: null, view: null, job: null, model: null,
  facts: { tc: key, triage: 'script', hand: null, inSummary: true, ...facts }, source: { kind: 'grok-summary-json', ref, hash: null, readAt: READ_AT },
})
const grokFix = (tc, date, ref) => row(`fix:grok:${tc}:${date}`, 'fix', 'grok-fix-artifacts', ref, { facts: { origin: 'grok', tc } })

describe('attachUsage: Grok Review Bot sessions → the review rows of their report day', () => {
  const rows = [
    ptc('A', '2026-11-17', '20261117-afternoon/afternoon-review-2026-11-17-summary.json'),
    ptc('B', '2026-11-17', 'review-html/afternoon-review-2026-11-17.html'),
    ptc('C', '2026-11-17', '20261117-reporteditor/reporteditor-review-2026-11-17-summary.json'),
    ptc('D', '2026-11-16', '20261116-afternoon/afternoon-review-2026-11-16-summary.json'),
    ptc('E', '2026-11-17', '20261117-afternoon/HAND-REPORT.md', { inSummary: false, hand: 'product' }),
  ]

  it('same day and family, wherever the page sits; not the other family, another day or a hand-only row; one folder = single', () => {
    const { byId } = settle([grokSess('g1', 'review', '20261117-afternoon', '2026-11-17'), ...rows])
    expect(byId['session-usage:grok:g1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['pipeline-tc:2026-11-17:A', 'pipeline-tc:2026-11-17:B'] })
    expect(byId['pipeline-tc:2026-11-17:A']).toMatchObject({ model: 'grok-4.5', facts: { usage: { sessions: ['session-usage:grok:g1'], covered: true, costUsd: null }, modelSource: 'usage' } })
    expect(byId['pipeline-tc:2026-11-17:C'].facts.usage).toBeUndefined()
  })

  it('a folder whose name has no family covers both families of its day', () => {
    const { byId } = settle([grokSess('g1', 'review', '20261117-nightly', '2026-11-17'), ...rows])
    expect(byId['session-usage:grok:g1'].facts.attribution.rowIds).toEqual(['pipeline-tc:2026-11-17:A', 'pipeline-tc:2026-11-17:B', 'pipeline-tc:2026-11-17:C'])
  })

  it('rows inside the receipt\'s own folder match even when dated another day (aft1027 holds the 10-26 page)', () => {
    const page = ptc('F', '2026-10-26', 'aft1027/afternoon-review-2026-10-26.html')
    const { byId } = settle([grokSess('g1', 'review', 'aft1027', '2026-10-27'), page])
    expect(byId['session-usage:grok:g1'].facts.attribution.rowIds).toEqual(['pipeline-tc:2026-10-26:F'])
  })

  it('an undated folder matches only its own rows', () => {
    const { byId } = settle([grokSess('g1', 'review', 'misc', null), ...rows])
    expect(byId['session-usage:grok:g1'].facts.attribution).toMatchObject({ class: 'unmatched', rowIds: [] })
  })

  it('automation-review rows of the same day and family are never a Grok bot\'s units (SPEC-scorecard-areview §3)', () => {
    const areview = (key, facts = {}) => ({
      ...ptc(key, '2026-11-17', `output/automation-review/afternoon/2026-11-17/cases/${key}.json#c1`, { origin: 'areview', ...facts }),
      id: `pipeline-tc:areview:afternoon:2026-11-17:J:${key}`, source: { kind: 'areview-case', ref: `output/automation-review/afternoon/2026-11-17/cases/${key}.json#c1`, hash: null, readAt: READ_AT },
    })
    const { byId } = settle([grokSess('g1', 'review', '20261117-afternoon', '2026-11-17'), grokSess('t1', 'test', '20261117-afternoon', '2026-11-17'), ...rows, areview('X'), areview('Y', { hand: 'product' })])
    expect(byId['session-usage:grok:g1'].facts.attribution.rowIds).toEqual(['pipeline-tc:2026-11-17:A', 'pipeline-tc:2026-11-17:B'])
    expect(byId['session-usage:grok:t1'].facts.attribution.rowIds).toEqual(['pipeline-tc:2026-11-17:E'])
  })
})

describe('attachUsage: automation-review sessions → the rows of their stamped run (T21)', () => {
  const RUN_DIR = 'automation-review/afternoon/2026-11-20'
  const arSess = (sessionId, runs, opts = {}) => ({ ...sess(sessionId, [], opts), facts: { ...sess(sessionId, [], opts).facts, runs: runs.map(([skill, runDir]) => ({ skill, runDir })) } })
  const call = (tc, facts = {}, runId = 'afternoon:2026-11-20') => ({
    id: `pipeline-tc:areview:${runId.replace(':', ':')}:J:${tc}`, lane: 'pipeline-tc', date: '2026-11-20', project: null, view: null, job: 'J', model: null,
    facts: { origin: 'areview', tc, runId, inSummary: true, hand: null, executorHand: null, ...facts },
    source: { kind: 'areview-case', ref: `output/automation-review/afternoon/2026-11-20/cases/${tc}.json#c1`, hash: null, readAt: READ_AT },
  })
  const checkedBy = (runId) => ({ hand: 'hand-pass', executorHand: { hand: 'hand-pass', runId } })
  const rows = [
    call('TC1_01'), call('TC1_02', checkedBy('afternoon:2026-11-20')),
    call('TC1_03', checkedBy('afternoon:2026-11-22')), // an earlier call checked (inherited) by a later run's hand check
    call('TC9_01', {}, 'afternoon:2026-11-22'),
    call('TC1_04', { hand: 'product', executorHand: null, handBy: 'person' }), // a person's verdict: no session pays
    ptc('G1', '2026-11-20', 'summary-2026-11-20.json'),
  ]

  it('an automation-review session pays for every summary call of its run; never a Grok row', () => {
    const { byId } = settle([arSess('a1', [['automation-review', RUN_DIR]]), ...rows])
    expect(byId['session-usage:claude:a1'].facts.attribution).toMatchObject({
      class: 'single', rowIds: ['pipeline-tc:areview:afternoon:2026-11-20:J:TC1_01', 'pipeline-tc:areview:afternoon:2026-11-20:J:TC1_02', 'pipeline-tc:areview:afternoon:2026-11-20:J:TC1_03', 'pipeline-tc:areview:afternoon:2026-11-20:J:TC1_04'],
    })
  })

  it('a hand session pays for the rows its run\'s hand check decided (executorHand.runId), siblings in earlier runs included', () => {
    const { byId } = settle([arSess('h1', [['automation-review-hand', 'automation-review/afternoon/2026-11-22']]), arSess('h2', [['automation-review-hand', RUN_DIR]]), ...rows])
    expect(byId['session-usage:claude:h1'].facts.attribution.rowIds).toEqual(['pipeline-tc:areview:afternoon:2026-11-20:J:TC1_03'])
    expect(byId['session-usage:claude:h2'].facts.attribution.rowIds).toEqual(['pipeline-tc:areview:afternoon:2026-11-20:J:TC1_02'])
  })

  it('one session stamping both skills is shared-cross-skill (Stage 2 rule): never spend', () => {
    const { byId } = settle([arSess('b1', [['automation-review', RUN_DIR], ['automation-review-hand', RUN_DIR]]), ...rows])
    expect(byId['session-usage:claude:b1'].facts.attribution.class).toBe('shared-cross-skill')
  })

  it('two runs of the review stage in one session are shared-skill', () => {
    const { byId } = settle([arSess('a2', [['automation-review', RUN_DIR], ['automation-review', 'automation-review/afternoon/2026-11-22']]), ...rows])
    expect(byId['session-usage:claude:a2'].facts.attribution).toMatchObject({ class: 'shared-skill' })
    expect(byId['session-usage:claude:a2'].facts.attribution.rowIds).toContain('pipeline-tc:areview:afternoon:2026-11-22:J:TC9_01')
  })
})

describe('attachUsage: Grok Test Bot sessions → the hand-checked rows of their report day', () => {
  it('rows with a hand verdict (hand.conclusive units) of that day and family, plus hand-only rows in its folder', () => {
    const rows = [
      ptc('A', '2026-11-17', '20261117-afternoon/afternoon-review-2026-11-17-summary.json', { hand: 'hand-pass' }),
      ptc('B', '2026-11-17', 'review-html/afternoon-review-2026-11-17.html', { hand: 'fallback' }),
      ptc('C', '2026-11-17', '20261117-afternoon/afternoon-review-2026-11-17-summary.json'),
      ptc('D', '2026-11-18', '20261117-afternoon/HAND-REPORT.md', { inSummary: false, hand: 'product' }),
      ptc('E', '2026-11-17', 'review-html/reporteditor-review-2026-11-17.html', { hand: 'product' }),
    ]
    const { byId } = settle([grokSess('t1', 'test', '20261117-afternoon', '2026-11-17', { costUsd: 0.5 }), ...rows])
    expect(byId['session-usage:grok:t1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['pipeline-tc:2026-11-17:A', 'pipeline-tc:2026-11-17:B', 'pipeline-tc:2026-11-18:D'] })
    expect(byId['pipeline-tc:2026-11-17:C'].facts.usage).toBeUndefined()
  })

  it('a row that is a unit of both a review and a test session lists both; two single sessions on one row add up', () => {
    const r = ptc('A', '2026-11-17', '20261117-afternoon/afternoon-review-2026-11-17-summary.json', { hand: 'hand-pass' })
    const { byId } = settle([grokSess('g1', 'review', '20261117-afternoon', '2026-11-17'), grokSess('t1', 'test', '20261117-afternoon', '2026-11-17'), r])
    expect(byId[r.id].facts.usage).toEqual({ sessions: ['session-usage:grok:g1', 'session-usage:grok:t1'], covered: true, costUsd: 4, tokensOnly: false })
  })
})

describe('attachUsage: Grok Fix Bot sessions → the Grok fix rows of their report folder', () => {
  it('fix rows whose Fix Bot artifact lies in the folder; not another folder, not by day, not a qa-wdio-fix-jobs row', () => {
    const rows = [
      grokFix('BCDA-10101_3', '2026-10-28', '20261028-afternoon/fix-plans/OWNER_SUMMARY.md'),
      grokFix('BCDA-10101_5', '2026-10-28', '20261028-afternoon/fix-plans/OWNER_SUMMARY.md'),
      grokFix('BCDA-10101_2', '2026-10-28', 'folderlevelsharing-29-20261027/OWNER_SUMMARY.md'),
      fix('TC1', '20261028-afternoon'),
    ]
    const { byId } = settle([grokSess('f1', 'fix', '20261028-afternoon', '2026-10-28'), ...rows])
    expect(byId['session-usage:grok:f1'].facts.attribution).toMatchObject({ class: 'single', rowIds: ['fix:grok:BCDA-10101_3:2026-10-28', 'fix:grok:BCDA-10101_5:2026-10-28'] })
  })

  it('one fix row in its own folder → per-run cost', () => {
    const { byId } = settle([grokSess('f1', 'fix', 'folderlevelsharing-29-20261027', '2026-10-27', { costUsd: 1.25 }), grokFix('BCDA-10101_2', '2026-10-27', 'folderlevelsharing-29-20261027/OWNER_SUMMARY.md')])
    expect(byId['fix:grok:BCDA-10101_2:2026-10-27'].facts.usage).toEqual({ sessions: ['session-usage:grok:f1'], covered: true, costUsd: 1.25, tokensOnly: false })
  })

  it('a bot run inside an archive matches the archive member refs', () => {
    const { byId } = settle([grokSess('f1', 'fix', 'x.tgz!./20261028-afternoon', '2026-10-28'), grokFix('TC9', '2026-10-28', 'x.tgz!./20261028-afternoon/IMPLEMENT_SUMMARY.md')])
    expect(byId['session-usage:grok:f1'].facts.attribution.rowIds).toEqual(['fix:grok:TC9:2026-10-28'])
  })
})

describe('attachUsage: Grok and local runs together', () => {
  it('a Grok session that also stamped a local run spans two skills → shared-cross-skill', () => {
    const s = grokSess('g1', 'review', '20261117-afternoon', '2026-11-17')
    const both = { ...s, facts: { ...s.facts, runs: [...s.facts.runs, { skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }] } }
    const { byId } = settle([both, ptc('A', '2026-11-17', '20261117-afternoon/afternoon-review-2026-11-17-summary.json'), fix('TC1', 'A')])
    expect(byId['session-usage:grok:g1'].facts.attribution).toMatchObject({ class: 'shared-cross-skill', rowIds: ['fix:direct:TC1:2026-11-15', 'pipeline-tc:2026-11-17:A'] })
  })

  it('a local stamp never matches pipeline rows by day', () => {
    const { byId } = settle([sess('s1', ['qa-wdio-fix-jobs/A']), ptc('A', '2026-11-15', 'qa-wdio-fix-jobs/A/x.json')])
    expect(byId['session-usage:claude:s1'].facts.attribution).toMatchObject({ class: 'unmatched', rowIds: [] })
  })
})

describe('attachUsage: the features a session paid for (SPEC-by-function §6)', () => {
  it('come from the paid rows themselves: an author PR by its key, a run finding by its feature only', async () => {
    const { attachUsage } = await import('../../../lib/collector/settle/usage.mjs')
    const src = (ref, kind = 't') => ({ kind, ref, hash: null, readAt: 'x' })
    const rows = [
      { id: 'author-pr:mstr-kiai/web-dossier#5', lane: 'author-pr', date: '2026-11-16', project: null, view: null, job: null, model: null, source: src('qa-wdio-author/BCIN-9/runs/r1/result.md'), facts: { key: 'BCIN-9' } },
      { id: 'run-finding:BCIN-1140-web:r1:DC-01', lane: 'run-finding', date: '2026-11-16', project: null, view: null, job: null, model: null, source: src('qa-test-run/BCIN-1140-web/runs/r1/test-results.md', 'qa-test-run'), facts: { kind: 'finding', feature: 'BCIN-1140', jiraKey: 'BCIN-10815' } },
      { id: 'session-usage:claude:s1', lane: 'session-usage', date: '2026-11-16', project: null, view: null, job: null, model: null, source: src('c'),
        facts: { status: 'reported', costUsd: 1, runs: [{ skill: 'qa-wdio-author', runDir: 'qa-wdio-author/BCIN-9/runs/r1' }, { skill: 'qa-test-run', runDir: 'qa-test-run/BCIN-1140-web/runs/r1' }] } },
    ]
    const session = attachUsage(rows).find((r) => r.lane === 'session-usage')
    expect(session.facts.attribution.features).toEqual(['BCIN-1140', 'BCIN-9'])
  })
})
