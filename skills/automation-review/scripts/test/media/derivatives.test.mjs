import { describe, it, expect } from 'vitest'
import { DERIVATIVES, derivativePath } from '../../lib/media/derivatives.mjs'

describe('derivativePath (naming convention shared by gather and render)', () => {
  it('puts the JPEG copy next to the original: <name>.<kind>.jpg', () => {
    expect(derivativePath('evidence/x/spectre/baseline.png', 'thumb')).toBe('evidence/x/spectre/baseline.thumb.jpg')
    expect(derivativePath('evidence/x/spectre/shot-2/diff.jpg', 'view')).toBe('evidence/x/spectre/shot-2/diff.view.jpg')
    expect(derivativePath('/abs/run/evidence/a.b/spectre/test.png', 'view')).toBe('/abs/run/evidence/a.b/spectre/test.view.jpg')
  })

  it('a path without an extension gets the suffix appended', () => {
    expect(derivativePath('evidence/x/spectre/test', 'thumb')).toBe('evidence/x/spectre/test.thumb.jpg')
  })

  it('thumb is at most 480 px at quality 60; view at most 1000 px at quality 60', () => {
    expect(DERIVATIVES).toEqual({ thumb: { maxPx: 480, quality: 60 }, view: { maxPx: 1000, quality: 60 } })
    expect(Object.isFrozen(DERIVATIVES)).toBe(true)
  })
})
