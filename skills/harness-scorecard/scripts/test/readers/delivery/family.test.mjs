import { describe, expect, it } from 'vitest'
import { childJqls, familyKeysOf, groupByParent } from '../../../lib/readers/delivery/family.mjs'
import { fixture } from './fakeJira.mjs'

describe('childJqls: parent in (…) searches, 50 keys each', () => {
  it('one query for a short list, sorted, unique, malformed keys dropped', () => {
    expect(childJqls(['BCIN-6001', 'BCIN-6000', 'BCIN-6000', 'bad key) OR (1=1'])).toEqual(['parent in (BCIN-6000, BCIN-6001) ORDER BY key ASC'])
  })

  it('chunks 120 keys into 50 + 50 + 20', () => {
    const keys = Array.from({ length: 120 }, (_, i) => `BCIN-${i + 1}`)
    expect(childJqls(keys).map((jql) => jql.split(',').length)).toEqual([50, 50, 20])
  })

  it('no keys → no query', () => {
    expect(childJqls([])).toEqual([])
  })
})

describe('familyKeysOf: the feature, its children and their children', () => {
  const byParent = groupByParent(fixture('search-family').issues)

  it('two levels below the feature, sorted unique; a third level is not a member', () => {
    expect(familyKeysOf('BCIN-6000', byParent)).toEqual(['BCIN-6000', 'BCIN-6100', 'BCIN-6101', 'BCIN-6150'])
  })

  it('a feature with a child defect only, and one with no children', () => {
    // BCIN-6386 has no child issue in the frozen fixture (its defects are linked); one is added here.
    const withChildDefect = groupByParent([...fixture('search-family').issues, { key: 'BCIN-6200', fields: { issuetype: { name: 'Defect' }, parent: { key: 'BCIN-6386' } } }])
    expect(familyKeysOf('BCIN-6386', withChildDefect)).toEqual(['BCIN-6200', 'BCIN-6386'])
    expect(familyKeysOf('BCIN-6386', byParent)).toEqual(['BCIN-6386'])
    expect(familyKeysOf('BCIN-6001', byParent)).toEqual(['BCIN-6001'])
  })

  it('groupByParent ignores issues without a parent key', () => {
    expect([...groupByParent([{ key: 'BCIN-1', fields: { parent: null } }, { key: 'BCIN-2', fields: {} }]).keys()]).toEqual([])
  })
})
