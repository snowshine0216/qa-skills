import { describe, it, expect } from 'vitest'
import { caseFacts, unresolvedOf } from '../../lib/rules/caseFacts.mjs'
import { jobCase, kase } from './fixtures.mjs'

describe('caseFacts', () => {
  it('collects signal ids, retry, job state, excerpt, spec and tcId', () => {
    const f = caseFacts(kase({ signals: ['network', 'retry-flaky'] }), 'failed')
    expect([...f.signalIds]).toEqual(['network', 'retry-flaky'])
    expect(f).toMatchObject({ retry: 'flaky', jobState: 'failed', excerpt: 'boom', spec: 'tests/wdio/specs/a.spec.js', tcId: 'BCIN-1_01' })
  })

  it('retry is null without a retry signal', () => {
    expect(caseFacts(kase(), 'failed').retry).toBeNull()
  })
})

describe('unresolvedOf', () => {
  it('names the console when a job-level case has no console evidence', () => {
    const u = unresolvedOf(jobCase('J', 'console unreadable: exit 10', { evidence: [] }))
    expect(u.console).toBe('console unreadable: exit 10')
  })

  it('has no console entry when the console was read', () => {
    expect(unresolvedOf(jobCase('J', 'console has no failed TC list')).console).toBeUndefined()
  })

  it('lists unresolved contract fields by path', () => {
    expect(unresolvedOf(kase({ spec: null })).spec).toBe('spec path not found in the console')
  })

  // Coordinator decision (b): project and object are not needed when the script stays on the Library home.
  it('leaves out the fields the open path does not need', () => {
    const base = kase()
    const stays = { ...base, openUrl: { value: 'https://lib.test/app', source: 'library-home (script stays on the Library home)' }, project: { name: { unresolved: 'n' }, guid: { unresolved: 'n' } }, object: { name: { unresolved: 'n' }, guid: { unresolved: 'n' } } }
    expect(Object.keys(unresolvedOf(stays)).filter((k) => /^(project|object)\./.test(k))).toEqual([])
  })
})

describe('children (MultiJob parent reason)', () => {
  it('reads the failed children list from the job-level reason', () => {
    const reason = 'MultiJob parent: failed children A #1, B #2; trigger failure at console:L9'
    expect(caseFacts(jobCase('P', reason), 'failed').children).toBe('A #1, B #2')
  })

  it('is null when the reason lists none', () => {
    expect(caseFacts(jobCase('P', 'MultiJob parent: failed children none; trigger failure at console:L9'), 'failed').children).toBeNull()
  })
})
