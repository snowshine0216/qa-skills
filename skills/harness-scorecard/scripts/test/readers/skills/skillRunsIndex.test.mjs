import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readSkillRuns } from '../../../lib/readers/skills/skillRunsIndex.mjs'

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
    expect(out.receipts.map((r) => [r.sourceId, r.status])).toEqual([['qa-test-plan', 'unavailable'], ['qa-test-run', 'unavailable'], ['qa-wdio-author', 'unavailable']])
    expect(out.notes.runs).toEqual([])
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
