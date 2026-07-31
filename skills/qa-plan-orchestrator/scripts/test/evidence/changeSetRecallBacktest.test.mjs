import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compareChangeSetRecall } from '../../lib/evidence/rawDiffLedger.mjs'

const fixture = (name) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8'))
const LIVE = fixture('github_change_set_BCIN-8194.golden.json')
const BACKTEST = fixture('github_change_set_BCIN-8194.backtest.golden.json')

const tableOf = (ids) => [
  '## GitHub Traceability',
  '',
  '| change_id | source | state |',
  '| --- | --- | --- |',
  ...ids.map((id) => `| ${id} | pull_request | merged |`),
].join('\n')

describe('the two fixtures agree with each other', () => {
  it('the backtest set is exactly the live set minus the excluded ids', () => {
    expect([...BACKTEST.change_ids, ...BACKTEST.excluded_change_ids].sort())
      .toEqual([...LIVE.change_ids].sort())
  })

  it('the live fixture still carries all 21 ids — it is the record of what the pilot found', () => {
    expect(LIVE.change_ids).toHaveLength(21)
    expect(LIVE.change_ids).toContain('PR-23950')
    expect(LIVE.change_ids).toContain('PR-23969')
  })

  it('quarantines the adjacency-only PR through its post-cutoff source key', () => {
    expect(BACKTEST.change_ids).not.toContain('PR-24100')
    expect(BACKTEST.excluded_by_key['PR-24100']).toBe('BCIN-9168')
  })
})

describe('live mode is unchanged', () => {
  it('behaves identically whether or not the mode is passed', () => {
    const text = tableOf(LIVE.change_ids)
    const implicit = compareChangeSetRecall({ goldenChangeIds: LIVE.change_ids, traceabilityText: text })
    const explicit = compareChangeSetRecall({ goldenChangeIds: LIVE.change_ids, traceabilityText: text, mode: 'live' })
    expect(explicit).toEqual(implicit)
    expect(implicit.ok).toBe(true)
    expect(implicit.leaked).toEqual([])
  })

  it('still reports a genuine drop as a miss', () => {
    const outcome = compareChangeSetRecall({
      goldenChangeIds: LIVE.change_ids,
      traceabilityText: tableOf(LIVE.change_ids.filter((id) => id !== 'PR-16244')),
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.missing).toEqual(['PR-16244'])
  })
})

describe('backtest mode — the shrink is expected, and the leak is the failure', () => {
  const args = {
    goldenChangeIds: LIVE.change_ids,
    mode: 'backtest',
    excludedChangeIds: BACKTEST.excluded_change_ids,
  }

  it('passes on the shrunken set instead of reporting a false recall regression', () => {
    // The whole point: under --as-of the change set legitimately loses the two
    // ids the pilot reached only through BCIN-9138. Comparing that against the
    // 21-id set would report a regression that is the exclusion working.
    const outcome = compareChangeSetRecall({ ...args, traceabilityText: tableOf(BACKTEST.change_ids) })
    expect(outcome.ok).toBe(true)
    expect(outcome.missing).toEqual([])
    expect(outcome.goldenCount).toBe(18)
  })

  it('FAILS when an excluded id comes back — that is the cutoff leaking, not extra recall', () => {
    const outcome = compareChangeSetRecall({
      ...args,
      traceabilityText: tableOf([...BACKTEST.change_ids, 'PR-23950']),
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.leaked).toEqual(['PR-23950'])
    // Not filed as `extra`: in live mode an unexpected id is a legitimately
    // wider search, but under a cutoff this exact id is the thing that was
    // supposed to be unreachable.
    expect(outcome.extra).not.toContain('PR-23950')
  })

  it('still catches a real drop inside the shrunken set', () => {
    const outcome = compareChangeSetRecall({
      ...args,
      traceabilityText: tableOf(BACKTEST.change_ids.filter((id) => id !== 'PR-23871')),
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.missing).toEqual(['PR-23871'])
  })

  it('reports the mode it compared in, so a result cannot be read against the wrong baseline', () => {
    expect(compareChangeSetRecall({ ...args, traceabilityText: '' }).mode).toBe('backtest')
    expect(compareChangeSetRecall({ goldenChangeIds: [], traceabilityText: '' }).mode).toBe('live')
  })

  it('with no excluded ids given, backtest mode is a plain recall check against the full set', () => {
    const outcome = compareChangeSetRecall({
      goldenChangeIds: LIVE.change_ids,
      mode: 'backtest',
      traceabilityText: tableOf(LIVE.change_ids),
    })
    expect(outcome.ok).toBe(true)
    expect(outcome.goldenCount).toBe(21)
  })
})
