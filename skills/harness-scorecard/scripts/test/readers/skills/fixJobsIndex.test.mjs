import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { describeRef, readFixJobs } from '../../../lib/readers/skills/fixJobsIndex.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/skill-runs/fix-jobs')
const taskStart = (tc, now = '2026-10-27T11:28:21+08:00') =>
  JSON.stringify({ kind: 'task-start', now, actor: 'cursor-agent', taskKey: `JOB_A:${tc}:20261027`, obligation: { job: 'JOB_A', failedTc: tc } })

describe('describeRef (pure path classification)', () => {
  it.each([
    ['LibraryWeb_Report_Sort-20261027/work/fix_plan.json', { kind: 'plan', folder: 'LibraryWeb_Report_Sort-20261027', pathDate: '2026-10-27', folderJob: 'LibraryWeb_Report_Sort' }],
    ['LibraryWeb_Report_MDXReport/archive-20261014/work/fix_plan.json', { kind: 'plan', folder: 'LibraryWeb_Report_MDXReport', pathDate: '2026-10-14', folderJob: 'LibraryWeb_Report_MDXReport' }],
    ['session-20261020-report-editor/LibraryWeb_Report_MDXReport/work/fix_plan.json', { kind: 'plan', folder: 'session-20261020-report-editor', pathDate: '2026-10-20', folderJob: 'LibraryWeb_Report_MDXReport' }],
    ['Reset_WDIO-20261019pm/work/fix_plan.json', { kind: 'plan', folder: 'Reset_WDIO-20261019pm', pathDate: '2026-10-19', folderJob: 'Reset_WDIO' }],
    ['20261105-afternoon/libraryhomepage/work/fix_plan.json', { kind: 'plan', folder: '20261105-afternoon', pathDate: '2026-11-05', folderJob: null }],
    ['_combined-20261019/work/fix_plan.json', { kind: 'plan', folder: '_combined-20261019', pathDate: '2026-10-19', folderJob: null }],
    ['LibraryWeb_Report_MDXReport/work/fix_plan.json', { kind: 'plan', folder: 'LibraryWeb_Report_MDXReport', pathDate: null, folderJob: 'LibraryWeb_Report_MDXReport' }],
  ])('%s', (rel, expected) => {
    expect(describeRef(rel)).toEqual(expected)
  })

  it.each([
    ['X/events/a.json', 'event'],
    ['X/top-level.json', 'event'],
    ['X/context/recorder-inputs/Sort-task-start.json', 'event'],
    ['X/work/events/task-start.json', 'event'],
    ['X/work/safety-scan.json', 'scan'],
    ['X/events/safety-scan.stdout.json', 'scan'],
    ['X/work/approval_source.txt', 'approval-source'],
    ['X/approval_source.txt', 'approval-source'],
    ['X/work/assertion_changes.json', 'assertion-table'],
    ['X/model-routing-receipt.json', 'routing'],
    ['X/context/source_inventory.json', 'ignore'],
    ['X/work/fix_plan.md', 'ignore'],
    ['X/console.txt', 'ignore'],
    ['notes.md', 'ignore'],
  ])('%s → %s', (rel, kind) => {
    expect(describeRef(rel).kind).toBe(kind)
  })
})

describe('readFixJobs on the sanitized real-example fixtures', () => {
  const out = readFixJobs({ root: FIXTURES, readAt: READ_AT })
  const byTc = Object.fromEntries(out.rows.map((r) => [r.facts.tc, r]))

  it('emits one valid row per TC episode and skips the run before the cutoff', () => {
    expect(out.rows.map((r) => r.facts.tc)).toEqual(['BCDA-10101_3', 'BCIN-6512_15', 'BCIN-9252_05', 'TC23913', 'TC83699', 'TC85322', 'TC99182_06', 'TC99187_06'])
    out.rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(out.notes.beforeCutoff).toEqual({ runs: 1, items: 1 })
    expect(out.quarantine).toEqual([])
  })

  it('reads each variant', () => {
    const pick = (r) => ({ step: r.facts.step, approved: r.facts.approved, pr: r.facts.pr, fixBot: r.facts.fixBotSignal, risky: r.facts.risky, job: r.job, model: r.model })
    expect(pick(byTc.TC85322)).toEqual({ step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#25300', fixBot: true, risky: [], job: 'LibraryWeb_Report_Sort', model: null })
    expect(pick(byTc.TC99182_06)).toEqual({ step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#25306', fixBot: false, risky: [{ flag: 'assertion_loosened', approved: true }], job: 'Snapshot_E2E', model: null })
    expect(pick(byTc['BCIN-9252_05'])).toMatchObject({ step: 'planned', approved: false, pr: null })
    expect(pick(byTc.TC23913)).toMatchObject({ step: 'handed', approved: null, fixBot: true, job: 'LibraryHomePage_WDIO' })
    expect(pick(byTc['BCIN-6512_15'])).toEqual({ step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#25184', fixBot: false, risky: [], job: 'LibraryWeb_Report_MDXReport', model: 'gpt-6.1-sol' })
    expect(pick(byTc['BCDA-10101_3'])).toMatchObject({ step: 'approved', risky: [{ flag: 'wait_or_sleep_added', approved: true }] })
    expect(byTc.TC99187_06.facts).toMatchObject({ step: 'implemented', disposition: 'candidate-produced' })
    expect(byTc.TC85322.source).toMatchObject({ kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/LibraryWeb_Report_Sort-20261027/events/pr-link-25300.json' })
    expect(byTc.TC85322.source.hash).toMatch(/^sha256:[0-9a-f]{64}$/)
  })

  it('returns one ok receipt for the source', () => {
    expect(out.receipts).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ sourceId: 'qa-wdio-fix-jobs', status: 'ok', quarantined: [], error: null })
    expect(out.receipts[0].itemsRead).toBeGreaterThan(20)
  })
})

describe('readFixJobs (real temp folders)', () => {
  let tmp
  const write = (rel, body) => { mkdirSync(join(tmp, rel, '..'), { recursive: true }); writeFileSync(join(tmp, rel), body) }
  beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'hs-fixjobs-')) })
  afterEach(() => rmSync(tmp, { recursive: true, force: true }))

  it('a missing root gives an unavailable receipt and no rows, without throwing', () => {
    const out = readFixJobs({ root: join(tmp, 'qa-wdio-fix-jobs'), readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts).toEqual([expect.objectContaining({ sourceId: 'qa-wdio-fix-jobs', status: 'unavailable', itemsRead: 0, quarantined: [] })])
    expect(out.notes.rootMissing).toBe(true)
  })

  it('an unparseable JSON file is quarantined, the receipt is partial, and the rest is still read', () => {
    write('root/J-20261027/events/review-status.json', 'Running skill: qa-progress\nsecret-ish output')
    write('root/J-20261027/events/task-start.json', taskStart('TC1001'))
    const out = readFixJobs({ root: join(tmp, 'root'), readAt: READ_AT })
    expect(out.rows.map((r) => r.facts.tc)).toEqual(['TC1001'])
    expect(out.quarantine).toEqual([{ ref: 'qa-wdio-fix-jobs/J-20261027/events/review-status.json', reason: 'INVALID_JSON', detail: expect.any(String) }])
    expect(out.quarantine[0].detail).not.toMatch(/Running|secret/)
    expect(out.receipts[0]).toMatchObject({ status: 'partial', quarantined: out.quarantine })
  })

  it('a symlinked file is not followed', () => {
    write('outside/linked.json', taskStart('TC_SYM'))
    write('root/S-20261027/events/task-start.json', taskStart('TC2002'))
    symlinkSync(join(tmp, 'outside/linked.json'), join(tmp, 'root/S-20261027/events/linked.json'))
    const out = readFixJobs({ root: join(tmp, 'root'), readAt: READ_AT })
    expect(out.rows.map((r) => r.facts.tc)).toEqual(['TC2002'])
    expect(out.receipts[0].status).toBe('ok')
  })
})
