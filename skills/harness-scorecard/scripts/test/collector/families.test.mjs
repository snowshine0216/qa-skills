import { describe, expect, it } from 'vitest'
import { receiptOfKind, retireFamilies, sourceOfKind } from '../../lib/collector/families.mjs'
import { githubInputs, mergePrs, recordedPrTargets } from '../../lib/collector/githubCache.mjs'

const r = (sourceId, status) => ({ sourceId, status })

describe('retireFamilies: only sources whose read completed may retire rows', () => {
  it('maps complete receipts to source-kind prefixes; error or unavailable keep their rows', () => {
    const receipts = [r('qa-wdio-fix-jobs', 'ok'), r('qa-test-plan', 'error'), r('qa-test-run', 'ok'), r('qa-wdio-author', 'unavailable'), r('jira', 'ok'), r('github', 'ok')]
    expect(retireFamilies(receipts)).toEqual(['fixjobs-', 'jira-', 'qa-test-run'])
  })
  it('the retired Grok source has no family: its stored rows are never retired, a Grok receipt retires nothing (D6)', () => {
    expect(retireFamilies([r('grok-summary-json', 'ok'), r('grok-hand-report', 'ok'), r('grok-fix-artifacts', 'ok')])).toEqual([])
    expect(['grok-summary-json', 'grok-review-html', 'grok-hand-report', 'grok-fix-artifacts'].map(receiptOfKind)).toEqual([null, null, null, null])
    expect(sourceOfKind('grok-summary-json')).toBe(null)
  })
  // T41 (SPEC-records-only): the usage source reads stamps only and writes no row, so a complete usage read retires
  // the stored session-usage and run-cost rows as one family; an error keeps them.
  it('session-usage and run-cost rows are one family of the usage receipt, retired when the usage read completed', () => {
    expect(['usage-claude', 'usage-codex', 'usage-run-cost'].map(receiptOfKind)).toEqual(['usage', 'usage', 'usage'])
    expect(retireFamilies([r('usage', 'ok')])).toEqual(['usage-'])
    expect(retireFamilies([r('usage', 'partial')])).toEqual(['usage-'])
    expect(retireFamilies([r('usage', 'error')])).toEqual([])
  })
  it('the areview family (automation-review rows) retires only when all four areview receipts completed', () => {
    const areview = (hand) => [r('areview-summary', 'ok'), r('areview-hand', hand), r('areview-outcomes', 'partial'), r('areview-fix', 'ok')]
    expect(retireFamilies(areview('ok'))).toEqual(['areview-'])
    expect(retireFamilies(areview('error'))).toEqual([])
    expect(receiptOfKind('areview-case')).toBe('areview-summary')
  })
  it('clearance rows (T20) belong to the areview-outcomes receipt and retire with the areview family', () => {
    expect(receiptOfKind('areview-outcome')).toBe('areview-outcomes')
    expect(sourceOfKind('areview-outcome')).toBe('areview')
  })
  it('schedule-log rows (T21) belong to the areview-outcomes receipt (the registry read) and retire with the areview family', () => {
    expect(receiptOfKind('areview-schedule')).toBe('areview-outcomes')
    expect(sourceOfKind('areview-schedule')).toBe('areview')
  })
  it('schedule-settings rows (T23) belong to the areview-outcomes receipt too', () => {
    expect(receiptOfKind('areview-schedule-settings')).toBe('areview-outcomes')
    expect(sourceOfKind('areview-schedule-settings')).toBe('areview')
  })
  it('automation-review fix rows (T12) belong to the areview-fix receipt; the areview family waits for it', () => {
    expect(receiptOfKind('areview-fix')).toBe('areview-fix')
    expect(sourceOfKind('areview-fix')).toBe('areview')
    expect(retireFamilies([r('areview-summary', 'ok'), r('areview-hand', 'ok'), r('areview-outcomes', 'ok')])).toEqual([])
  })
  it('run.json rows (T21) belong to the areview-summary receipt (the run folders) and retire with the areview family', () => {
    expect(receiptOfKind('areview-run')).toBe('areview-summary')
  })
  it('formal rows (SPEC-scorecard-formal-tab §1): one receipt per input, each retiring only its own kinds', () => {
    expect(['formal-tlc-run', 'formal-plan-coverage', 'formal-plan-result', 'formal-plan-folder', 'formal-pbt-run', 'formal-base-surface', 'formal-base-backlog'].map(receiptOfKind))
      .toEqual(['formal-tlc', 'formal-plans', 'formal-plans', 'formal-plans', 'formal-pbt', 'formal-base', 'formal-base'])
    expect(sourceOfKind('formal-pbt-run')).toBe('formal')
    expect(retireFamilies([r('formal-tlc', 'ok'), r('formal-plans', 'error'), r('formal-pbt', 'partial'), r('formal-base', 'unavailable')])).toEqual(['formal-pbt-', 'formal-tlc-'])
  })

  it('T6: delivery-causation rows belong to their own receipt in the delivery source, never to a release', () => {
    expect(receiptOfKind('delivery-causation')).toBe('delivery-causation')
    expect(sourceOfKind('delivery-causation')).toBe('delivery')
    expect(retireFamilies([r('delivery-causation', 'partial'), r('delivery@26.12', 'error')])).toEqual(['delivery-causation'])
    expect(retireFamilies([r('delivery-causation', 'error')])).toEqual([])
  })
  it('row source kinds map to their receipt (rejected rows are folded into it)', () => {
    expect(['fixjobs-run', 'author-run', 'jira-issue', 'qa-test-plan', 'qa-test-explore'].map(receiptOfKind)).toEqual(['qa-wdio-fix-jobs', 'qa-wdio-author', 'jira', 'qa-test-plan', 'qa-test-explore'])
  })
})

describe('delivery families are per release (plan D2)', () => {
  it('a delivery row kind belongs to its release receipt and to the delivery source; never to jira', () => {
    expect(['delivery-jira@26.12', 'delivery-github@27.1'].map(receiptOfKind)).toEqual(['delivery@26.12', 'delivery@27.1'])
    expect(sourceOfKind('delivery-jira@26.12')).toBe('delivery')
    expect(receiptOfKind('delivery-other@26.12')).toBe(null)
  })

  it('a completed release receipt retires exactly that release\'s Jira and GitHub kinds (T4); error or absent releases retire nothing', () => {
    const receipts = [r('delivery@26.12', 'partial'), r('delivery@27.1', 'error'), r('jira', 'ok')]
    expect(retireFamilies(receipts)).toEqual(['jira-', { exact: 'delivery-jira@26.12' }, { exact: 'delivery-github@26.12' }])
    expect(retireFamilies([r('delivery@27.1', 'ok')])).toEqual([{ exact: 'delivery-jira@27.1' }, { exact: 'delivery-github@27.1' }])
    expect(retireFamilies([r('delivery', 'error')])).toEqual([])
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
  // Code review 2026-11-18 (M2): a PR an author run recorded is fetched even when the listing misses it.
  it('githubInputs adds the PRs author runs recorded to the re-read list, once each', () => {
    const recorded = [{ repo: 'mstr-kiai/web-dossier', number: 3 }, { repo: 'other/repo', number: 9 }]
    const cache = { prs: [pr(3, { state: 'OPEN', mergedAt: null })] }
    expect(githubInputs(cache, '2026-11-14', recorded).openOrRecent).toEqual([{ repo: 'mstr-kiai/web-dossier', number: 3 }, { repo: 'other/repo', number: 9 }])
    expect(githubInputs(null, '2026-11-14', recorded).openOrRecent).toEqual(recorded)
  })
  it('recordedPrTargets: the repo and number of every author row that recorded a PR', () => {
    const author = (facts) => ({ id: 'author-pr:x', lane: 'author-pr', facts })
    expect(recordedPrTargets([author({ repo: 'mstr-kiai/web-dossier', prNumber: 25313 }), author({ repo: null, prNumber: 5 }), author({ repo: 'o/r', prNumber: null }), { lane: 'defect', facts: {} }]))
      .toEqual([{ repo: 'mstr-kiai/web-dossier', number: 25313 }])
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
