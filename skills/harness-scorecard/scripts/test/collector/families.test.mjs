import { describe, expect, it } from 'vitest'
import { receiptOfKind, retireFamilies } from '../../lib/collector/families.mjs'
import { githubInputs, mergePrs } from '../../lib/collector/githubCache.mjs'

const r = (sourceId, status) => ({ sourceId, status })

describe('retireFamilies: only sources whose read completed may retire rows', () => {
  it('maps complete receipts to source-kind prefixes; error or unavailable keep their rows', () => {
    const receipts = [r('grok-summary-json', 'partial'), r('grok-hand-report', 'ok'), r('grok-fix-artifacts', 'ok'), r('qa-wdio-fix-jobs', 'ok'), r('qa-test-plan', 'error'), r('qa-test-run', 'ok'), r('qa-wdio-author', 'unavailable'), r('jira', 'ok'), r('github', 'ok')]
    expect(retireFamilies(receipts)).toEqual(['fixjobs-', 'grok-', 'jira-', 'qa-test-run'])
  })
  it('the Grok family retires only when all three Grok receipts completed', () => {
    expect(retireFamilies([r('grok-summary-json', 'ok'), r('grok-hand-report', 'error'), r('grok-fix-artifacts', 'ok')])).toEqual([])
  })
  it('session-usage rows map to the usage receipt but are never retired (a deleted log must not drop a session)', () => {
    expect(['usage-claude', 'usage-codex'].map(receiptOfKind)).toEqual(['usage', 'usage'])
    expect(retireFamilies([r('usage', 'ok')])).toEqual([])
  })
  it('row source kinds map to their receipt (rejected rows are folded into it)', () => {
    expect(['grok-review-html', 'fixjobs-run', 'author-run', 'jira-issue', 'qa-test-plan'].map(receiptOfKind)).toEqual(['grok-summary-json', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'jira', 'qa-test-plan'])
  })
})

describe('GitHub cache: incremental reads keep every PR settle needs', () => {
  const pr = (n, extra = {}) => ({ repo: 'mstr-kiai/web-dossier', number: n, state: 'MERGED', mergedAt: '2026-10-03T00:00:00Z', ...extra })
  it('mergePrs keeps cached PRs and lets a fresh read replace the same PR', () => {
    expect(mergePrs([pr(1), pr(2, { state: 'OPEN', mergedAt: null })], [pr(2)]).map((p) => [p.number, p.state])).toEqual([[1, 'MERGED'], [2, 'MERGED']])
  })
  it('githubInputs: since = last successful run − 2 days; open or recently merged PRs are re-read; evidence is cached', () => {
    const evidence = { 'BCIN-1': { mergedPrs: 1, prs: [], checkedAt: '2026-11-01T00:00:00Z' }, 'BCIN-2': { mergedPrs: 0, prs: [], checkedAt: '2026-11-12T00:00:00Z' }, 'BCIN-3': { mergedPrs: 0, prs: [], checkedAt: '2026-11-14T01:00:00Z' } }
    const settled = { firstCiFrom: 'first-run', firstCommit: 'a', firstCiGreen: null } // pending: not reused, not re-read once old
    const cache = { lastSuccessAt: '2026-11-14T03:00:00Z', prs: [pr(1, { mergedAt: '2026-10-01T00:00:00Z', ...settled }), pr(2, { mergedAt: '2026-11-10T00:00:00Z', ...settled }), pr(3, { state: 'OPEN', mergedAt: null, ...settled })], defectEvidence: evidence }
    expect(githubInputs(cache, '2026-11-14')).toEqual({
      since: '2026-11-12',
      openOrRecent: [{ repo: 'mstr-kiai/web-dossier', number: 2 }, { repo: 'mstr-kiai/web-dossier', number: 3 }],
      evidenceCache: { 'BCIN-1': evidence['BCIN-1'], 'BCIN-3': evidence['BCIN-3'] }, // a zero result older than a day is re-checked
      knownFirstCi: [],
    })
  })
  it('backfill: a cached PR with no first-run verdict yet (head value from before, or commits unreadable) is re-read once', () => {
    const done = { firstCiFrom: 'first-run', firstCommit: 'a', firstCiGreen: true }
    const prs = [
      pr(1, { mergedAt: '2026-10-01T00:00:00Z' }),                                        // old head-commit value → re-read
      pr(2, { mergedAt: '2026-10-01T00:00:00Z', firstCiFrom: 'head', firstCiGreen: true }), // commits were unreadable → re-read
      pr(3, { mergedAt: '2026-10-01T00:00:00Z', ...done }),                                // settled → not re-read
      pr(4, { mergedAt: '2026-10-01T00:00:00Z', ...done, firstCiGreen: null }),            // old merged PR, no checks ever → not re-read
    ]
    expect(githubInputs({ prs }, '2026-11-14').openOrRecent.map((p) => p.number)).toEqual([1, 2])
  })

  it('knownFirstCi: only settled first-run results (true / false) are reused; head-commit or pending ones are re-read', () => {
    const prs = [
      pr(1, { firstCommit: 'a', firstCiGreen: false, firstCiFrom: 'first-run' }),
      pr(2, { firstCommit: 'b', firstCiGreen: null, firstCiFrom: 'first-run' }), // still pending
      pr(3, { firstCiGreen: true }),                                           // old head-commit value
    ]
    expect(githubInputs({ prs }, '2026-11-14').knownFirstCi).toEqual([{ repo: 'mstr-kiai/web-dossier', number: 1, firstCommit: 'a', firstCiGreen: false }])
  })
  it('no cache: a full read', () => {
    expect(githubInputs(null, '2026-11-14')).toEqual({ since: null, openOrRecent: [], evidenceCache: {}, knownFirstCi: [] })
  })
})
