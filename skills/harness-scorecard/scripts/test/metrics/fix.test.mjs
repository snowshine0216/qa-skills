import { describe, expect, it } from 'vitest'
import { FIX_METRICS } from '../../lib/metrics/fix.mjs'
import { allSources, fix } from './fixtures.mjs'

const ctx = { sources: allSources('grok-fix-artifacts', 'grok-summary-json', 'github', 'qa-wdio-fix-jobs') }
const run = (id, rows, c = ctx) => FIX_METRICS[id](rows, c)
const grok = (tc, facts) => fix(tc, { origin: 'grok', ...facts })
const direct = (tc, facts) => fix(tc, { origin: 'direct', ...facts }, { id: `fix:direct:${tc}` })

const episodes = [
  grok('A', { outcome: 'green', pr: 1 }),
  grok('B', { outcome: 'refailed', pr: 2 }),
  grok('C', { outcome: 'abandoned' }),
  grok('D', { outcome: 'pending-window', pr: 4 }),
  grok('E', { outcome: 'open' }),
  grok('F', { outcome: 'open', bounced: true }),
  direct('Z', { outcome: 'green', pr: 9 }),
]

describe('fix.* (Grok Fix Bot)', () => {
  it('fix.success = stays green ÷ handed; open and in-window are pending; bounced TCs are excluded', () => {
    expect(run('fix.success', episodes)).toMatchObject({ k: 1, n: 3, pending: 2 })
  })
  it('fix.precision = held ÷ merged past the window', () => {
    expect(run('fix.precision', episodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('fix.false-fix = re-failed ÷ merged past the window', () => {
    expect(run('fix.false-fix', episodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('fix.unauthorized = PRs with ≥1 unapproved risky change ÷ PRs', () => {
    const rows = [
      grok('A', { pr: 1, risky: [{ flag: 'assertion-loosened', approved: true }] }),
      grok('B', { pr: 2, risky: [{ flag: 'timeout-increased', approved: false }, { flag: 'test-skipped', approved: true }] }),
      grok('C', { pr: 3, risky: [] }),
      grok('D', { pr: null, risky: [{ flag: 'test-skipped', approved: false }] }),
    ]
    expect(run('fix.unauthorized', rows)).toMatchObject({ k: 1, n: 3 })
  })
  it('fix.unauthorized: a risky change whose approval is unknown is pending, never counted as unauthorized', () => {
    const rows = [grok('A', { pr: 1, risky: [{ flag: 'wait_or_sleep_added', approved: null }] }), grok('B', { pr: 2, risky: [] })]
    expect(run('fix.unauthorized', rows)).toMatchObject({ k: 0, n: 1, pending: 1 })
  })
  it('is an error until GitHub is collected (Milestone 2), never 0', () => {
    expect(run('fix.success', episodes, { sources: allSources('grok-fix-artifacts', 'grok-summary-json') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:github', value: null })
  })
})

describe('fixdirect.* (direct qa-wdio-fix-jobs calls)', () => {
  it('uses only direct episodes', () => {
    expect(run('fixdirect.success', episodes)).toMatchObject({ k: 1, n: 1 })
    expect(run('fixdirect.precision', episodes)).toMatchObject({ k: 1, n: 1 })
  })
})
