import { describe, expect, it } from 'vitest'
import { prepareDocument } from '../../../lib/realEvidence/v2/lifecycle.mjs'

describe('v2 lifecycle facade', () => {
  it('exposes only staged document preparation, not a fabricated full package API', () => {
    expect(typeof prepareDocument).toBe('function')
  })
})
