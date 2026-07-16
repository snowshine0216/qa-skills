import { describe, it, expect } from 'vitest'
import { deriveSiblingMatchTerms, legacySelect } from '../../lib/sibling/legacyBaseline.mjs'

// Self-contained reproduction of the OLD weak sibling-plan filter (deleted in
// Wave F1: scripts/lib/siblingPlanFetch.mjs), used only as an offline
// evaluation comparison baseline (spec §9, plan Task 18). Never imported by
// production code.

describe('deriveSiblingMatchTerms', () => {
  it('lowercases labels and dedups against summary words >= 4 chars', () => {
    const terms = deriveSiblingMatchTerms({
      jira_labels: ['Library_Report', 'WorkstationWeb'],
      feature_summary: 'Ability to display the objects information in Library Report object browser.',
    })
    expect(terms).toContain('library_report')
    expect(terms).toContain('workstationweb')
    expect(terms).toContain('ability')
    expect(terms).toContain('display')
    expect(terms).toContain('objects')
    expect(terms).toContain('information')
    expect(terms).toContain('library')
    expect(terms).toContain('report')
    expect(terms).toContain('browser')
    // "to", "the", "in" are all < 4 chars and must be dropped.
    expect(terms).not.toContain('to')
    expect(terms).not.toContain('the')
    expect(terms).not.toContain('in')
  })

  it('dedups case-sensitively-lowered terms appearing in both labels and summary', () => {
    const terms = deriveSiblingMatchTerms({
      jira_labels: ['Report'],
      feature_summary: 'A report about reports',
    })
    expect(terms.filter((t) => t === 'report')).toHaveLength(1)
  })

  it('returns [] for a task with no labels and no summary', () => {
    expect(deriveSiblingMatchTerms({})).toEqual([])
    expect(deriveSiblingMatchTerms({ jira_labels: [], feature_summary: '' })).toEqual([])
  })

  it('never mutates the input task', () => {
    const task = { jira_labels: ['Report'], feature_summary: 'A report' }
    const snapshot = JSON.parse(JSON.stringify(task))
    deriveSiblingMatchTerms(task)
    expect(task).toEqual(snapshot)
  })
})

describe('legacySelect', () => {
  const CANDIDATES = [
    { page_id: 'P-REPORT-OLD', title: 'Report Library Enhancements', folder_title: '24.01' },
    { page_id: 'P-REPORT-NEW', title: 'Report Library Notes', folder_title: '24.06' },
    { page_id: 'P-UNRELATED', title: 'Totally Unrelated Dashboard', folder_title: '24.09' },
    { page_id: 'P-NO-FOLDER', title: 'Report Snapshot Without Folder' },
  ]

  it('selects a candidate whose title merely contains a generic term (faithful to the old weak behavior)', () => {
    const selected = legacySelect({
      task: { jira_labels: [], feature_summary: 'A report about the library' },
      candidates: CANDIDATES,
      cap: 5,
    })
    // "report" and "library" are both bare, generic single-word terms; the
    // old filter has no phrase/distinctive concept, so ANY title containing
    // either term is retained -- including page ids that share no real
    // topical relevance beyond the word "report".
    expect(selected).toContain('P-REPORT-OLD')
    expect(selected).toContain('P-REPORT-NEW')
    expect(selected).not.toContain('P-UNRELATED')
  })

  it('sorts matches by folder_title descending, with folder-less candidates last (stable)', () => {
    const selected = legacySelect({
      task: { jira_labels: [], feature_summary: 'A report snapshot' },
      candidates: CANDIDATES,
      cap: 5,
    })
    expect(selected).toEqual(['P-REPORT-NEW', 'P-REPORT-OLD', 'P-NO-FOLDER'])
  })

  it('caps the result at `cap`', () => {
    const manyCandidates = Array.from({ length: 8 }, (_, i) => ({
      page_id: 'P-' + i,
      title: 'Report Notes ' + i,
      folder_title: String(24_00 + i),
    }))
    const selected = legacySelect({ task: { feature_summary: 'report' }, candidates: manyCandidates, cap: 5 })
    expect(selected).toHaveLength(5)
  })

  it('returns [] when the derived term set is empty', () => {
    const selected = legacySelect({ task: { jira_labels: [], feature_summary: '' }, candidates: CANDIDATES, cap: 5 })
    expect(selected).toEqual([])
  })

  it('accepts a `profile` fallback when `task` is absent, but prefers `task` fields when both are given', () => {
    const viaProfile = legacySelect({
      profile: { jira_labels: [], feature_summary: 'A report' },
      candidates: CANDIDATES,
      cap: 5,
    })
    expect(viaProfile).toContain('P-REPORT-OLD')

    const preferTask = legacySelect({
      profile: { jira_labels: [], feature_summary: 'unrelated dashboard' },
      task: { jira_labels: [], feature_summary: 'A report' },
      candidates: CANDIDATES,
      cap: 5,
    })
    expect(preferTask).toContain('P-REPORT-OLD')
  })

  it('never mutates the input candidates array', () => {
    const candidates = [...CANDIDATES]
    const snapshot = JSON.parse(JSON.stringify(candidates))
    legacySelect({ task: { feature_summary: 'report' }, candidates, cap: 5 })
    expect(candidates).toEqual(snapshot)
  })
})
