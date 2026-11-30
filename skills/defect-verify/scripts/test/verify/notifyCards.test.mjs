// notify-owners splits the awaiting-owner defects into cards that each fit the Teams payload limit. Pure.
import { describe, it, expect } from 'vitest'
import { chunkBySize } from '../../lib/verify/notifyCards.mjs'

const sizeOf = (items) => items.reduce((n, x) => n + x, 0)

describe('chunkBySize', () => {
  it('keeps everything in one chunk when it fits', () => {
    expect(chunkBySize([1, 2, 3], sizeOf, 10)).toEqual([[1, 2, 3]])
  })
  it('starts a new chunk, in order, when the next item would go over the limit', () => {
    expect(chunkBySize([4, 4, 4, 1], sizeOf, 8)).toEqual([[4, 4], [4, 1]])
  })
  it('an item alone over the limit is its own chunk', () => {
    expect(chunkBySize([2, 20, 2], sizeOf, 8)).toEqual([[2], [20], [2]])
  })
  it('no items, no chunks', () => {
    expect(chunkBySize([], sizeOf, 8)).toEqual([])
  })
})
