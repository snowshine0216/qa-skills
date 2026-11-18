// Evidence listing (SPEC-data-accuracy §4.7): the plan and run folders of one feature under a real
// temp output folder. I/O boundary; the parsers are pure and tested with plain text.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { caseBlockOf, caseResultOf, caseTitlesOf, headingTitle, listEvidence } from '../../lib/ui/evidenceListing.mjs'

describe('caseTitlesOf', () => {
  it('reads list and heading case lines, strips priority, star and the trailing parenthetical', () => {
    const text = [
      '- TC-01 [P0] ★ Set "Remove from the report", save and reopen (Library-Report / authoring; automate: no)',
      '##### TC-05 [P1] Add standalone filter as embedded (Library-Report / authoring)',
      'Mentions TC-09 inline only',
      '- TC-01 duplicate line',
    ].join('\n')
    expect(caseTitlesOf(text)).toEqual([
      { tc: 'TC-01', title: 'Set "Remove from the report", save and reopen' },
      { tc: 'TC-05', title: 'Add standalone filter as embedded' },
    ])
    expect(caseTitlesOf('')).toEqual([])
  })
})

describe('headingTitle', () => {
  it('returns the first heading without its id prefix, or null', () => {
    expect(headingTitle('# I-03: [Area] Something broke\n\n- Kind: x', 'I-03')).toBe('[Area] Something broke')
    expect(headingTitle('# TC-12: Drag a chip', 'TC-12')).toBe('Drag a chip')
    expect(headingTitle('# TC-128 — blocked', 'TC-128')).toBe('blocked')
    expect(headingTitle('no heading here', 'X-01')).toBeNull()
  })
})

// §4.9: a case audit's verdict, from its first Result or Status line.
describe('caseResultOf', () => {
  it('reads pass, fail, blocked, partial and not run from the first Result or Status line', () => {
    expect(caseResultOf('# TC-07: x\n- Result (proposed): pass (main behavior holds)')).toBe('pass')
    expect(caseResultOf('Result: **blocked**. First prerequisite')).toBe('blocked')
    expect(caseResultOf('Status: BLOCKED at the application editor.')).toBe('blocked')
    expect(caseResultOf('**Result:** failed on step 2')).toBe('fail')
    expect(caseResultOf('Result: not run. Owner-manual handoff')).toBe('not run')
    expect(caseResultOf('Result: NOT STARTED')).toBe('not run')
    expect(caseResultOf('Result: unreachable / partial')).toBe('blocked')
    expect(caseResultOf('Result: partial, two of three')).toBe('partial')
  })
  it('another wording is "other"; no line is null', () => {
    expect(caseResultOf('Result: 20 of 20 switches read; all match')).toBe('other')
    expect(caseResultOf('# TC-01: no result line')).toBeNull()
    expect(caseResultOf(null)).toBeNull()
  })
})

// SPEC-data-accuracy §4.9: the text of one case, from its case line to the next case or heading.
describe('caseBlockOf', () => {
  const PLAN = [
    '### Compatibility',
    '##### TC-25 [P1] Old server hides the section (x)',
    'Pre: server < 11.6.',
    '1. Open the editor.',
    '   → Section hidden.',
    '',
    '##### TC-31 [P2] Embedded editing follows the setting (y)',
    'Pre: host page.',
    '#### Next group',
    '- TC-40 [P1] A bullet case (z)',
    '  continued detail',
    '- TC-41 [P2] Next bullet case',
    '- TC-410 [P2] Not TC-41',
  ].join('\n')
  it('a heading case runs to the next case or heading, trailing blank lines dropped', () => {
    expect(caseBlockOf(PLAN, 'TC-25')).toBe('##### TC-25 [P1] Old server hides the section (x)\nPre: server < 11.6.\n1. Open the editor.\n   → Section hidden.')
    expect(caseBlockOf(PLAN, 'TC-31')).toBe('##### TC-31 [P2] Embedded editing follows the setting (y)\nPre: host page.')
  })
  it('a bullet case keeps its continuation lines and stops at the next bullet case', () => {
    expect(caseBlockOf(PLAN, 'TC-40')).toBe('- TC-40 [P1] A bullet case (z)\n  continued detail')
    expect(caseBlockOf(PLAN, 'TC-41')).toBe('- TC-41 [P2] Next bullet case')
  })
  it('a line that only mentions the id is not the case; an absent case is null', () => {
    expect(caseBlockOf('| TC-07 | row |\n- Q6: see TC-07', 'TC-07')).toBeNull()
    expect(caseBlockOf(PLAN, 'TC-99')).toBeNull()
    expect(caseBlockOf(null, 'TC-25')).toBeNull()
  })
  it('caps a long block and says so', () => {
    const long = ['##### TC-01 Long', ...Array.from({ length: 200 }, (_, i) => `step ${i} ${'x'.repeat(40)}`)].join('\n')
    const block = caseBlockOf(long, 'TC-01')
    expect(block.length).toBeLessThan(4100)
    expect(block.endsWith('… (cut; open the file for the rest)')).toBe(true)
  })
})

describe('listEvidence (temp output folder)', () => {
  let root, outside, out
  const put = (rel, text = '') => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text) }
  const RUN = 'qa-test-run/BCIN-1/runs/20261101-0900'

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-evlist-'))
    outside = mkdtempSync(join(tmpdir(), 'hs-evlist-out-'))
    out = join(root, 'output')
    put(`${RUN}/test-results.md`, '# results')
    put(`${RUN}/findings/issues/I-01.md`, '# I-01: Cancel shows unsupported\n- Kind: product (confirmed)')
    put(`${RUN}/findings/issues/TC-01.md`, '# not an issue')
    put(`${RUN}/findings/excluded/X-01.md`, '# X-01: Owner manual lane')
    put(`${RUN}/audit/I-01.md`, '# audit')
    put(`${RUN}/audit/cases/TC-01.md`, '# TC-01: Cancel a prompted report\n- Result (proposed): pass')
    put(`${RUN}/evidence/TC-01-a.png`)
    put(`${RUN}/evidence/TC-02/b.jpg`)
    put(`${RUN}/evidence/notes.txt`)
    put(`${RUN}/receipts/session-claude-abc.json`, JSON.stringify({ schema: 1, skill: 'qa-test-run', runtime: 'claude', sessionId: 'abc-123', startedAt: '2026-11-01T00:00:00.000Z' }))
    put(`${RUN}/receipts/session-claude-bad.json`, JSON.stringify({ runtime: 'claude', sessionId: '../../etc/passwd' }))
    put(`${RUN}/receipts/session-claude-broken.json`, '{not json')
    put(`${RUN}/work/lane-brief.md`, 'brief')
    put('qa-test-run/BCIN-1-web/runs/20261020-old/results.json', '{}')
    put('qa-test-run/BCIN-10/runs/20261101-0000/test-results.md', 'other feature')
    put('qa-test-plan/BCIN-1/draft.frozen.md', '- TC-01 [P0] Cancel a prompted report (Library)\n- TC-02 [P1] Sort grid (Library)')
    put('qa-test-plan/BCIN-1/draft.frozen.json', JSON.stringify({ source: 'test-plan.md', frozenAt: '2026-11-01T00:00:00.000Z', provenance: { kind: 'rebuilt-from-transcript' } }))
    put('qa-test-plan/BCIN-1/cases/functional.md', '##### TC-01 [P0] Cancel a prompted report')
    put('qa-test-plan/BCIN-1/receipts/session-claude-p1.json', JSON.stringify({ runtime: 'claude', sessionId: 'p1', startedAt: '2026-10-31T23:50:00.000Z', endedAt: '2026-11-01T00:10:00.000Z' }))
    put('qa-test-plan/BCIN-1/briefing.md', '# BCIN-1 briefing')
    put('qa-test-plan/BCIN-1/test-plan.md', '- TC-02 [P1] Sort grid, approved wording\n  → sorted')
    put('qa-test-plan/BCIN-2/cases/b.md', '##### TC-07 [P1] Second case (x)')
    put('qa-test-plan/BCIN-2/cases/a.md', '##### TC-03 [P1] First case (x)')
    put('qa-test-plan/BCIN-1-web/test-plan.md', '- TC-01 [P0] Web case (Library)')
    put('qa-test-plan/BCIN-1-web/briefing.md', '# web briefing')
    writeFileSync(join(outside, 'secret.png'), 'x')
    mkdirSync(join(outside, 'runs', 'r1'), { recursive: true })
    writeFileSync(join(outside, 'runs', 'r1', 'test-results.md'), 'outside')
    symlinkSync(join(outside, 'secret.png'), join(out, RUN, 'evidence', 'TC-01-link.png'))
    symlinkSync(outside, join(out, 'qa-test-run', 'BCIN-1-ios'))
    symlinkSync(join(outside, 'runs', 'r1'), join(out, 'qa-test-run', 'BCIN-1', 'runs', 'linked-run'))
  })
  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  })

  it('lists the frozen draft, its provenance, the plan cases and plan receipts', () => {
    const { plan } = listEvidence({ outputDir: out, featureKey: 'BCIN-1' })
    expect(plan.folder).toBe('qa-test-plan/BCIN-1')
    expect(plan.frozen).toEqual({ path: 'qa-test-plan/BCIN-1/draft.frozen.md', provenance: { kind: 'rebuilt-from-transcript', source: 'test-plan.md', frozenAt: '2026-11-01T00:00:00.000Z' } })
    expect(plan.cases).toEqual([
      { tc: 'TC-01', title: 'Cancel a prompted report', file: 'qa-test-plan/BCIN-1/draft.frozen.md' },
      { tc: 'TC-02', title: 'Sort grid', file: 'qa-test-plan/BCIN-1/draft.frozen.md' },
    ])
    expect(plan.caseFiles).toEqual(['qa-test-plan/BCIN-1/cases/functional.md'])
    expect(plan.receipts).toEqual([{ file: 'qa-test-plan/BCIN-1/receipts/session-claude-p1.json', runtime: 'claude', sessionId: 'p1', startedAt: '2026-10-31T23:50:00.000Z', endedAt: '2026-11-01T00:10:00.000Z' }])
    expect(plan.briefing).toBe('qa-test-plan/BCIN-1/briefing.md')
    expect(plan.planFile).toBe('qa-test-plan/BCIN-1/test-plan.md')
    expect(plan.caseText).toBeNull()
  })

  // SPEC-unit-details §2.7: a plan row's own folder (a platform plan such as BCIN-1140-web).
  it('with a plan folder: lists that folder, not the feature-key folder; an unsafe folder lists nothing', () => {
    const { plan, runs } = listEvidence({ outputDir: out, featureKey: 'BCIN-1', planFolder: 'BCIN-1-web' })
    expect([plan.folder, plan.planFile, plan.briefing, plan.frozen]).toEqual(['qa-test-plan/BCIN-1-web', 'qa-test-plan/BCIN-1-web/test-plan.md', 'qa-test-plan/BCIN-1-web/briefing.md', null])
    expect(plan.caseFiles).toEqual(['qa-test-plan/BCIN-1-web/test-plan.md'])
    expect(runs.map((r) => r.folder)).toContain('BCIN-1')
    expect(listEvidence({ outputDir: out, featureKey: 'BCIN-1', planFolder: '../BCIN-1' }).plan.folder).toBeNull()
  })

  it('with a case id: that case in the frozen draft and in the approved plan (case files first, then test-plan.md)', () => {
    const one = listEvidence({ outputDir: out, featureKey: 'BCIN-1', caseId: 'TC-01' }).plan.caseText
    expect(one).toEqual({
      draft: { file: 'qa-test-plan/BCIN-1/draft.frozen.md', excerpt: '- TC-01 [P0] Cancel a prompted report (Library)' },
      approved: { file: 'qa-test-plan/BCIN-1/cases/functional.md', excerpt: '##### TC-01 [P0] Cancel a prompted report' },
    })
    const two = listEvidence({ outputDir: out, featureKey: 'BCIN-1', caseId: 'TC-02' }).plan.caseText
    expect(two.approved).toEqual({ file: 'qa-test-plan/BCIN-1/test-plan.md', excerpt: '- TC-02 [P1] Sort grid, approved wording\n  → sorted' })
    expect(listEvidence({ outputDir: out, featureKey: 'BCIN-1', caseId: 'TC-77' }).plan.caseText).toEqual({ draft: null, approved: null })
    expect(listEvidence({ outputDir: out, featureKey: 'BCIN-1', caseId: '../x' }).plan.caseText).toBeNull()
  })

  it('without a frozen draft, reads the current case files in order', () => {
    const { plan } = listEvidence({ outputDir: out, featureKey: 'BCIN-2' })
    expect(plan.frozen).toBeNull()
    expect(plan.caseFiles).toEqual(['qa-test-plan/BCIN-2/cases/a.md', 'qa-test-plan/BCIN-2/cases/b.md'])
    expect(plan.cases.map((c) => [c.tc, c.title, c.file])).toEqual([['TC-03', 'First case', 'qa-test-plan/BCIN-2/cases/a.md'], ['TC-07', 'Second case', 'qa-test-plan/BCIN-2/cases/b.md']])
  })

  it("lists only this feature's run folders, never a symlinked folder or run", () => {
    const { runs } = listEvidence({ outputDir: out, featureKey: 'BCIN-1' })
    expect(runs.map((r) => [r.folder, r.run, r.hasResults])).toEqual([['BCIN-1', '20261101-0900', true], ['BCIN-1-web', '20261020-old', false]])
  })

  it('reads issue and excluded headings, audits, evidence images, receipts and the lane brief', () => {
    const run = listEvidence({ outputDir: out, featureKey: 'BCIN-1' }).runs[0]
    expect(run.ref).toBe(RUN)
    expect(run.issues).toEqual([{ id: 'I-01', title: 'Cancel shows unsupported', file: `${RUN}/findings/issues/I-01.md` }])
    expect(run.excluded).toEqual([{ id: 'X-01', title: 'Owner manual lane', file: `${RUN}/findings/excluded/X-01.md` }])
    expect(run.issueAudits).toEqual([{ id: 'I-01', file: `${RUN}/audit/I-01.md` }])
    expect(run.caseAudits).toEqual([{ tc: 'TC-01', title: 'Cancel a prompted report', file: `${RUN}/audit/cases/TC-01.md`, result: 'pass' }])
    expect(run.evidence).toEqual([`${RUN}/evidence/TC-01-a.png`, `${RUN}/evidence/TC-02/b.jpg`])
    expect(run.receipts).toEqual([
      { file: `${RUN}/receipts/session-claude-abc.json`, runtime: 'claude', sessionId: 'abc-123', startedAt: '2026-11-01T00:00:00.000Z', endedAt: null },
      { file: `${RUN}/receipts/session-claude-bad.json`, runtime: 'claude', sessionId: null, startedAt: null, endedAt: null },
      { file: `${RUN}/receipts/session-claude-broken.json`, runtime: null, sessionId: null, startedAt: null, endedAt: null },
    ])
    expect(run.laneBrief).toBe(`${RUN}/work/lane-brief.md`)
  })

  it('adds a run folder named by the ledger rows, but never an unsafe name', () => {
    put('qa-test-run/blind-BCIN-1-x/runs/r1/test-results.md', 'x')
    const { runs } = listEvidence({ outputDir: out, featureKey: 'BCIN-1', runFolders: ['blind-BCIN-1-x', '../secret', 'BCIN-1'] })
    expect(runs.map((r) => r.folder)).toEqual(['BCIN-1', 'BCIN-1-web', 'blind-BCIN-1-x'])
  })

  it('reads I-<n>-<slug>.md issue files as I-<n>, like the collect reader, and still skips symlinks', () => {
    const SLUG_RUN = 'qa-test-run/BCIN-7/runs/20261102-0900'
    put(`${SLUG_RUN}/test-results.md`, '# results')
    put(`${SLUG_RUN}/findings/issues/I-02-cancel-shows-unsupported.md`, '# I-02: Cancel shows unsupported')
    put(`${SLUG_RUN}/findings/issues/I-10.md`, '# I-10: Plain name')
    put(`${SLUG_RUN}/findings/issues/II-03.md`, '# not an issue')
    writeFileSync(join(outside, 'I-04-secret.md'), '# I-04: outside')
    symlinkSync(join(outside, 'I-04-secret.md'), join(out, SLUG_RUN, 'findings', 'issues', 'I-04-secret.md'))
    const run = listEvidence({ outputDir: out, featureKey: 'BCIN-7' }).runs[0]
    expect(run.issues).toEqual([
      { id: 'I-02', title: 'Cancel shows unsupported', file: `${SLUG_RUN}/findings/issues/I-02-cancel-shows-unsupported.md` },
      { id: 'I-10', title: 'Plain name', file: `${SLUG_RUN}/findings/issues/I-10.md` },
    ])
  })

  it('never follows a symlinked fixed folder (findings/issues, receipts, audit/cases, evidence, work, plan cases) out of its root', () => {
    const LINK_RUN = 'qa-test-run/BCIN-8/runs/20261103-0900'
    const away = join(outside, 'away')
    const awayPut = (rel, text = 'outside') => { const p = join(away, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text) }
    awayPut('issues/I-01.md', '# I-01: Outside issue')
    awayPut('receipts/session-claude-out.json', JSON.stringify({ runtime: 'claude', sessionId: 'out' }))
    awayPut('cases/TC-01.md', '# TC-01: Outside case audit')
    awayPut('evidence/TC-01.png')
    awayPut('work/lane-brief.md')
    awayPut('plan-cases/functional.md', '##### TC-09 [P0] Outside plan case')
    awayPut('plan-receipts/session-claude-pout.json', JSON.stringify({ runtime: 'claude', sessionId: 'pout' }))
    put(`${LINK_RUN}/test-results.md`, '# results')
    mkdirSync(join(out, LINK_RUN, 'findings'), { recursive: true })
    mkdirSync(join(out, LINK_RUN, 'audit'), { recursive: true })
    symlinkSync(join(away, 'issues'), join(out, LINK_RUN, 'findings', 'issues'))
    symlinkSync(join(away, 'receipts'), join(out, LINK_RUN, 'receipts'))
    symlinkSync(join(away, 'cases'), join(out, LINK_RUN, 'audit', 'cases'))
    symlinkSync(join(away, 'evidence'), join(out, LINK_RUN, 'evidence'))
    symlinkSync(join(away, 'work'), join(out, LINK_RUN, 'work'))
    put('qa-test-plan/BCIN-8/test-plan.md', '- TC-01 [P0] Inside plan case')
    symlinkSync(join(away, 'plan-cases'), join(out, 'qa-test-plan', 'BCIN-8', 'cases'))
    symlinkSync(join(away, 'plan-receipts'), join(out, 'qa-test-plan', 'BCIN-8', 'receipts'))
    const { plan, runs } = listEvidence({ outputDir: out, featureKey: 'BCIN-8' })
    expect(runs.map((r) => [r.run, r.issues, r.receipts, r.caseAudits, r.evidence, r.laneBrief]))
      .toEqual([['20261103-0900', [], [], [], [], null]])
    expect(plan.caseFiles).toEqual(['qa-test-plan/BCIN-8/test-plan.md'])
    expect(plan.cases.map((c) => c.tc)).toEqual(['TC-01'])
    expect(plan.receipts).toEqual([])
  })

  it('never follows a symlinked runs folder or audit folder out of qa-test-run', () => {
    const away = join(outside, 'away-runs')
    mkdirSync(join(away, 'r9', 'findings', 'issues'), { recursive: true })
    writeFileSync(join(away, 'r9', 'test-results.md'), 'outside')
    mkdirSync(join(away, 'audit'), { recursive: true })
    writeFileSync(join(away, 'audit', 'I-01.md'), '# outside audit')
    mkdirSync(join(out, 'qa-test-run', 'BCIN-9'), { recursive: true })
    symlinkSync(away, join(out, 'qa-test-run', 'BCIN-9', 'runs'))
    put('qa-test-run/BCIN-9-web/runs/r1/test-results.md', '# results')
    symlinkSync(join(away, 'audit'), join(out, 'qa-test-run', 'BCIN-9-web', 'runs', 'r1', 'audit'))
    const { runs } = listEvidence({ outputDir: out, featureKey: 'BCIN-9' })
    expect(runs.map((r) => [r.folder, r.run, r.issueAudits])).toEqual([['BCIN-9-web', 'r1', []]])
  })

  it('allocates no more than the file size for a capped read', () => {
    const spy = vi.spyOn(Buffer, 'alloc')
    try {
      listEvidence({ outputDir: out, featureKey: 'BCIN-1' })
      const sizes = spy.mock.calls.map(([size]) => size)
      expect(sizes.length).toBeGreaterThan(0)
      expect(Math.max(...sizes)).toBeLessThan(1024)
    } finally {
      spy.mockRestore()
    }
  })

  it('a missing feature, a missing output folder or an unsafe key gives empty sections', () => {
    const empty = { folder: null, planFile: null, frozen: null, caseFiles: [], cases: [], receipts: [], briefing: null, caseText: null }
    expect(listEvidence({ outputDir: out, featureKey: 'BCIN-404' })).toEqual({ featureKey: 'BCIN-404', plan: empty, runs: [] })
    expect(listEvidence({ outputDir: join(root, 'nope'), featureKey: 'BCIN-1' }).runs).toEqual([])
    expect(listEvidence({ outputDir: out, featureKey: '../BCIN-1' })).toEqual({ featureKey: null, plan: empty, runs: [] })
    expect(listEvidence({ outputDir: out, featureKey: null }).plan).toEqual(empty)
  })
})
