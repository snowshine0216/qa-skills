import { describe, expect, it } from 'vitest'
import { isInventoryPathLayoutValid, validateDisjointLayout } from './layoutGeometry.mjs'

const box = (left, top, right, bottom) => Object.freeze({ left, top, right, bottom })
const container = box(0, 0, 100, 100)

describe('validateDisjointLayout', () => {
  it('accepts boxes whose edges only touch', () => {
    const result = validateDisjointLayout({
      container,
      items: { title: box(0, 0, 50, 40), status: box(50, 0, 100, 40) },
      disjointPairs: [['title', 'status']],
    })

    expect(result).toEqual({ valid: true, violations: [] })
  })

  it('reports one named collision for positive horizontal and vertical overlap', () => {
    const result = validateDisjointLayout({
      container,
      items: { title: box(0, 0, 60, 40), status: box(50, 20, 100, 60) },
      disjointPairs: [['title', 'status']],
    })

    expect(result).toEqual({
      valid: false,
      violations: [{ type: 'collision', items: ['title', 'status'], overlap: { width: 10, height: 20 } }],
    })
  })

  it('reports a named containment violation when a child exceeds its container', () => {
    const result = validateDisjointLayout({
      container,
      items: { evidence: box(-2, 0, 100, 101) },
      disjointPairs: [],
    })

    expect(result).toEqual({
      valid: false,
      violations: [{ type: 'containment', item: 'evidence', overflow: { left: 2, top: 0, right: 0, bottom: 1 } }],
    })
  })

  it('accepts subpixel containment and intersection drift within one CSS pixel', () => {
    const result = validateDisjointLayout({
      container,
      items: { title: box(-0.75, 0, 50.5, 40), status: box(50, 39.5, 100.75, 60) },
      disjointPairs: [['title', 'status']],
      tolerance: 1,
    })

    expect(result).toEqual({ valid: true, violations: [] })
  })

  it('compares only explicitly listed disjoint pairs without mutating caller boxes', () => {
    const items = Object.freeze({
      title: box(0, 0, 60, 60),
      status: box(40, 40, 100, 100),
      context: box(0, 60, 100, 100),
    })
    const before = structuredClone(items)

    const result = validateDisjointLayout({
      container,
      items,
      disjointPairs: [['title', 'context']],
    })

    expect(result).toEqual({ valid: true, violations: [] })
    expect(items).toEqual(before)
  })
})

describe('isInventoryPathLayoutValid', () => {
  it('rejects clipped path text even when a parent could hide the resulting overflow', () => {
    const clippedPath = Object.freeze({
      clientWidth: 120, scrollWidth: 360, overflowX: 'hidden', textOverflow: 'ellipsis',
      whiteSpace: 'nowrap', overflowWrap: 'normal', lineCount: 1, parentOverflowX: 'hidden',
    })
    const wrappedPath = Object.freeze({
      clientWidth: 120, scrollWidth: 120, overflowX: 'visible', textOverflow: 'clip',
      whiteSpace: 'normal', overflowWrap: 'anywhere', lineCount: 2, parentOverflowX: 'hidden',
    })

    expect(isInventoryPathLayoutValid(clippedPath)).toBe(false)
    expect(isInventoryPathLayoutValid(wrappedPath)).toBe(true)
  })
})
