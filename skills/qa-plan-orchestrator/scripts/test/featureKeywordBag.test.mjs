import { describe, it, expect } from 'vitest'
import { buildFeatureKeywordBag } from '../lib/featureKeywordBag.mjs'

describe('buildFeatureKeywordBag — AC-INPUTS-1', () => {
  it('lowercases + alphanumeric-splits labels, components, phase1 keywords (string input)', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: 'shortcut convert',
    })
    expect(bag).toBeInstanceOf(Set)
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('accepts phase1Keywords as an array', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: ['shortcut', 'convert'],
    })
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('empty inputs → empty Set', () => {
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: '' }).size).toBe(0)
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: null }).size).toBe(0)
    expect(buildFeatureKeywordBag({}).size).toBe(0)
  })

  it('deduplicates tokens across sources', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['foo'],
      jiraComponents: ['foo-bar'],
      phase1Keywords: 'foo bar baz',
    })
    expect([...bag].sort()).toEqual(['bar', 'baz', 'foo'])
  })

  it('immutability: input arrays not mutated', () => {
    const labels = ['Personal-View']
    const components = ['BCDA']
    Object.freeze(labels)
    Object.freeze(components)
    expect(() => buildFeatureKeywordBag({
      jiraLabels: labels,
      jiraComponents: components,
      phase1Keywords: 'x',
    })).not.toThrow()
  })
})
