import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { buildAuthorRow, dedupeAuthorRows, parsePrUrl, runDateOf } from '../../../lib/readers/skills/author.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const fixture = (name) => JSON.parse(readFileSync(new URL(`../../fixtures/skill-runs/author/${name}`, import.meta.url), 'utf8'))
const OPTS = { readAt: READ_AT, cutoff: '2026-10-01' }

const withPr = () => ({
  key: 'BCIN-9123', runId: '20261020T210636Z-beb9fb8d', task: fixture('task-pr.json'), run: { started_at: '2026-10-20T21:06:36.407Z' },
  pr: fixture('pr.json'), contract: fixture('automation_contract.json'), authorReceipt: null, analyzeReceipt: fixture('dispatch-receipt.json'),
  ref: 'qa-wdio-author/BCIN-9123/runs/20261020T210636Z-beb9fb8d/task.json', hash: 'sha256:abc',
})
const halted = () => ({
  key: 'BCIN-1140', runId: '20261114T090948Z-aa87442d', task: fixture('task-halted.json'), run: null, pr: null,
  contract: fixture('automation_contract.json'), authorReceipt: null, analyzeReceipt: null,
  ref: 'qa-wdio-author/BCIN-1140/runs/20261114T090948Z-aa87442d/task.json', hash: null,
})

describe('parsePrUrl', () => {
  it.each([
    ['https://github.com/mstr-kiai/web-dossier/pull/24921', { repo: 'mstr-kiai/web-dossier', number: 24921 }],
    ['https://github.com/mstr-kiai/types-mojo/pull/7/files', { repo: 'mstr-kiai/types-mojo', number: 7 }],
    [null, null], ['not a url', null],
  ])('%j', (url, out) => expect(parsePrUrl(url)).toEqual(out))
})

describe('runDateOf', () => {
  it('prefers run.json started_at, then task created_at, then the run id', () => {
    expect(runDateOf({ run: { started_at: '2026-10-20T21:06:36Z' }, task: { created_at: '2026-10-25T00:00:00Z' }, runId: '20261030T000000Z-x' })).toBe('2026-10-20')
    expect(runDateOf({ run: null, task: { created_at: '2026-10-25T00:00:00Z' }, runId: '20261030T000000Z-x' })).toBe('2026-10-25')
    expect(runDateOf({ run: null, task: {}, runId: '20261030T000000Z-x' })).toBe('2026-10-30')
    expect(runDateOf({ run: null, task: {}, runId: 'discovery' })).toBe(null)
  })
})

describe('buildAuthorRow', () => {
  it('keys the row by repo and PR number when the PR is known', () => {
    const { row } = buildAuthorRow(withPr(), OPTS)
    expect(row).toMatchObject({
      id: 'author-pr:mstr-kiai/web-dossier#24921', lane: 'author-pr', date: '2026-10-20', project: 'BCIN', model: 'opus', job: 'Library_web_report_SaveStandloneFilter',
      facts: {
        key: 'BCIN-9123', runId: '20261020T210636Z-beb9fb8d', repo: 'mstr-kiai/web-dossier', pr: 'mstr-kiai/web-dossier#24921', prNumber: 24921,
        prStatus: 'completed', runStatus: 'in_progress', merged: null, firstCiGreen: null, contractApproved: true,
        contract: [{ tc: 'BCIN-9123_01', purpose: null, specPath: null }, { tc: 'BCIN-9123_02', purpose: null, specPath: null }],
      },
      source: { kind: 'author-run', ref: 'qa-wdio-author/BCIN-9123/runs/20261020T210636Z-beb9fb8d/task.json', hash: 'sha256:abc', readAt: READ_AT },
    })
    expect(validateRow(row).ok).toBe(true)
  })

  it('keys the row by Jira key and run id when no PR exists, with an empty contract while unapproved', () => {
    const { row } = buildAuthorRow(halted(), OPTS)
    expect(row).toMatchObject({
      id: 'author-pr:BCIN-1140:20261114T090948Z-aa87442d', date: '2026-11-14', model: null,
      facts: { key: 'BCIN-1140', repo: 'mstr-kiai/web-dossier', pr: null, prNumber: null, prStatus: 'pending', merged: null, firstCiGreen: null, contractApproved: false, contract: [] },
    })
    expect(validateRow(row).ok).toBe(true)
  })

  // SPEC-unit-details §2.5: the PR join reads how far the run got and the spec files it wrote.
  it('keeps the author stage and the distinct spec paths of the contract (approved or not)', () => {
    const contract = { selected_cases: [{ id: 'X_01', spec_path: 'tests/a.spec.js' }, { id: 'X_02', spec_path: 'tests/a.spec.js' }, { id: 'X_03', spec_path: 'tests/b.spec.js' }, { id: 'X_04' }] }
    const task = { ...halted().task, stages: { ...halted().task.stages, author: { status: 'completed' } } }
    const facts = buildAuthorRow({ ...halted(), task, contract }, OPTS).row.facts
    expect(facts.specPaths).toEqual(['tests/a.spec.js', 'tests/b.spec.js'])
    expect(facts.authorStage).toBe('completed')
    expect(buildAuthorRow({ ...halted(), contract: null }, OPTS).row.facts.specPaths).toEqual([])
  })

  // SPEC-unit-details §2.6: coverage comes from the merged PRs' files in settle; the reader keeps
  // each approved TC's purpose (cut at 200 characters) and spec path.
  it('keeps each approved contract TC with its purpose (cut at 200) and spec path, and no coverage of its own', () => {
    const input = halted()
    const task = { ...input.task, plan_approval: { approved: true } }
    const contract = { selected_cases: [{ id: 'X_01', purpose: 'p'.repeat(250), spec_path: 'tests/a.spec.js' }, { id: 'X_02', purpose: 'Short', spec_path: 7 }, { purpose: 'no id' }] }
    const out = buildAuthorRow({ ...input, task, contract }, OPTS).row.facts.contract
    expect(out).toEqual([{ tc: 'X_01', purpose: `${'p'.repeat(199)}…`, specPath: 'tests/a.spec.js' }, { tc: 'X_02', purpose: 'Short', specPath: null }])
  })

  it('prefers the author dispatch model over the planner model; "unavailable" is null', () => {
    expect(buildAuthorRow({ ...withPr(), authorReceipt: { model: 'grok-4.6' } }, OPTS).row.model).toBe('grok-4.6')
    expect(buildAuthorRow({ ...withPr(), authorReceipt: { model: 'unavailable' }, analyzeReceipt: null }, OPTS).row.model).toBe(null)
  })

  it('skips runs dated before the cutoff (inclusive cutoff)', () => {
    const early = { ...withPr(), run: { started_at: '2026-09-30T23:59:00Z' } }
    expect(buildAuthorRow(early, OPTS)).toEqual({ skipped: 'BEFORE_CUTOFF', date: '2026-09-30' })
    expect(buildAuthorRow({ ...withPr(), run: { started_at: '2026-10-01T00:00:00Z' } }, OPTS).row.date).toBe('2026-10-01')
  })

  it('quarantines a run with no date at all', () => {
    const input = { ...halted(), runId: 'discovery', task: { ...halted().task, created_at: undefined } }
    expect(buildAuthorRow(input, OPTS)).toEqual({ quarantine: { ref: input.ref, reason: 'NO_RUN_DATE', detail: null } })
  })
})

describe('dedupeAuthorRows', () => {
  it('keeps the latest run when two runs name the same PR', () => {
    const a = buildAuthorRow(withPr(), OPTS).row
    const b = buildAuthorRow({ ...withPr(), runId: '20261022T000000Z-later', run: { started_at: '2026-10-22T00:00:00Z' } }, OPTS).row
    const out = dedupeAuthorRows([b, a])
    expect(out.rows.map((r) => r.facts.runId)).toEqual(['20261022T000000Z-later'])
    expect(out.duplicates).toBe(1)
  })
})
