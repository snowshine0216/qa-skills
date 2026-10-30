import { it, expect } from 'vitest'
import { projectVerificationEvidence } from '../../../lib/rtt/verification/project.mjs'
import { observation } from './fixtures/evidence.mjs'

it('C09 reconciles source-bound OLD→NEW aliases by comparable recency, retaining event ownership', () => {
  const old = observation('pass', { observedAt: '2026-10-27T12:00:00Z' })
  const newer = structuredClone(old)
  newer.observedAt = '2026-10-28T12:00:00Z'
  newer.issue.key = 'NEW-2'
  newer.history.entries = [{ id: 'h1', created: '2026-10-28T10:00:00Z',
    items: [{ field: 'Key', fromString: 'OLD-1', toString: 'NEW-2' }] }]
  const result = projectVerificationEvidence({ observations: [newer, old] })
  expect(result.events.map(event => event.identity.currentKey)).toEqual(['NEW-2', 'NEW-2'])
  expect(result.events[0].identity.aliases.map(alias => alias.key).sort()).toEqual(['NEW-2', 'OLD-1'])
  expect(result.events[0].identity.aliases.every(alias => alias.proofRefs.length > 0)).toBe(true)
  expect(result.events[0].eventId).toBe(result.events[1].eventId)
})

it('C09 equal or unorderable key sources never select a lexical current key', () => {
  const old = observation()
  const newer = structuredClone(old)
  newer.issue.key = 'ZZZ-9'
  for (const observedAt of [old.observedAt, null]) {
    newer.observedAt = observedAt
    const result = projectVerificationEvidence({ observations: [old, newer] })
    expect(result.events.every(event => event.identity.currentKey === null)).toBe(true)
    expect(result.gaps.map(gap => gap.code)).toContain('current-key-ambiguous')
  }
})

it.each([undefined, null, '', ' ', {}, ['42'], 9007199254740992, '42.0'])('C10 never coerces unsafe immutable identity %j', id => {
  const input = observation()
  input.issue.id = id
  const result = projectVerificationEvidence({ observations: [input] })
  expect(result.events[0].identity).toBeNull()
  expect(result.gaps.map(gap => gap.code)).toContain('immutable-identity-unproven')
  expect(JSON.stringify(result.events[0].eventId)).not.toContain('undefined')
})

it.each(['id-self', 'site-self', 'same-key'])('C10 retains %s identity conflicts without merging', kind => {
  const first = observation(), second = observation()
  if (kind === 'id-self') first.issue.self = 'https://strategyagile.atlassian.net/rest/api/3/issue/99'
  if (kind === 'site-self') first.site = 'elsewhere.atlassian.net'
  if (kind === 'same-key') { second.issue.id = '99'; second.issue.self = second.issue.self.replace('/42', '/99') }
  const result = projectVerificationEvidence({ observations: kind === 'same-key' ? [first, second] : [first] })
  expect(result.gaps.some(gap => gap.code.includes('identity'))).toBe(true)
  expect(result.events.every(event => event.gaps.some(gap => gap.code.includes('identity')))).toBe(true)
})
