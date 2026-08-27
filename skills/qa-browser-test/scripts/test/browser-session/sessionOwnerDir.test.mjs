import { describe, expect, it } from 'vitest'
import { resolveSessionOwnerDir } from '../../lib/browser-session/sessionOwnerDir.mjs'

describe('resolveSessionOwnerDir', () => {
  it('derives the executing checkout root from the code module, independent of run data routing', () => {
    const moduleUrl = 'file:///checkout/skills/qa-browser-test/scripts/lib/browser-session/sessionOwnerDir.mjs'
    expect(resolveSessionOwnerDir(moduleUrl)).toBe('/checkout')
  })
})
