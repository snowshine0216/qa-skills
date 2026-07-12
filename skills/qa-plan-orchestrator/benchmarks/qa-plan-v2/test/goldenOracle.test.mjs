import { describe, it, expect } from 'vitest'
import { parseXmindLeaves, scorePlanSize } from '../lib/goldenOracle.mjs'

// Task 6.4 fix round: the real xmindmark converter (verified against the committed
// BCIN-8337.xmind) emits ZERO '#'/'##' heading lines — every node, terminal or
// category, is a '-' bullet at some indent depth. These fixtures use that real shape
// instead of the old fictional heading-based one.
describe('goldenOracle mechanical scoring', () => {
  it('parses ONLY terminal bullets as path-qualified leaves (depth-aware)', () => {
    const xm = [
      '- Metric data type',
      '    - Integer',
      '    - HTML',
      '- Platform',
      '    - iOS',
      '- Sort Rows',
      '    - metric data type',
      '        - Integer',
    ].join('\n')
    const leaves = parseXmindLeaves(xm)
    expect(leaves).toEqual([
      'Metric data type > Integer',
      'Metric data type > HTML',
      'Platform > iOS',
      'Sort Rows > metric data type > Integer',
    ])
  })

  it('excludes non-terminal category bullets (a bullet with a deeper child is not a leaf)', () => {
    const xm = ['- Metric data type', '    - Integer'].join('\n')
    const leaves = parseXmindLeaves(xm)
    expect(leaves).not.toContain('Metric data type')
    expect(leaves).toEqual(['Metric data type > Integer'])
  })

  it('gives duplicate basenames distinct path-qualified keys instead of colliding', () => {
    const xm = [
      '- Sort Rows',
      '    - metric data type',
      '        - Integer',
      '- Sort Columns',
      '    - metric data type',
      '        - Integer',
    ].join('\n')
    const leaves = parseXmindLeaves(xm)
    expect(leaves).toEqual([
      'Sort Rows > metric data type > Integer',
      'Sort Columns > metric data type > Integer',
    ])
    expect(new Set(leaves).size).toBe(leaves.length)
  })

  it('carries converter decoration (e.g. "[S]" has-notes marker) verbatim in the leaf text', () => {
    const xm = ['- Outline', '    - compact [S]', '    - standard [S]'].join('\n')
    const leaves = parseXmindLeaves(xm)
    expect(leaves).toEqual(['Outline > compact [S]', 'Outline > standard [S]'])
  })

  it('counts plan size mechanically', () => {
    const plan = ['    - c', '        - s', '            * <P1> a', '            * <P2> b'].join('\n')
    const s = scorePlanSize(plan)
    expect(s.scenarioCount).toBe(2)
    expect(s.bytes).toBe(Buffer.byteLength(plan))
  })
})
