import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCheckouts, testRepoCommit } from '../../../../lib/adapters/wdio-jenkins/parse/checkout.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const MASTER = '377465ff64485a7a3eaac810ac99c5a7f6ec0633'
const M2021 = 'a5d9b4d4ae277c5d7945c012545f98cc5a6f95e8'

describe('parseCheckouts', () => {
  it('lists every checked-out revision of DerivedElements #23 with its line', () => {
    expect(parseCheckouts(fixture('derivedElements-23.console.txt'))).toEqual([
      { sha: MASTER, branch: 'master', line: 17 },
      { sha: MASTER, branch: 'master', line: 26 },
      { sha: M2021, branch: 'm2021', line: 37 },
    ])
  })

  it('returns [] when nothing was checked out', () => {
    expect(parseCheckouts('Started by user admin')).toEqual([])
  })
})

describe('testRepoCommit', () => {
  it('picks the m2021 revision for --branch=m2021', () => {
    const checkouts = parseCheckouts(fixture('derivedElements-23.console.txt'))
    expect(testRepoCommit(checkouts, 'm2021')).toEqual({ sha: M2021, branch: 'm2021', line: 37 })
  })

  it('picks m2021 when the config repo is on a non-master branch (Snapshots_Blade #781)', () => {
    const checkouts = parseCheckouts(fixture('snapshotsBlade-781.console.txt'))
    expect(checkouts.map((c) => c.branch)).toEqual(['wdio', 'm2021'])
    expect(testRepoCommit(checkouts, 'm2021')).toEqual({
      sha: '5109b9ddc8547a00f872379eebf9a2ba065bbdab',
      branch: 'm2021',
      line: 3,
    })
  })

  it('lets the last occurrence win', () => {
    const checkouts = [
      { sha: 'aaa', branch: 'm2021', line: 1 },
      { sha: 'bbb', branch: 'master', line: 2 },
      { sha: 'ccc', branch: 'm2021', line: 3 },
    ]
    expect(testRepoCommit(checkouts, 'm2021')).toEqual({ sha: 'ccc', branch: 'm2021', line: 3 })
  })

  it('returns null when no checkout matches or the branch is unknown', () => {
    const checkouts = [{ sha: 'aaa', branch: 'master', line: 1 }]
    expect(testRepoCommit(checkouts, 'm2021')).toBeNull()
    expect(testRepoCommit(checkouts, null)).toBeNull()
  })
})
