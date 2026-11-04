import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'

// M2: the Sync bar shows one status line; the drawer names sources in words, not provenance IDs.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const load = () => {
  const context = createContext({})
  runInContext('globalThis.globalThis = globalThis', context)
  runInContext(asset('sync/summary.js'), context)
  return context.qaSyncSummary
}
const { sourceLabel, statusLine } = load()

describe('sourceLabel', () => {
  it.each([
    ['jira-rtt-verification', 'Jira · RTT verification'],
    ['github-automation-prs', 'GitHub · automation PRs'],
    ['jira-rca-candidates', 'Jira · RCA candidates'],
    ['jira-issue-attribution', 'Jira · issue attribution'],
    ['local-feature-execution', 'Local · feature execution'],
    ['daily-report:daily-20261026-175219:9618f5f307a2effe15165af980fe7a2c76d58bb4cdb66b61633b1dc148c42cad',
      'Legacy file · daily report Oct 26'],
    ['daily-report:daily-20261026-175219:9618f5f307a2effe15165af980fe7a2c76d58bb4cdb66b61633b1dc148c42cad:package:def867ea53716c6eacd74a71c492fa4198e9664ee4e19ee3a1d57f3b140fa599',
      'Legacy file · daily report Oct 26 · package'],
    ['collection:daily-20261027-175408:d6ad628443837aa1c293db87db57105e0125d5f1a0dc621436da600f7f341c5c',
      'Legacy file · daily collection Oct 27'],
    ['audit-supplement-20261026', 'Legacy file · audit supplement Oct 26'],
    ['feature-labels-20261026', 'Legacy file · feature labels Oct 26'],
    ['rca-candidates:rca-pilot-20261026-part-a', 'Legacy file · RCA candidates pilot Oct 26 · part a'],
    ['rca-candidates:rca-pilot-20261026-part-a-refresh', 'Legacy file · RCA candidates pilot Oct 26 · part a refresh'],
  ])('%s reads as "%s"', (id, label) => expect(sourceLabel(id)).toBe(label))

  it('keeps an unrecognized ID as written rather than guessing', () => {
    expect(sourceLabel(' A 源 ')).toBe(' A 源 ')
    expect(sourceLabel(undefined)).toBe('Unnamed source')
  })
})

const NOW = new Date('2026-11-04T08:00:00Z') // 16:00 Shanghai
const own = (state, reason) => ({ sourceKey: JSON.stringify(['local', `${state}-${reason ?? ''}`]), state,
  receipt: reason ? { reason } : {} })
const attempt = (overrides = {}) => ({ attemptId: 'f361191f-758b-4e25-8786-ba9108046a18', revision: 7,
  state: 'partial', createdAt: '2026-11-04T01:57:37.294Z', finishedAt: '2026-11-04T01:57:50.262Z',
  request: { syncStart: '2026-10-29', syncEnd: '2026-11-04', requestedSources: [],
    retainedSuccesses: Array.from({ length: 12 }, (_, index) => ({ attemptId: 'parent', sourceKey: `r${index}` })) },
  sources: [own('succeeded'), own('succeeded'), own('partial', 'NO_USABLE_RECORDS')], ...overrides })

describe('statusLine', () => {
  it('summarizes the latest attempt with its own finish clock in Shanghai time', () => {
    expect(statusLine([attempt()], NOW)).toBe('Synced 09:57 · 14/15 OK · 1 needs attention')
  })

  it('counts several sources that need attention and names the day when it is not today', () => {
    const value = attempt({ finishedAt: '2026-11-03T01:57:50Z', request: { ...attempt().request, retainedSuccesses: [] },
      sources: [own('succeeded'), own('failed'), own('interrupted')] })
    expect(statusLine([value], NOW)).toBe('Synced 11-03 09:57 · 1/3 OK · 2 need attention')
  })

  it('says all OK and leaves superseded sources out of the count', () => {
    const value = attempt({ state: 'succeeded', request: { ...attempt().request, retainedSuccesses: [] },
      sources: [own('succeeded'), own('superseded')] })
    expect(statusLine([value], NOW)).toBe('Synced 09:57 · 1/1 OK')
  })

  it('never invents a finish clock', () => {
    const value = attempt({ finishedAt: null, request: { ...attempt().request, retainedSuccesses: [] }, sources: [own('succeeded')] })
    expect(statusLine([value], NOW)).toBe('Sync finished · 1/1 OK')
  })

  it('reports progress while the latest attempt runs and an empty history plainly', () => {
    const value = attempt({ state: 'running', finishedAt: null, sources: [own('succeeded'), own('running'), own('queued')] })
    expect(statusLine([value], NOW)).toBe('Syncing · 1/3 sources done')
    expect(statusLine([], NOW)).toBe('Not synced yet')
  })

  it('never shows attempt IDs, revisions or storage wording', () => {
    const line = statusLine([attempt()], NOW)
    expect(line).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}|revision|persisted|durable|receipt/i)
  })
})
