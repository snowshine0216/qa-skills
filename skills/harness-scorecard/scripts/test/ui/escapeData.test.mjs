// New feature test → escapes block (SPEC-stage-3 §6, plan task 6a). Pure: fixture rows in, the tab's
// counts, weekly recall and missed-at split, confirmed escape list and codebook line out.
import { describe, expect, it } from 'vitest'
import { escapeTab } from '../../lib/ui/escapeData.mjs'
import { apiResponse } from '../../lib/ui/api.mjs'

const AS_OF = '2026-11-30'
const receipts = ['jira', 'qa-test-run', 'github', 'qa-test-plan', 'qa-wdio-author', 'usage', 'grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts', 'qa-wdio-fix-jobs']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-16T00:00:00Z' }

const correction = (key, field, to, reason, at) => ({ id: `${key}:${field}:${at}`, rowId: `defect:${key}`, field, to, reason, actor: 'owner', at })
const defect = (key, date, facts, corrections = []) => ({
  id: `defect:${key}`, lane: 'defect', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: { labels: [], regression: 'new-feature', resolution: null, created: `${date}T01:00:00.000-0400`, featureKeys: [], escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: false, ...facts },
  corrections, verdictOverride: null,
})

const ROWS = [
  defect('BCIN-1', '2026-11-02', { escapeState: 'ai-found', labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 1 }),
  defect('BCIN-5', '2026-11-02', { escapeState: 'confirmed', missedAt: 'plan', escapeLabelInJira: true }, [
    correction('BCIN-5', 'facts.escapeState', 'confirmed', 'First look: missed', '2026-11-03T10:00:00Z'),
    correction('BCIN-5', 'facts.missedAt', 'plan', 'The plan had no export scenario', '2026-11-04T10:00:00Z'),
  ]),
  defect('BCIN-6', '2026-11-04', { escapeState: 'confirmed', escapeCustomer: true, escapeFeature: 'BCIN-200' }),
  defect('BCIN-7', '2026-11-10', { escapeState: 'candidate' }),
  defect('BCIN-8', '2026-11-10', { escapeState: 'rejected' }, [correction('BCIN-8', 'facts.escapeState', 'rejected', 'Duplicate of an old bug', '2026-11-11T10:00:00Z')]),
  defect('BCIN-9', '2026-11-10', { escapeState: 'confirmed', missedAt: 'run', escapeCode: 'E1', escapeCustomer: true }, [
    correction('BCIN-9', 'facts.escapeState', 'confirmed', 'The run skipped the step', '2026-11-11T10:00:00Z'),
    correction('BCIN-9', 'facts.escapeCode', 'E1', 'Coded later', '2026-11-12T10:00:00Z'),
  ]),
  defect('BCIN-10', '2026-11-12', { escapeState: 'ai-found', labels: ['ai-discovered'] }),
  defect('BCIN-11', '2026-11-12', { escapeFeature: undefined }),
]

const ZERO = { plan: 0, run: 0, misclassified: 0, filing: 0, 'out-of-reach': 0, 'not-given': 0 }
const tab = (filter = {}) => escapeTab(ROWS, { receipts, filter, asOf: AS_OF })

describe('escapes block: headline counts', () => {
  it('candidates waiting, confirmed, customer (= confirmed with escapeCustomer), rejected', () => {
    expect(tab().counts).toEqual({ candidates: 1, confirmed: 3, customer: 2, rejected: 1 })
  })
})

describe('escapes block: weekly series', () => {
  it('one entry per created week (Monday), oldest first, with recall k/n/pending and confirmed escapes by step', () => {
    expect(tab().weekly).toEqual([
      { week: '2026-11-02', recall: { k: 1, n: 3, pending: 0 }, byStep: { ...ZERO, plan: 1, 'not-given': 1 } },
      { week: '2026-11-09', recall: { k: 1, n: 2, pending: 1 }, byStep: { ...ZERO, run: 1 } }, // open BCIN-10 is real (SPEC-nft-authentic §4.5)
    ])
  })
})

describe('escapes block: confirmed escape list', () => {
  it('newest first, with the latest owner reason that confirmed it or set missed at', () => {
    expect(tab().list).toEqual([
      expect.objectContaining({ key: 'BCIN-9', feature: 'BCIN-100', created: '2026-11-10', missedAt: 'run', code: 'E1', codeRetired: false, customer: true, labelInJira: false, reason: 'The run skipped the step' }),
      expect.objectContaining({ key: 'BCIN-6', feature: 'BCIN-200', created: '2026-11-04', missedAt: 'not-given', code: null, codeRetired: false, customer: true, labelInJira: false, reason: null }),
      expect.objectContaining({ key: 'BCIN-5', feature: 'BCIN-100', created: '2026-11-02', missedAt: 'plan', code: null, codeRetired: false, customer: false, labelInJira: true, reason: 'The plan had no export scenario' }),
    ])
  })
  it('each row carries exactly the list columns, so no other Jira field (accountId, email, description) leaks', () => {
    const KEYS = ['assignee', 'code', 'codeRetired', 'counted', 'created', 'customer', 'feature', 'key', 'labelInJira', 'labels', 'missedAt', 'project', 'reason', 'release', 'status', 'summary', 'updated']
    tab().list.forEach((row) => expect(Object.keys(row).sort()).toEqual(KEYS))
  })
})

describe('escapes block: a Won\'t Fix confirmed escape', () => {
  it('stays in the list with counted: false; every other entry is counted', () => {
    const wontFix = defect('BCIN-12', '2026-11-12', { escapeState: 'confirmed', missedAt: 'plan', resolution: "Won't Fix" })
    const list = escapeTab([...ROWS, wontFix], { receipts, filter: {}, asOf: AS_OF }).list
    expect(list.map((e) => [e.key, e.counted])).toEqual([['BCIN-12', false], ['BCIN-9', true], ['BCIN-6', true], ['BCIN-5', true]])
  })
})

describe('escapes block: codebook line', () => {
  it('not signed yet, with every confirmed escape counted toward the target of about 10', () => {
    expect(tab().codebook).toEqual({ signed: false, signedOn: null, confirmed: 3, target: 10, codes: [] })
  })
  it('signed once a codebook is passed in', () => {
    expect(escapeTab(ROWS, { receipts, filter: {}, asOf: AS_OF, codebook: { codes: [] } }).codebook.signed).toBe(true)
  })
})

describe('escapes block: by code once a codebook is signed', () => {
  const codebook = { signed: true, signedOn: '2026-11-20', codes: [{ code: 'e2', label: 'Two', definition: 'd' }] }
  const signed = escapeTab(ROWS, { receipts, filter: {}, asOf: AS_OF, codebook })
  it('weeklyByCode: the weekly weeks, confirmed escapes per code plus code-retired and not-coded', () => {
    expect(signed.weeklyByCode).toEqual([
      { week: '2026-11-02', byCode: { e2: 0, 'code-retired': 0, 'not-coded': 2 } },
      { week: '2026-11-09', byCode: { e2: 0, 'code-retired': 1, 'not-coded': 0 } },
    ])
    expect(signed.weeklyByCode.map((w) => w.week)).toEqual(signed.weekly.map((w) => w.week))
  })
  it('is null without a signed codebook', () => {
    expect(tab().weeklyByCode).toBeNull()
  })
  it('the list marks a code the signed codebook no longer has', () => {
    expect(signed.list.map((e) => [e.key, e.code, e.codeRetired])).toEqual([['BCIN-9', 'E1', true], ['BCIN-6', null, false], ['BCIN-5', null, false]])
  })
})

describe('escapes block: the time-span filter applies by created date', () => {
  it('from narrows counts, weeks and the list; the codebook count is not span-bound', () => {
    const narrowed = tab({ from: '2026-11-09' })
    expect(narrowed.counts).toEqual({ candidates: 1, confirmed: 1, customer: 1, rejected: 1 })
    expect(narrowed.weekly.map((w) => w.week)).toEqual(['2026-11-09'])
    expect(narrowed.list.map((e) => e.key)).toEqual(['BCIN-9'])
    expect(narrowed.codebook.confirmed).toBe(3)
  })
  it('to cuts the later week; candidates waiting is not span-bound (it matches the queue)', () => {
    const narrowed = tab({ to: '2026-11-05' })
    expect(narrowed.counts).toEqual({ candidates: 1, confirmed: 2, customer: 1, rejected: 0 })
    expect(narrowed.weekly).toEqual([{ week: '2026-11-02', recall: { k: 1, n: 3, pending: 0 }, byStep: { ...ZERO, plan: 1, 'not-given': 1 } }])
  })
})

describe('/api/functions carries the escapes block on New feature test only', () => {
  const body = apiResponse('/api/functions', new URLSearchParams('from=2026-11-09'), { rows: ROWS, receipts }, AS_OF).body
  const fn = (id) => body.functions.find((f) => f.id === id)
  it('New feature test has it, filtered by the span; other functions do not', () => {
    expect(fn('new-feature-test').escapes.counts).toEqual({ candidates: 1, confirmed: 1, customer: 1, rejected: 1 })
    expect(fn('automation-review').escapes).toBeUndefined()
    expect(fn('defect-verify').escapes).toBeUndefined()
  })
})
