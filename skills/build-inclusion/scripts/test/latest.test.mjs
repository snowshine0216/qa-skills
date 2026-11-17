import { describe, it, expect } from 'vitest'
import { evaluateLatest } from '../lib/latest.mjs'

describe('evaluateLatest', () => {
  it('unknown for an unmerged PR (never not-included)', async () => {
    const result = await evaluateLatest({ merge: { merged: false }, route: { kind: 'image', image: 'iserver' } })
    expect(result).toEqual({ verdict: 'unknown', reason: 'PR not merged' })
  })
})
