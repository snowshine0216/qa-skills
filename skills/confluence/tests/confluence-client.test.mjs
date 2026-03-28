import { describe, it, expect } from 'vitest'
import { validatePublishArgs } from '../scripts/lib/confluence-client.mjs'

describe('validatePublishArgs', () => {
  it('accepts pageId alone', () => {
    expect(() => validatePublishArgs({ pageId: '123' })).not.toThrow()
  })

  it('accepts spaceKey + title', () => {
    expect(() => validatePublishArgs({ spaceKey: 'TEAM', title: 'Page' })).not.toThrow()
  })

  it('throws when neither pageId nor spaceKey+title provided', () => {
    expect(() => validatePublishArgs({})).toThrow()
  })

  it('throws when spaceKey provided without title', () => {
    expect(() => validatePublishArgs({ spaceKey: 'X' })).toThrow('title')
  })
})
