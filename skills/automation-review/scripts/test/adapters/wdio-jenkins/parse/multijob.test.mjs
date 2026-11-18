import { describe, it, expect } from 'vitest'
import { parseMultijob, failedChildren } from '../../../../lib/adapters/wdio-jenkins/parse/multijob.mjs'

const CONSOLE = [
  'Started by timer',
  'Starting building: LibraryHomePage_WDIO #812',
  'Build LibraryHomePage_WDIO #812 completed: SUCCESS',
  'Build LibraryHomeSearch_WDIO #401 completed: FAILURE',
  'Build Library Home Favorites #77 completed: UNSTABLE',
  'Build LibraryHomeSort_WDIO #9 completed: ABORTED',
  'Failed to trigger build of LibraryHomeShare_WDIO',
  'Build LibraryHomeSearch_WDIO #401 completed: FAILURE',
  'Finished: FAILURE',
].join('\n')

describe('parseMultijob', () => {
  const parsed = parseMultijob(CONSOLE)

  it('reads every completed child build with result and console line', () => {
    expect(parsed.children).toEqual([
      { job: 'LibraryHomePage_WDIO', number: 812, result: 'SUCCESS', line: 3 },
      { job: 'LibraryHomeSearch_WDIO', number: 401, result: 'FAILURE', line: 4 },
      { job: 'Library Home Favorites', number: 77, result: 'UNSTABLE', line: 5 },
      { job: 'LibraryHomeSort_WDIO', number: 9, result: 'ABORTED', line: 6 },
      { job: 'LibraryHomeSearch_WDIO', number: 401, result: 'FAILURE', line: 8 },
    ])
  })

  it('records trigger failures as lines (an ENV signal on the parent)', () => {
    expect(parsed.triggerFailures).toEqual([{ text: 'Failed to trigger build of LibraryHomeShare_WDIO', line: 7 }])
  })

  it('is empty for an ordinary WDIO console', () => {
    expect(parseMultijob('+ npm run regression-CI -- --x=1\nFinished: FAILURE')).toEqual({ children: [], triggerFailures: [] })
  })
})

describe('failedChildren', () => {
  it('keeps failed, unstable and aborted children once each', () => {
    expect(failedChildren(parseMultijob(CONSOLE).children).map((c) => `${c.job}#${c.number}`)).toEqual([
      'LibraryHomeSearch_WDIO#401', 'Library Home Favorites#77', 'LibraryHomeSort_WDIO#9',
    ])
  })
})
