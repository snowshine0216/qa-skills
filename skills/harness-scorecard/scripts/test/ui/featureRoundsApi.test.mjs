// /api/functions → new-feature-test carries the Cost by feature → round block (SPEC-plan-run-metrics M5).
// Pure: apiResponse over an in-memory ledger; the block equals featureRounds() over the same rows and page filter.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { featureRounds } from '../../lib/ui/featureRounds.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { featureRoundRows } from './featureRoundsFixtures.mjs'

const ledger = { rows: featureRoundRows, receipts: ['qa-test-plan', 'qa-test-run', 'taskmetrics', 'usage'].map((id) => receipt(id)) }
const nft = (query) => apiResponse('/api/functions', new URLSearchParams(query), ledger, '2026-11-30').body.functions.find((f) => f.id === 'new-feature-test')

describe('/api/functions new-feature-test featureRounds block', () => {
  it('is featureRounds() over the ledger rows', () => {
    const block = nft('').featureRounds
    expect(block).toEqual(featureRounds(featureRoundRows, { filter: {} }))
    expect(block.features.map((f) => [f.key, f.totals.usd, f.k, f.n])).toEqual([['BCIN-6386', 17.75, 3, 3], ['BCIN-1140', null, 0, 1]])
    expect(block.features.map((f) => [f.key, f.totals.planGateSeconds, f.totals.runGateSeconds, f.totals.unstampedActivity])).toEqual([['BCIN-6386', 60, null, 0], ['BCIN-1140', 60, 0, 2]])
  })

  it('splits the USD by skill: plan, run and explore (X7b)', () => {
    const [bcin6386] = nft('').featureRounds.features
    expect(bcin6386.totals).toMatchObject({ planUsd: 11.25, runUsd: 4, exploreUsd: 2.5, authorUsd: 0, pbtUsd: 0, machineSeconds: 3361 })
    expect(bcin6386.rounds.map((r) => r.skill)).toEqual(['qa-test-plan', 'qa-test-run', 'qa-test-explore'])
  })

  it('follows the page filter', () => {
    expect(nft('from=2026-11-26').featureRounds.features.map((f) => f.key)).toEqual(['BCIN-6386'])
  })

  it('only the new-feature-test function carries it', () => {
    const fns = apiResponse('/api/functions', new URLSearchParams(''), ledger, '2026-11-30').body.functions
    expect(fns.filter((f) => Object.hasOwn(f, 'featureRounds')).map((f) => f.id)).toEqual(['new-feature-test'])
  })
})
