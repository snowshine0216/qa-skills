// Each Fix episodes row carries its PR link and days and the outcome reason, the same words as the
// fix.success unit's Why (SPEC-areview-metric-fixes ask 5). Pure.
import { describe, expect, it } from 'vitest'
import { fixEpisodes } from '../../lib/ui/fixEpisodes.mjs'
import { fixOutcomeReason } from '../../lib/metrics/fix.mjs'

const fixRow = (tc, facts) => ({
  id: `fix:direct:${tc}:2026-10-01`, lane: 'fix', date: '2026-10-01', job: 'JOB', source: { ref: 'r' },
  facts: { origin: 'direct', tc, pr: null, prs: [], step: 'handed', outcome: 'open', ...facts },
})

describe('fixEpisodes: PR and reason', () => {
  it('carries the PR link, opened and merged days, and the outcome text', () => {
    const row = fixRow('A', { pr: 'o/r#7', prOpenedAt: '2026-10-02', mergedAt: '2026-10-03', outcome: 'refailed', outcomeWhy: { code: 'failed-again', date: '2026-10-06' } })
    const [e] = fixEpisodes([row])
    expect(e).toMatchObject({ pr: 'o/r#7', prUrl: 'https://github.com/o/r/pull/7', prOpenedAt: '2026-10-02', mergedAt: '2026-10-03' })
    expect(e.outcomeText).toBe(fixOutcomeReason(row).text)
    expect(e.outcomeText).toBe('failed again on 2026-10-06 (TC failed within 14 days of the merge on 2026-10-03)')
  })
  it('no PR, or a PR id that is not owner/repo#n, has no link; an unknown outcome has no text', () => {
    const [a, b] = fixEpisodes([fixRow('A', {}), fixRow('B', { pr: 'not a ref', outcome: 'proposal-only' })])
    expect(a).toMatchObject({ prUrl: null, prOpenedAt: null, mergedAt: null, outcomeText: 'in progress' })
    expect(b).toMatchObject({ prUrl: null, outcomeText: null })
  })
})
