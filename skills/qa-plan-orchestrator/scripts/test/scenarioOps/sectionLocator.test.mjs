import { describe, it, expect } from 'vitest'

const locator = import('../../lib/scenarioOps/sectionLocator.mjs')

describe('sectionLocator', () => {
  it('locates an exact mixed-grammar section and preserves its child style', async () => {
    const { parseSectionTree, locateSection, detectMarkerByDepth } = await locator
    const lines = [
      '## Pre-Requisites',
      '### Test Users',
      '        * <P1> Existing user setup',
      '            - Create the user',
      '- Core Functional Flows',
      '    - Edit-Mode Delivery Constraints',
      '        * <P1> Existing delivery constraint',
      '            - Configure the constraint',
    ]

    const tree = parseSectionTree(lines)

    expect(tree.map(({ kind, depth, title, start, end }) => ({ kind, depth, title, start, end }))).toEqual([
      { kind: 'heading', depth: 2, title: 'Pre-Requisites', start: 0, end: 4 },
      { kind: 'heading', depth: 3, title: 'Test Users', start: 1, end: 4 },
      { kind: 'bullet', depth: 2, title: '<P1> Existing user setup', start: 2, end: 4 },
      { kind: 'bullet', depth: 3, title: 'Create the user', start: 3, end: 4 },
      { kind: 'bullet', depth: 0, title: 'Core Functional Flows', start: 4, end: 8 },
      { kind: 'bullet', depth: 1, title: 'Edit-Mode Delivery Constraints', start: 5, end: 8 },
      { kind: 'bullet', depth: 2, title: '<P1> Existing delivery constraint', start: 6, end: 8 },
      { kind: 'bullet', depth: 3, title: 'Configure the constraint', start: 7, end: 8 },
    ])
    expect(locateSection(tree, {
      category: 'Core Functional Flows',
      subcategory: 'Edit-Mode Delivery Constraints',
    })).toEqual({ tier: 'exact', insertAt: 8, childIndent: 8, childMarker: '*' })
    expect(detectMarkerByDepth(lines)).toEqual({ 0: '-', 1: '-', 2: '*', 3: '-' })
  })

  it('returns usable category-tier style for an ATX heading and a stable none result', async () => {
    const { parseSectionTree, locateSection } = await locator
    const tree = parseSectionTree([
      '# Plan',
      '## Pre-Requisites',
      '### Test Users',
      '        * <P1> Existing user setup',
      '            - Create the user',
    ])

    expect(locateSection(tree, { category: 'Pre-Requisites', subcategory: 'New User' }))
      .toEqual({ tier: 'category', insertAt: 5, childIndent: 0, childMarker: '-' })
    expect(locateSection(tree, { category: 'Missing', subcategory: 'New User' }))
      .toEqual({ tier: 'none', insertAt: null, childIndent: null, childMarker: null })
  })
})
