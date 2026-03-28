import { describe, it, expect } from 'vitest'
import { textBlock, column, columnSet, container, factSet, actionOpenUrl, TextColor } from './adaptive-cards.mjs'

describe('textBlock', () => {
  it('builds a basic text block', () => {
    const block = textBlock('Hello').build()
    expect(block.type).toBe('TextBlock')
    expect(block.text).toBe('Hello')
  })

  it('applies bold via spread (immutable)', () => {
    const base = textBlock('Hi')
    const bold = base.bold()
    expect(base.build().weight).toBeUndefined()
    expect(bold.build().weight).toBe('Bolder')
  })

  it('applies color', () => {
    const block = textBlock('x').accent().build()
    expect(block.color).toBe(TextColor.Accent)
  })

  it('chains multiple modifiers', () => {
    const block = textBlock('Alert').warning().bold().small().build()
    expect(block.color).toBe(TextColor.Warning)
    expect(block.weight).toBe('Bolder')
    expect(block.size).toBe('Small')
  })

  it('wrap defaults to true', () => {
    const block = textBlock('x').build()
    expect(block.wrap).toBe(true)
  })
})

describe('factSet', () => {
  it('builds empty factSet', () => {
    const fs = factSet().build()
    expect(fs.type).toBe('FactSet')
    expect(fs.facts).toEqual([])
  })

  it('accumulates facts immutably', () => {
    const base = factSet()
    const withA = base.add('Key A', 'Value A')
    const withAB = withA.add('Key B', 'Value B')

    // base is unmodified
    expect(base.build().facts).toHaveLength(0)
    expect(withA.build().facts).toHaveLength(1)
    expect(withAB.build().facts).toHaveLength(2)
  })

  it('does NOT mutate original builder on .add()', () => {
    const original = factSet().add('X', '1')
    const snapshot = original.build().facts.slice()
    original.add('Y', '2')
    expect(original.build().facts).toEqual(snapshot)
  })

  it('fact has correct shape', () => {
    const fs = factSet().add('Root Cause', 'Null pointer').build()
    expect(fs.facts[0]).toEqual({ title: 'Root Cause', value: 'Null pointer' })
  })
})

describe('columnSet', () => {
  it('builds with columns', () => {
    const col = column().addItem(textBlock('text').build()).build()
    const cs = columnSet().addColumn(col).build()
    expect(cs.type).toBe('ColumnSet')
    expect(cs.columns).toHaveLength(1)
  })

  it('is immutable — addColumn does not mutate original', () => {
    const base = columnSet()
    const col = column().build()
    base.addColumn(col)
    expect(base.build().columns).toHaveLength(0)
  })
})

describe('container', () => {
  it('builds with items', () => {
    const c = container().addItem(textBlock('x').build()).build()
    expect(c.type).toBe('Container')
    expect(c.items).toHaveLength(1)
  })
})

describe('actionOpenUrl', () => {
  it('builds open url action', () => {
    const action = actionOpenUrl('View Issue', 'https://jira.example.com/browse/QA-1').build()
    expect(action.type).toBe('Action.OpenUrl')
    expect(action.title).toBe('View Issue')
    expect(action.url).toBe('https://jira.example.com/browse/QA-1')
  })
})
