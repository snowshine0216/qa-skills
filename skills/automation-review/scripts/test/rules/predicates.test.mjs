import { describe, it, expect } from 'vitest'
import { PREDICATES, matchesWhen } from '../../lib/rules/predicates.mjs'
import { caseFacts } from '../../lib/rules/caseFacts.mjs'
import { PREDICATE_KEYS } from '../../lib/rules/pack.mjs'
import { jobCase, kase } from './fixtures.mjs'

const facts = (k, jobState = 'failed') => caseFacts(k, jobState)

describe('one predicate per vocabulary key', () => {
  it('covers exactly the closed vocabulary', () => {
    expect(Object.keys(PREDICATES).toSorted()).toEqual([...PREDICATE_KEYS].toSorted())
  })

  it.each([
    ['jobState', ['not-built', 'disabled'], facts(kase(), 'not-built'), true],
    ['jobState', ['not-built', 'disabled'], facts(kase(), 'failed'), false],
    ['signalsAny', ['network', 'trigger-failed'], facts(kase({ signals: ['trigger-failed'] })), true],
    ['signalsAny', ['network'], facts(kase({ signals: ['trigger-failed'] })), false],
    ['signalsAll', ['error-dialog', 'api-5xx'], facts(kase({ signals: ['error-dialog', 'api-5xx'] })), true],
    ['signalsAll', ['error-dialog', 'api-5xx'], facts(kase({ signals: ['error-dialog'] })), false],
    ['signalsNone', ['assertion-data'], facts(kase({ signals: ['network'] })), true],
    ['signalsNone', ['assertion-data'], facts(kase({ signals: ['assertion-data'] })), false],
    ['retry', ['consistent'], facts(kase({ signals: ['retry-consistent'] })), true],
    ['retry', ['consistent'], facts(kase({ signals: ['retry-flaky'] })), false],
    ['unresolvedAny', ['console'], facts(jobCase('J', 'console unreadable: exit 10', { evidence: [] })), true],
    ['unresolvedAny', ['console'], facts(kase()), false],
    ['unresolvedAny', ['spec'], facts(kase({ spec: null })), true],
    ['messageMatches', /wasn't found/, facts(kase({ excerpt: "element wasn't found" })), true],
    ['messageMatches', /wasn't found/, facts(kase({ excerpt: 'fine' })), false],
    ['specMatches', /reportEditor/, facts(kase({ spec: 'tests/wdio/specs/reportEditor/a.spec.js' })), true],
    ['specMatches', /reportEditor/, facts(kase({ spec: null })), false],
    ['tcIn', ['BCIN-1_01'], facts(kase()), true],
    ['tcIn', ['BCIN-1_02'], facts(kase()), false],
  ])('%s %j', (key, arg, f, expected) => {
    expect(PREDICATES[key](arg, f)).toBe(expected)
  })

  it('messageMatches runs on the bounded excerpt only (≤ 4096 chars)', () => {
    const long = `${'x'.repeat(5000)}needle`
    expect(PREDICATES.messageMatches(/needle/, facts(kase({ excerpt: long })))).toBe(false)
  })
})

describe('matchesWhen (all predicates must hold)', () => {
  const f = facts(kase({ signals: ['network', 'retry-consistent'] }))
  it('is true when every predicate holds and false when one fails', () => {
    expect(matchesWhen({ signalsAny: ['network'], retry: ['consistent'] }, {}, f)).toBe(true)
    expect(matchesWhen({ signalsAny: ['network'], retry: ['flaky'] }, {}, f)).toBe(false)
  })

  it('uses the compiled regex, not the pack string', () => {
    const g = facts(kase({ excerpt: 'AbC' }))
    expect(matchesWhen({ messageMatches: 'abc' }, { messageMatches: /abc/i }, g)).toBe(true)
  })
})
