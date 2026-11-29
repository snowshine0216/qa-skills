import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readSkillRuns } from '../../../lib/readers/skills/skillRunsIndex.mjs'
import { rebuildFreeze } from '../../../../../qa-test-plan/scripts/lib/freeze/rebuildFreeze.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const fixture = (rel) => readFileSync(new URL(`../../fixtures/skill-runs/${rel}`, import.meta.url), 'utf8')
const golden = fixture('test-run/test-results.md')
const plan = (status, body = '') => `# Feature\nOwner: QA owner · Jira: BCIN-1\nStatus: ${status}\n\n## Context\n- Approved by the owner on 2026-11-02.\n\n## Cases\n${body}\n`

describe('readSkillRuns (real temp folders)', () => {
  let root
  const write = (rel, body) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body) }
  const byId = (out) => Object.fromEntries(out.receipts.map((r) => [r.sourceId, r]))

  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'hs-skill-runs-')) })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('reports every source as unavailable when its root is missing', async () => {
    const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts.map((r) => [r.sourceId, r.status])).toEqual([['qa-test-plan', 'unavailable'], ['qa-test-run', 'unavailable'], ['qa-wdio-author', 'unavailable'], ['qa-test-explore', 'unavailable']])
    expect(out.notes.runs).toEqual([])
  })

  // SPEC-nft-feature-stage §2: qa-test-explore run folders give explore-run rows under their own receipt.
  it('reads qa-test-explore run folders into explore-run rows with a qa-test-explore receipt', async () => {
    write('qa-test-explore/BCIN-77/20261128-090000/receipts/session-claude-a.json', JSON.stringify({ schema: 1, startedAt: '2026-11-28T01:00:00Z' }))
    const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
    expect(out.rows.filter((r) => r.lane === 'explore-run').map((r) => [r.id, r.facts.state])).toEqual([['explore-run:BCIN-77:20261128-090000', 'running']])
    expect(byId(out)['qa-test-explore']).toMatchObject({ status: 'ok', itemsRead: 1 })
    expect(out.notes.explore).toEqual({ runFolders: 1, skipped: 0 })
  })

  describe('qa-test-plan', () => {
    beforeEach(() => {
      write('qa-test-plan/HANDOFF-notes.md', '# stray handoff')
      write('qa-test-plan/BCIN-1-web/test-plan.md', plan('approved', '##### TC-01 [P0] Smoke (Library / consumption)\n##### TC-02 [P1] Menus'))
      write('qa-test-plan/BCIN-2/test-plan.md', plan('approved', '[Cases](cases/r2-e2e.md)'))
      write('qa-test-plan/BCIN-2/cases/r2-e2e.md', '##### TC-01 [P0] Smoke\n##### TC-09 [P1] Added later')
      write('qa-test-plan/BCIN-2/detailed-20261101-120000/main-draft.md', plan('skeleton-approved', '[E2E](cases/e2e.md)'))
      write('qa-test-plan/BCIN-2/cases/e2e.md', '##### TC-01 [P0] Smoke\n##### TC-03 [P1] Dropped')
      write('qa-test-plan/BCIN-3/test-plan.md', plan('detailed'))
      write('qa-test-plan/BCIN-3/CURRENT-REVISION.json', '{ not json')
    })

    it('emits plan rows, scenario rows only for the plan with a frozen draft, and counts the rest', async () => {
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      const planRows = out.rows.filter((r) => r.facts.kind === 'plan').map((r) => [r.id, r.facts.status, r.date])
      expect(planRows).toEqual([
        ['plan-scenario:BCIN-1-web:plan', 'approved', '2026-11-02'],
        ['plan-scenario:BCIN-2:plan', 'approved', '2026-11-01'],
        ['plan-scenario:BCIN-3:plan', 'active', '2026-11-02'],
      ])
      const scen = out.rows.filter((r) => r.facts.kind === 'scenario').map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved])
      expect(scen).toEqual([['TC-01', true, true], ['TC-03', true, false], ['TC-09', false, true]])
      expect(out.notes.noFrozenDraft).toBe(2)
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })

    it('the qa-test-plan write-once freeze (draft.frozen.md) is the draft when present', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '##### TC-01 [P0] Smoke\n##### TC-05 [P2] Cut in review'))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      const scen = out.rows.filter((r) => r.facts.kind === 'scenario' && r.id.includes('BCIN-1-web')).map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved])
      expect(scen).toEqual([['TC-01', true, true], ['TC-02', false, true], ['TC-05', true, false]])
      expect(out.notes.noFrozenDraft).toBe(1)
    })

    const scenariosOf = (out, folder) => out.rows.filter((r) => r.facts.kind === 'scenario' && r.id.includes(`:${folder}:`)).map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved])

    it('a frozen draft never pairs by title or asks about a match; a legacy draft still does', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '##### TC-01 [P0] Smoke\n##### TC-07 [P1] Menus'))
      write('qa-test-plan/BCIN-2/cases/e2e.md', '##### TC-01 [P0] Smoke\n##### TC-08 [P1] Added later')
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      const facts = (folder) => out.rows.filter((r) => r.facts.kind === 'scenario' && r.id.includes(`:${folder}:`))
        .map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved, r.facts.matchedBy, r.facts.matchUnclear])
      expect(facts('BCIN-1-web')).toEqual([['TC-01', true, true, 'id', false], ['TC-02', false, true, null, false], ['TC-07', true, false, null, false]])
      expect(facts('BCIN-2')).toEqual([['TC-01', true, true, 'id', false], ['TC-08', true, true, 'title', false]])
    })

    it('reads bullet cases from a frozen draft', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '- TC-01 [P0] ★ Smoke (Library / consumption; automate: no)\n- TC-05 [P2] Cut in review'))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(scenariosOf(out, 'BCIN-1-web')).toEqual([['TC-01', true, true], ['TC-02', false, true], ['TC-05', true, false]])
      expect(out.rows.find((r) => r.id === 'plan-scenario:BCIN-1-web:scenario:TC-01').facts.title).toBe('Smoke')
    })

    it('falls back to draft.frozen.json caseIds when the frozen markdown yields no cases', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', 'TC-01 and TC-05 in prose only'))
      write('qa-test-plan/BCIN-1-web/draft.frozen.json', JSON.stringify({ schema: 'qa-test-plan-frozen-draft/v1', caseIds: ['TC-01', 'TC-05'] }))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(scenariosOf(out, 'BCIN-1-web')).toEqual([['TC-01', true, true], ['TC-02', false, true], ['TC-05', true, false]])
      const tc01 = out.rows.find((r) => r.id === 'plan-scenario:BCIN-1-web:scenario:TC-01')
      expect(tc01.facts).toMatchObject({ matchedBy: 'id', title: 'Smoke' })
      expect(tc01.source.ref).toBe('qa-test-plan/BCIN-1-web/draft.frozen.json')
      expect(out.quarantine).not.toContainEqual(expect.objectContaining({ reason: 'FROZEN_DRAFT_EMPTY' }))
    })

    it('quarantines a frozen draft with no cases in either source as FROZEN_DRAFT_EMPTY', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', 'no cases here'))
      write('qa-test-plan/BCIN-1-web/draft.frozen.json', JSON.stringify({ schema: 'qa-test-plan-frozen-draft/v1', caseIds: [] }))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(scenariosOf(out, 'BCIN-1-web')).toEqual([])
      expect(out.quarantine).toContainEqual({ ref: 'qa-test-plan/BCIN-1-web', reason: 'FROZEN_DRAFT_EMPTY', detail: null })
      expect(byId(out)['qa-test-plan'].status).toBe('partial')
    })

    it('quarantines an empty frozen draft with no JSON beside it', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', '')
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(out.quarantine).toContainEqual({ ref: 'qa-test-plan/BCIN-1-web', reason: 'FROZEN_DRAFT_EMPTY', detail: null })
    })

    const planFacts = (out, folder) => out.rows.find((r) => r.id === `plan-scenario:${folder}:plan`).facts
    const frozenJson = (extra) => JSON.stringify({ schema: 'qa-test-plan-frozen-draft/v1', caseIds: ['TC-01'], ...extra })

    it('surfaces draft.frozen.json provenance.kind on the plan row when the markdown has the cases', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '- TC-01 [P0] ★ Smoke (Library / consumption; automate: no)'))
      write('qa-test-plan/BCIN-1-web/draft.frozen.json', frozenJson({ provenance: { kind: 'rebuilt-from-transcript', session: 's', line: 199 } }))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(planFacts(out, 'BCIN-1-web').freezeProvenance).toBe('rebuilt-from-transcript')
      expect(planFacts(out, 'BCIN-2').freezeProvenance).toBeNull()
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })

    it('reads a freeze written by qa-test-plan rebuildFreeze: rebuilt provenance, scenarios matched by id', async () => {
      write('qa-test-plan/BCVE-11350/test-plan.md', plan('approved', '##### TC-01 [P0] Smoke\n##### TC-02 [P1] Menus renamed\n##### TC-05 [P1] Added in review'))
      write('transcript/first-draft.md', '# Draft\n\n## Cases\n- TC-01 [P0] Smoke\n- TC-02 [P1] Menus\n- TC-04 [P2] Menus renamed\n')
      const { record } = await rebuildFreeze({
        featureDir: join(root, 'qa-test-plan/BCVE-11350'), rebuiltFrom: join(root, 'transcript/first-draft.md'),
        frozenAt: '2026-11-13T08:39:36.227Z', provenance: { session: 's', line: 199 }, now: () => new Date('2026-11-17T00:00:00Z'),
      })
      expect(record.provenance.kind).toBe('rebuilt-from-transcript')
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(planFacts(out, 'BCVE-11350')).toMatchObject({ freezeProvenance: 'rebuilt-from-transcript', hasFrozenDraft: true, status: 'approved' })
      const scen = out.rows.filter((r) => r.facts.kind === 'scenario' && r.id.includes(':BCVE-11350:'))
        .map((r) => [r.facts.caseId, r.facts.inDraft, r.facts.inApproved, r.facts.matchedBy, r.facts.matchUnclear])
      expect(scen).toEqual([
        ['TC-01', true, true, 'id', false], ['TC-02', true, true, 'id', false],
        ['TC-04', true, false, null, false], ['TC-05', false, true, null, false],
      ])
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })

    it('turns an invalid provenance kind, or a normal freeze with none, into null', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '##### TC-01 [P0] Smoke'))
      for (const provenance of [{ kind: 'Rebuilt <b>' }, { kind: 42 }, 'rebuilt', undefined]) {
        write('qa-test-plan/BCIN-1-web/draft.frozen.json', frozenJson({ provenance }))
        expect(planFacts(await readSkillRuns({ outputRoot: root, readAt: READ_AT }), 'BCIN-1-web').freezeProvenance).toBeNull()
      }
    })

    it('quarantines an unparseable draft.frozen.json even when the markdown has the cases', async () => {
      write('qa-test-plan/BCIN-1-web/draft.frozen.md', plan('skeleton', '##### TC-01 [P0] Smoke'))
      write('qa-test-plan/BCIN-1-web/draft.frozen.json', '{ broken')
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(scenariosOf(out, 'BCIN-1-web')).toEqual([['TC-01', true, true], ['TC-02', false, true]])
      expect(planFacts(out, 'BCIN-1-web').freezeProvenance).toBeNull()
      expect(out.quarantine).toContainEqual({ ref: 'qa-test-plan/BCIN-1-web/draft.frozen.json', reason: 'JSON_UNPARSEABLE', detail: expect.any(String) })
    })

    it('quarantines an unparseable file and marks the receipt partial', async () => {
      const receipt = byId(await readSkillRuns({ outputRoot: root, readAt: READ_AT }))['qa-test-plan']
      expect(receipt).toMatchObject({ status: 'partial', itemsRead: 3 })
      expect(receipt.quarantined).toEqual([{ ref: 'qa-test-plan/BCIN-3/CURRENT-REVISION.json', reason: 'JSON_UNPARSEABLE', detail: expect.any(String) }])
    })

    it('refuses a symlinked plan file', async () => {
      write('elsewhere/test-plan.md', plan('approved'))
      mkdirSync(join(root, 'qa-test-plan/BCIN-4'))
      symlinkSync(join(root, 'elsewhere/test-plan.md'), join(root, 'qa-test-plan/BCIN-4/test-plan.md'))
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(out.quarantine).toContainEqual({ ref: 'qa-test-plan/BCIN-4/test-plan.md', reason: 'CANDIDATE_NOT_REGULAR', detail: null })
    })
  })

  describe('qa-test-run', () => {
    beforeEach(() => {
      write('qa-test-run/BCIN-8171-web/runs/20261023-1405/test-results.md', golden)
      write('qa-test-run/BCIN-8171-web/runs/20261024-0900/test-results.md', golden.replace('2026-10-23 14:05', '2026-10-24 09:00').replace(/^\| DC-1 \|[^\n]+\n/m, ''))
      write('qa-test-run/BCIN-8171-web/runs/20261025-0900/notes.md', 'no results file yet')
      write('qa-test-run/BCIN-8171-web/runs/20261026-0900/test-results.md', '# broken\nPlan: none\n')
      write('qa-test-run/BCIN-1140-REVIEW-20261113.md', '# stray review')
    })

    it('emits finding rows, notes every parsed run (with or without findings), and quarantines a broken file', async () => {
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(out.rows.map((r) => r.id)).toEqual(['run-finding:BCIN-8171-web:20261023-1405:run', 'run-finding:BCIN-8171-web:20261023-1405:DC-1', 'run-finding:BCIN-8171-web:20261024-0900:run'])
      expect(out.notes.runs).toEqual([
        { feature: 'BCIN-8171-web', run: '20261023-1405', date: '2026-10-23', planKey: 'BCIN-8171', runState: 'finished' },
        { feature: 'BCIN-8171-web', run: '20261024-0900', date: '2026-10-24', planKey: 'BCIN-8171', runState: 'finished' },
      ])
      expect(out.rows[0].source.hash).toMatch(/^sha256:/)
      expect(out.notes.testRun).toMatchObject({ runFolders: 4, parsed: 2, noResultsFile: 1, findings: 1 })
      const receipt = byId(out)['qa-test-run']
      expect(receipt).toMatchObject({ status: 'partial', itemsRead: 2 })
      expect(receipt.quarantined).toEqual([{ ref: 'qa-test-run/BCIN-8171-web/runs/20261026-0900/test-results.md', reason: 'RUN_UNPARSEABLE', detail: expect.not.stringContaining(root) }])
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })

    it('notes a run folder with no test-results.md as RUN_FORMAT_UNREAD in the receipt warnings', async () => {
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(byId(out)['qa-test-run'].warnings).toEqual([{ ref: 'qa-test-run/BCIN-8171-web/runs/20261025-0900', reason: 'RUN_FORMAT_UNREAD' }])
    })

    it('emits one finding row per product issue file, folds the DC row that links it, and quarantines a broken one', async () => {
      const dir = 'qa-test-run/BCIN-8171-web/runs/20261023-1405'
      write(`${dir}/findings/issues/I-02-python-query-type-label.md`, '# I-02: [Library] Python query report shows Type "Report"\n\n- Kind: product (confirmed)\n- Severity (proposed): High\n- Jira: BCIN-10816\n')
      write(`${dir}/findings/issues/I-04.md`, '# I-04: [Library] Second\n\n- Kind: product (suspected)\n- Cases: TC-04\n')
      write(`${dir}/findings/issues/I-05.md`, 'broken, no heading')
      write(`${dir}/findings/issues/B-01.md`, '# B-01: Blocker\n\n- Kind: blocker\n')
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      const findings = out.rows.filter((r) => r.facts.kind === 'finding' && r.id.includes('20261023-1405'))
      expect(findings.map((r) => [r.id, r.facts.jiraKey, r.facts.jiraKeySource, r.facts.severity])).toEqual([
        ['run-finding:BCIN-8171-web:20261023-1405:I-02', 'BCIN-10816', 'issue-file', 'Major'],
        ['run-finding:BCIN-8171-web:20261023-1405:I-04', null, null, null],
      ])
      expect(findings[0].facts.sourceRef).toBe(`${dir}/findings/issues/I-02-python-query-type-label.md`)
      expect(byId(out)['qa-test-run'].quarantined).toContainEqual({ ref: `${dir}/findings/issues/I-05.md`, reason: 'RUN_ISSUE_UNREADABLE', detail: 'NO_HEADING' })
      expect(out.notes.testRun).toMatchObject({ findings: 2 })
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })
  })

  describe('qa-wdio-author', () => {
    const run = (key, id, task, extra = {}) => {
      write(`qa-wdio-author/${key}/runs/${id}/task.json`, typeof task === 'string' ? task : JSON.stringify(task))
      Object.entries(extra).forEach(([rel, body]) => write(`qa-wdio-author/${key}/runs/${id}/${rel}`, body))
    }

    beforeEach(() => {
      run('BCIN-9123', '20261020T210636Z-beb9fb8d', fixture('author/task-pr.json'), { 'pr.json': fixture('author/pr.json'), 'ledger/automation_contract.json': fixture('author/automation_contract.json'), 'ledger/automation_contract.draft.json.dispatch-receipt.json': fixture('author/dispatch-receipt.json') })
      run('BCIN-1140', '20261114T090948Z-aa87442d', fixture('author/task-halted.json'))
      run('BCIN-9016', '20260831T015126Z-d1f2ea95', { status: 'blocked', created_at: '2026-08-31T01:51:26Z', stages: {} })
      run('BCIN-9416', '20261028T041420Z-400844eb', '{ truncated')
      write('qa-wdio-author/BCIN-1140/latest', '20261114T090948Z-aa87442d')
      write('qa-wdio-author/streamline-retirement/runs/20261028-discovery/HANDOFF.md', '# not a skill run')
      write('qa-wdio-author/BCIN-152/runs/20261021T012244Z-976894ef/HANDOFF.md', '# no task file')
    })

    it('emits author rows from the cutoff on, counts skipped runs, and quarantines a broken task file', async () => {
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT })
      expect(out.rows.map((r) => [r.id, r.model])).toEqual([
        ['author-pr:BCIN-1140:20261114T090948Z-aa87442d', null],
        ['author-pr:mstr-kiai/web-dossier#24921', 'opus'],
      ])
      expect(out.notes.author).toMatchObject({ runFolders: 5, beforeCutoff: 1, noTaskFile: 1, nonKeyFolders: 1, duplicates: 0 })
      const receipt = byId(out)['qa-wdio-author']
      expect(receipt).toMatchObject({ status: 'partial', itemsRead: 3 })
      expect(receipt.quarantined).toEqual([{ ref: 'qa-wdio-author/BCIN-9416/runs/20261028T041420Z-400844eb/task.json', reason: 'JSON_UNPARSEABLE', detail: expect.any(String) }])
      expect(out.rows.every((r) => validateRow(r).ok)).toBe(true)
    })

    it('honours a later cutoff', async () => {
      const out = await readSkillRuns({ outputRoot: root, readAt: READ_AT, cutoff: '2026-11-01' })
      expect(out.rows.map((r) => r.facts.key)).toEqual(['BCIN-1140'])
      expect(out.notes.author.beforeCutoff).toBe(2)
    })
  })
})
