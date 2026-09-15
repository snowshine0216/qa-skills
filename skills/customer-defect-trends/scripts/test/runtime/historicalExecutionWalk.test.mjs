import { describe, expect, it } from 'vitest'
import {
  emptyWalk, resolveExecutionRunsRoot, uniqueRuns,
} from '../../lib/runtime/historicalExecutionWalk.mjs'

describe('historical execution walk', () => {
  it('resolves skill-directory runs and keeps the first unique run locator', () => {
    expect(resolveExecutionRunsRoot({
      sourceRoot: '/tmp/output/qa-browser-test', skill: 'qa-browser-test', featureKey: 'BCIN-9122',
    })).toBe('/tmp/output/qa-browser-test/BCIN-9122/runs')
    expect(uniqueRuns([
      { sourceRoot: '/a', runDir: '/a/run-1' },
      { sourceRoot: '/b', runDir: '/a/run-1' },
      { sourceRoot: '/a', runDir: '/a/run-2' },
    ])).toEqual([
      { sourceRoot: '/a', runDir: '/a/run-1' },
      { sourceRoot: '/a', runDir: '/a/run-2' },
    ])
    expect(emptyWalk().runs).toEqual([])
    expect(emptyWalk().truncated).toBe(false)
  })
})
