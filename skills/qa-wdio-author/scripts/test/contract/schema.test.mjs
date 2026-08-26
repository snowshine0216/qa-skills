import { describe, it, expect } from 'vitest'
import { CONTRACT_SCHEMA_VERSION } from '../../lib/contract/schema.mjs'

describe('CONTRACT_SCHEMA_VERSION', () => {
  it('is pinned to wdio-author-contract/v1', () => {
    expect(CONTRACT_SCHEMA_VERSION).toBe('wdio-author-contract/v1')
  })
})
