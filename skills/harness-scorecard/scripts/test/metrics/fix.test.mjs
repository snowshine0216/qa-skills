// fixdirect.*: direct qa-wdio-fix-jobs fix episodes. The Grok Fix Bot's fix.* is removed
// (SPEC-verify-areview-cost D6); its definitions live on in fixdirect.*.
import { describe, expect, it } from 'vitest'
import { FIX_METRICS } from '../../lib/metrics/fix.mjs'
import { allSources, fix } from './fixtures.mjs'

const ctx = { sources: allSources('github', 'qa-wdio-fix-jobs') }
const run = (id, rows, c = ctx) => FIX_METRICS[id](rows, c)
const direct = (tc, facts) => fix(tc, { origin: 'direct', ...facts }, { id: `fix:direct:${tc}` })
const grok = (tc, facts) => fix(tc, { origin: 'grok', ...facts }, { id: `fix:grok:${tc}` })

const episodes = [
  direct('A', { outcome: 'green', pr: 1 }),
  direct('B', { outcome: 'refailed', pr: 2 }),
  direct('C', { outcome: 'abandoned' }),
  direct('D', { outcome: 'pending-window', pr: 4 }),
  direct('E', { outcome: 'open' }),
  direct('F', { outcome: 'open', bounced: true }),
  grok('Z', { outcome: 'green', pr: 9 }),
]

describe('fixdirect.* (direct qa-wdio-fix-jobs calls)', () => {
  it('registers only the fixdirect family', () => {
    expect(Object.keys(FIX_METRICS).sort()).toEqual(['fixdirect.false-fix', 'fixdirect.precision', 'fixdirect.success', 'fixdirect.unauthorized'])
  })
  it('fixdirect.success = stays green ÷ handed; open and in-window are pending; bounced TCs and Grok rows are excluded', () => {
    expect(run('fixdirect.success', episodes)).toMatchObject({ k: 1, n: 3, pending: 2 })
  })
  it('fixdirect.precision = held ÷ merged past the window', () => {
    expect(run('fixdirect.precision', episodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('fixdirect.false-fix = re-failed ÷ merged past the window', () => {
    expect(run('fixdirect.false-fix', episodes)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('fixdirect.unauthorized = PRs with ≥1 unapproved risky change ÷ PRs; an unknown approval is pending', () => {
    const rows = [
      direct('A', { pr: 1, risky: [{ flag: 'assertion-loosened', approved: true }] }),
      direct('B', { pr: 2, risky: [{ flag: 'timeout-increased', approved: false }, { flag: 'test-skipped', approved: true }] }),
      direct('C', { pr: 3, risky: [] }),
      direct('D', { pr: null, risky: [{ flag: 'test-skipped', approved: false }] }),
      direct('E', { pr: 5, risky: [{ flag: 'wait_or_sleep_added', approved: null }] }),
    ]
    expect(run('fixdirect.unauthorized', rows)).toMatchObject({ k: 1, n: 3, pending: 1 })
  })
  it('is an error until GitHub is collected, never 0', () => {
    expect(run('fixdirect.success', episodes, { sources: allSources('qa-wdio-fix-jobs') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:github', value: null })
  })
})
