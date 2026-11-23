// A fix unit is named by its TC, job and origin, and carries its PR as a link with its days
// (SPEC-areview-metric-fixes ask 5). The URL is built only from a recorded owner/repo#n.
import { describe, expect, it } from 'vitest'
import { unitSummary } from '../../lib/ui/tcRows.mjs'

const fixRow = (facts, extra = {}) => ({
  id: 'fix:areview:TC1:2026-10-01', lane: 'fix', date: '2026-10-01', project: null, view: null, job: 'JOB_A', source: { ref: 'r' },
  facts: { origin: 'areview', tc: 'TC1', job: 'JOB_F', pr: 'mstr-kiai/web-dossier#42', prState: 'MERGED', prOpenedAt: '2026-10-02', mergedAt: '2026-10-03', prSource: 'recorded', ...facts },
  ...extra,
})
const summary = (row) => unitSummary({ row, hit: true, corrected: false, reason: null })

describe('unitSummary: an automation-review pipeline TC unit', () => {
  it('is named by its TC and job, with its run, so the Why column has room', () => {
    const row = { id: 'pipeline-tc:areview:afternoon:2026-11-21:JOB_X:TC83617', lane: 'pipeline-tc', date: '2026-11-21', project: null, view: 'LibraryHome', job: 'JOB_X',
      source: { ref: 'r' }, facts: { origin: 'areview', tc: 'TC83617', runId: 'afternoon:2026-11-21' } }
    expect(summary(row)).toMatchObject({ key: 'TC83617', title: 'JOB_X', feature: null, run: 'afternoon:2026-11-21' })
  })
})

describe('unitSummary: a fix unit', () => {
  it('is named by its TC and job, with no feature, and its origin words as run', () => {
    expect(summary(fixRow())).toMatchObject({ key: 'TC1', title: 'JOB_A', feature: null, run: 'automation-review' })
    expect(summary(fixRow({ origin: 'direct' }, { job: null }))).toMatchObject({ title: 'JOB_F', run: 'qa-wdio-fix-jobs' })
  })
  it('carries its PR: ref, link, opened and merged days, state and source', () => {
    expect(summary(fixRow()).pr).toEqual({
      ref: 'mstr-kiai/web-dossier#42', url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
      openedAt: '2026-10-02', mergedAt: '2026-10-03', state: 'MERGED', source: 'recorded',
    })
  })
  it('has no PR when none is known, or when the PR id is not owner/repo#n', () => {
    expect(summary(fixRow({ pr: null })).pr).toBeNull()
    expect(summary(fixRow({ pr: 42 })).pr).toBeNull()
    expect(summary(fixRow({ pr: 'javascript:alert(1)#1' })).pr).toBeNull()
    expect(summary(fixRow({ pr: 'a/b/c#1' })).pr).toBeNull()
  })
  it('missing days are null', () => {
    expect(summary(fixRow({ prOpenedAt: undefined, mergedAt: null, prSource: undefined })).pr).toMatchObject({ openedAt: null, mergedAt: null, source: null })
  })
})
